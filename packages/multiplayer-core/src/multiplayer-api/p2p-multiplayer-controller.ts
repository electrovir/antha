import {assertWrap} from '@augment-vir/assert';
import {
    type JsonCompatibleValue,
    log,
    type MaybePromise,
    type PartialWithUndefined,
} from '@augment-vir/common';
import {type AnyDuration, convertDuration} from 'date-vir';
import {ListenTarget, type RemoveListenerCallback} from 'typed-event-target';
import {type ClientId, createMultiplayerId} from '../multiplayer-id.js';
import {hostPingTimeout} from '../webrtc/web-rtc-communication.js';
import {
    type MultiplayerConnectionUpdate,
    type RoomInput,
} from '../webrtc/webrtc-multiplayer-controller.js';
import {type MultiplayerConnectionTimeoutOptions} from './connection-timeout.js';
import {RoomRejectionError} from './errors.js';
import {
    type ApiAndRoomConnectionState,
    emptyApiAndRoomConnectionState,
    MultiplayerConnectionState,
    MultiplayerControllerClientStatusEvent,
    MultiplayerControllerConnectionEvent,
    MultiplayerControllerMessageEvent,
    MultiplayerControllerRoomListEvent,
    type MultiplayerControllerRoomListListener,
    type MultiplayerInitParams,
    type MultiplayerRoomConnection,
    MultiplayerRoomController,
} from './multiplayer-controller.js';

/**
 * Constructor parameters shared by every {@link P2pMultiplayerController} subclass.
 *
 * @category Internal
 */
export type P2pMultiplayerControllerParams<Controller> = {
    /**
     * A unique string id that represents your game so that your lobby server can serve multiple
     * games at once. Your lobby server will need to know this game id ahead of time and match it to
     * your frontend's origin.
     */
    gameId: string;
} & PartialWithUndefined<{
    /**
     * This is fired when a WebRTC peer attempts to connect to the host client. Return `true` to
     * accept the connection. Return `false` to reject it.
     *
     * @default accept all connections
     */
    acceptConnection: (
        connectingClientId: ClientId,
        multiplayerController: Controller,
    ) => MaybePromise<boolean>;
    /**
     * Enables verbose multiplayer debug logs. Change the controller's `debugMultiplayer` property
     * to toggle them later.
     */
    debugMultiplayer: boolean;
}>;

/**
 * Events that every {@link P2pMultiplayerController} forwards from its room controller.
 *
 * @category Internal
 */
export type P2pMultiplayerControllerRoomEvents =
    | MultiplayerControllerRoomListEvent
    | MultiplayerControllerClientStatusEvent
    | MultiplayerControllerConnectionEvent;

/**
 * Which side of a room handles a message. Messages that arrive on the other side are ignored.
 *
 * @category Internal
 */
export enum P2pMessageReceiver {
    Host = 'host',
    Member = 'member',
    Anyone = 'anyone',
}

/**
 * Per message `type`, who handles it and how. Used by {@link P2pMultiplayerController}.
 *
 * @category Internal
 */
export type P2pMessageHandlers<Message extends JsonCompatibleValue & {type: string}> = {
    [Type in Message['type']]: {
        /** Which side of the room handles this message. */
        receiver: P2pMessageReceiver;
        /** Handles the message. */
        handle: (
            params: Readonly<{
                message: Readonly<Extract<Message, {type: Type}>>;
                sourceClientId: ClientId;
            }>,
        ) => void;
    };
};

const hostWatchInterval = {
    milliseconds: 1000,
} as const satisfies AnyDuration;

/**
 * Room, API, and singleplayer bookkeeping shared by the p2p multiplayer controllers. Subclasses
 * implement their own state synchronization on top of the attached room connection.
 *
 * @category Internal
 */
export abstract class P2pMultiplayerController<
    Message extends JsonCompatibleValue & {type: string},
    Events extends Readonly<Event> = never,
    Controller extends P2pMultiplayerController<Message, any, any> = P2pMultiplayerController<
        Message,
        any,
        any
    >,
> extends ListenTarget<Events | P2pMultiplayerControllerRoomEvents> {
    public static readonly knownErrors = {
        RoomRejectionError,
    };
    public readonly knownErrors = P2pMultiplayerController.knownErrors;

    /** Enables verbose multiplayer debug logs. */
    public debugMultiplayer: boolean;
    /** Core multiplayer room controller that owns API, room polling, signaling, and transport. */
    public readonly roomController: MultiplayerRoomController<Message>;
    protected readonly localClientId = createMultiplayerId.client();
    protected roomConnection: MultiplayerRoomConnection<Message> | undefined;
    protected singleplayer = false;
    protected hostWatchIntervalId: ReturnType<typeof globalThis.setInterval> | undefined;
    /** Whether `joinOrCreateRoom` is in progress. */
    protected joiningRoom = false;
    /** On members, when the last message from the host arrived. */
    protected lastHostMessageAt = 0;
    /**
     * How long a member waits without any message from the host before dropping it and recreating
     * the room. A hidden host keeps its WebRTC connection open but stops sending, so this watches
     * messages instead of the connection. It is longer than `hostPingTimeout` so the multiplayer
     * server deletes a silent host's room before members try to recreate it.
     */
    protected hostTimeout: AnyDuration = {
        milliseconds: hostPingTimeout.milliseconds * 2,
    };

    constructor(params: Readonly<P2pMultiplayerControllerParams<Controller>>) {
        super();
        this.acceptConnection = params.acceptConnection;
        this.debugMultiplayer = !!params.debugMultiplayer;
        this.debugLog(`constructing controller for game '${params.gameId}'`);
        this.roomController = new MultiplayerRoomController<Message>({
            gameId: params.gameId,
            clientId: this.localClientId,
            prepareConnection: async (connection) => {
                await this.prepareRoomConnection?.(connection);
            },
            acceptConnection: (connectingClientId) => {
                this.debugLog(`checking incoming connection from ${connectingClientId}`);
                return this.shouldAcceptConnection(connectingClientId);
            },
        });
        this.listenToRoomController();
    }

    /** The `acceptConnection` param, called by `shouldAcceptConnection`. */
    protected readonly acceptConnection: P2pMultiplayerControllerParams<Controller>['acceptConnection'];

    /** Per message type, who handles a received message and how. */
    protected abstract readonly messageHandlers: P2pMessageHandlers<Message>;

    /**
     * Stops everything that runs on timers or animation frames for the current room. Called when
     * leaving a room and when destroying the controller.
     */
    protected abstract stopRoomActivity(): void;

    /** Forgets state that belongs to the current room. Called when leaving a room. */
    protected abstract forgetRoom(): void;

    /**
     * Resets state from the previous room or singleplayer session. Called once a new room is
     * joined, before it is attached.
     */
    protected abstract prepareForNewRoom(
        params: Readonly<{
            previousRoomConnection: MultiplayerRoomConnection<Message> | undefined;
            wasSingleplayer: boolean;
            roomConnection: Readonly<MultiplayerRoomConnection<Message>>;
        }>,
    ): void;

    /** Starts what runs for the attached room, such as sending timers. */
    protected abstract startRoomActivity(
        roomConnection: Readonly<MultiplayerRoomConnection<Message>>,
    ): void;

    /**
     * Sets up subclass state for local play. Called by `startSingleplayer` after singleplayer is
     * flagged and before the connection event is dispatched.
     */
    protected prepareSingleplayer?(): void;

    /**
     * Called on every received message before it is routed. Return `false` to drop the message.
     * Overrides may also record state from the messages they accept.
     */
    protected acceptReceivedMessage?(
        params: Readonly<{
            message: Readonly<Message>;
            sourceClientId: ClientId;
        }>,
    ): boolean;

    /** Decides whether the host accepts a connecting peer. */
    protected shouldAcceptConnection(connectingClientId: ClientId): MaybePromise<boolean> {
        return (
            this.acceptConnection?.(
                connectingClientId,
                this satisfies P2pMultiplayerController<Message, any, any> as unknown as Controller,
            ) ?? true
        );
    }

    /** Routes a received message to its handler in `messageHandlers`. */
    protected handleReceivedMessage(sourceClientId: ClientId, message: Readonly<Message>) {
        this.debugLog(
            `received message from ${sourceClientId}: type=${message.type} host=${this.isHost()}`,
        );
        if (
            this.acceptReceivedMessage?.({
                message,
                sourceClientId,
            }) === false
        ) {
            this.debugLog(`dropped a message from client ${sourceClientId}`);
            return;
        }

        /**
         * The handler for `message.type` only accepts that type's message, which the compiler can't
         * see through an index by a union of types.
         */
        const handler = this.messageHandlers[message.type] satisfies {
            receiver: P2pMessageReceiver;
            handle: (params: any) => void;
        } as
            | {
                  receiver: P2pMessageReceiver;
                  handle: (
                      params: Readonly<{
                          message: Readonly<Message>;
                          sourceClientId: ClientId;
                      }>,
                  ) => void;
              }
            | undefined;

        if (!handler) {
            this.debugLog(`ignored a message with unknown type from client ${sourceClientId}`);
            return;
        }

        const isReceiver: Record<P2pMessageReceiver, boolean> = {
            [P2pMessageReceiver.Host]: this.isHost(),
            [P2pMessageReceiver.Member]: !this.isHost(),
            [P2pMessageReceiver.Anyone]: true,
        };

        if (isReceiver[handler.receiver]) {
            handler.handle({
                message,
                sourceClientId,
            });
        }
    }

    /**
     * Prepares a candidate room connection before the room controller commits to it. Throwing keeps
     * the current room connected.
     */
    protected prepareRoomConnection?(
        roomConnection: Readonly<MultiplayerRoomConnection<Message>>,
    ): MaybePromise<void>;

    /** Reacts to a room client status change before the event is forwarded to listeners. */
    protected handleClientStatus?(status: Readonly<MultiplayerConnectionUpdate>): void;

    /** Start local play without contacting the multiplayer API. This can later open into a room. */
    public startSingleplayer() {
        if (this.currentConnection) {
            throw new Error('Cannot start singleplayer with a connection already present.');
        }

        this.debugLog('starting singleplayer connection');
        this.singleplayer = true;
        this.prepareSingleplayer?.();
        this.dispatch(
            new MultiplayerControllerConnectionEvent({
                detail: {
                    ...emptyApiAndRoomConnectionState,
                    api: MultiplayerConnectionState.Connected,
                },
            }),
        );
        this.debugLog(`singleplayer connection ready with client ${this.localClientId}`);
    }

    /** Current connection, exposed for compatibility checks. */
    public get currentConnection(): this | undefined {
        return this.isConnected() ? this : undefined;
    }

    /** The current client id. */
    public get clientId(): ClientId {
        return this.roomConnection?.clientId || this.localClientId;
    }

    /** Currently joined room id. If a room has not been joined yet, this will be empty. */
    public get roomId() {
        return this.roomController.roomId;
    }

    /** The current connection state of the controller's connection to a backend API. */
    public get apiConnectionState(): ApiAndRoomConnectionState['api'] {
        return this.roomController.apiConnectionState;
    }

    /** The current connection state of the controller's connection to a multiplayer room. */
    public get roomConnectionState(): ApiAndRoomConnectionState['room'] {
        return this.roomController.roomConnectionState;
    }

    /** The Antha API client, if a multiplayer server is configured. */
    public get multiplayerApiClient() {
        return this.roomController.multiplayerApiClient;
    }

    /**
     * Listen for room list updates, including while connected to a room.
     *
     * If a callback is provided, it is called each time the room list is updated.
     */
    public startRoomUpdates(
        callback: MultiplayerControllerRoomListListener,
    ): RemoveListenerCallback;
    public startRoomUpdates(callback?: undefined): undefined;
    public startRoomUpdates(
        callback?: MultiplayerControllerRoomListListener | undefined,
    ): RemoveListenerCallback | undefined;
    public startRoomUpdates(
        callback?: MultiplayerControllerRoomListListener | undefined,
    ): RemoveListenerCallback | undefined {
        return this.roomController.startRoomUpdates(callback);
    }

    /** Turn off room list updates and remove callbacks added via `startRoomUpdates`. */
    public stopRoomUpdates() {
        this.roomController.stopRoomUpdates();
    }

    /**
     * Get the current client's WebRTC client id. This will return `undefined` if there is no
     * current connection.
     */
    public getClientId(): ClientId | undefined {
        if (this.singleplayer) {
            return this.localClientId;
        }

        return this.roomConnection?.clientId || this.roomController.getClientId();
    }

    /**
     * Get all connected client ids.
     *
     * - For host clients, this indicates how many member clients are connected to the host client,
     *   _not_ including the host itself.
     * - For non-host clients, this only lists the local connection used to reach the host.
     */
    public getConnectedClientIds(): ClientId[] {
        return this.roomConnection?.getConnectedClientIds() || [];
    }

    /**
     * Get all room client ids.
     *
     * - For host clients, this indicates how many clients are connected to the room, including the
     *   host client itself.
     * - For non-host clients, this includes the member client and the host client once connected.
     */
    public getAllClientIds(): ClientId[] {
        if (this.singleplayer) {
            return [
                this.localClientId,
            ];
        }

        return this.roomConnection?.getAllClientIds() || [];
    }

    /** Initialize room discovery and transport without opening a room. */
    public async initMultiplayer(params: Readonly<MultiplayerInitParams>) {
        this.debugLog('initializing multiplayer');
        await this.roomController.initMultiplayer(params);
        this.debugLog('multiplayer initialized');
    }

    /** Detects if this controller is the room host or not. */
    public isHost(): boolean {
        return this.singleplayer || this.roomConnection?.isHost() || false;
    }

    /** Detects if this controller is connected to a room or not. */
    public isConnected(): boolean {
        return this.singleplayer || this.roomConnection?.isConnected() || false;
    }

    /** Join or create a room. Every client from a previous room leaves. */
    public async joinOrCreateRoom(
        room: Readonly<RoomInput>,
        timeoutOptions: Readonly<MultiplayerConnectionTimeoutOptions> = {},
    ) {
        if (this.joiningRoom) {
            throw new Error('Room join already in progress.');
        }
        const previousRoomConnection = this.roomConnection;
        const wasSingleplayer = this.singleplayer;

        this.debugLog(`joining or creating room '${room.roomName}' (${room.roomId})`);

        this.joiningRoom = true;
        try {
            const roomConnection = await this.joinRoomConnection({
                previousRoomConnection,
                room,
                timeoutOptions,
            });

            this.prepareForNewRoom({
                previousRoomConnection,
                wasSingleplayer,
                roomConnection,
            });
            this.singleplayer = false;
            this.attachMultiplayerRoomConnection(roomConnection);
            this.debugLog(
                `attached connection; client=${roomConnection.clientId} host=${this.isHost()} connected=${this.isConnected()}`,
            );
        } finally {
            this.joiningRoom = false;
        }
    }

    /** Join through the core room controller while preserving the previous connection on failure. */
    protected async joinRoomConnection({
        previousRoomConnection,
        room,
        timeoutOptions,
    }: Readonly<{
        previousRoomConnection: MultiplayerRoomConnection<Message> | undefined;
        room: Readonly<RoomInput>;
        timeoutOptions: Readonly<MultiplayerConnectionTimeoutOptions>;
    }>) {
        try {
            await this.roomController.joinOrCreateRoom(room, timeoutOptions);
            const roomConnection = assertWrap.isDefined(
                this.roomController.currentConnection,
                'Cannot start multiplayer: room connection is missing.',
            );
            this.debugLog(
                `room controller joined room '${room.roomName}' (${room.roomId}); client=${roomConnection.clientId} host=${roomConnection.isHost()}`,
            );

            return roomConnection;
        } catch (error) {
            this.debugLog(`join room failed: ${String(error)}`);
            this.roomConnection = previousRoomConnection;
            throw error;
        }
    }

    /** Attach an established room transport and start the room's activity. */
    protected attachMultiplayerRoomConnection(
        roomConnection: Readonly<MultiplayerRoomConnection<Message>>,
    ) {
        this.debugLog(
            `attached room connection; client=${roomConnection.clientId} host=${roomConnection.isHost()} connected=${roomConnection.isConnected()} connectedClients=${roomConnection.getConnectedClientIds().length} allClients=${roomConnection.getAllClientIds().length}`,
        );
        this.roomConnection = roomConnection;
        this.watchHost();
        this.startRoomActivity(roomConnection);
    }

    /** Leave the current room or single player connection. */
    public leaveRoom() {
        this.stopRoomActivity();
        this.forgetRoom();

        if (!this.currentConnection) {
            this.debugLog('leaveRoom called without a current connection');
            return;
        }

        this.debugLog(`leaving room '${this.roomId || 'unknown'}'`);
        this.stopWatchingHost();
        this.roomConnection = undefined;
        this.singleplayer = false;
        this.roomController.leaveRoom();
    }

    /** Cleanup everything. */
    public override destroy() {
        this.debugLog('destroying controller');
        this.stopRoomActivity();
        this.stopWatchingHost();
        this.roomConnection = undefined;
        this.singleplayer = false;
        this.roomController.destroy();
        super.destroy();
    }

    /** Forward core room-controller events into this controller. */
    protected listenToRoomController() {
        this.roomController.listen(MultiplayerControllerRoomListEvent, (event) => {
            this.dispatch(event);
        });
        this.roomController.listen(MultiplayerControllerConnectionEvent, (event) => {
            this.debugLog(
                `connection event received: api=${String(event.detail.api)} room=${String(event.detail.room)}`,
            );
            this.dispatch(event);
        });
        this.roomController.listen(MultiplayerControllerClientStatusEvent, (event) => {
            this.debugLog(`client event received: ${JSON.stringify(event.detail)}`);
            this.handleClientStatus?.(event.detail);
            this.dispatch(event);
        });
        this.roomController.listen(MultiplayerControllerMessageEvent<Message>, (event) => {
            this.debugLog(`message event received from ${event.sourceClientId}`);
            if (this.roomConnection && !this.isHost()) {
                this.lastHostMessageAt = performance.now();
            }
            this.handleReceivedMessage(event.sourceClientId, event.detail);
        });
    }

    /**
     * On members, calls `dropHost` on the room connection once the host has sent nothing for
     * `hostTimeout`. Call this whenever a room connection is attached.
     */
    protected watchHost() {
        this.stopWatchingHost();
        this.lastHostMessageAt = performance.now();
        this.hostWatchIntervalId = globalThis.setInterval(() => {
            const now = performance.now();

            if (
                !this.roomConnection ||
                this.roomConnection.isHost() ||
                !this.roomConnection.isConnected()
            ) {
                this.lastHostMessageAt = now;
            } else if (
                now - this.lastHostMessageAt >
                convertDuration(this.hostTimeout, {
                    milliseconds: true,
                }).milliseconds
            ) {
                this.debugLog('host sent nothing for too long; dropping it');
                this.lastHostMessageAt = now;
                this.roomConnection.dropHost();
            }
        }, hostWatchInterval.milliseconds);
    }

    /** Stops what {@link watchHost} started. */
    protected stopWatchingHost() {
        globalThis.clearInterval(this.hostWatchIntervalId);
        this.hostWatchIntervalId = undefined;
    }

    /** Write a multiplayer debug log when debug logging is enabled. */
    protected debugLog(message: string) {
        log.if(this.debugMultiplayer).faint(`[multiplayer] ${message}`);
    }
}
