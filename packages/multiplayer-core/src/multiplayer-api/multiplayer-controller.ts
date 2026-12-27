import {waitUntil} from '@augment-vir/assert';
import {
    ensureError,
    ensureErrorAndPrependMessage,
    type JsonCompatibleValue,
    makeWritable,
    type MaybePromise,
    type PartialWithUndefined,
    wrapInTry,
} from '@augment-vir/common';
import {type FindPortOptions} from '@rest-vir/api';
import {type AnyDuration, convertDuration} from 'date-vir';
import {
    defineTypedCustomEvent,
    ListenTarget,
    type RemoveListenerCallback,
} from 'typed-event-target';
import {type ClientId, type RoomId} from '../multiplayer-id.js';
import {type MessageDelivery} from '../webrtc/webrtc-controller.js';
import {
    connectionOpenTimeout,
    type MultiplayerConnectionUpdate,
    type RoomInput,
    WebrtcMultiplayerConnectionUpdateEvent,
    WebrtcMultiplayerController,
    WebrtcMultiplayerMessageEvent,
} from '../webrtc/webrtc-multiplayer-controller.js';
import {
    collectConnectionDiagnostics,
    createTimeoutSignal,
    type MultiplayerConnectionTimeoutOptions,
    rejectOnAbort,
} from './connection-timeout.js';
import {RoomRejectionError} from './errors.js';
import {
    type MultiplayerClientRooms,
    multiplayerHealthEndpoint,
    multiplayerRoomsEndpoint,
} from './multiplayer-api.js';
import {createMultiplayerApiClient, type MultiplayerApiClient} from './multiplayer-client.js';

/**
 * STUN servers used when `MultiplayerInitParams.stunServerUrls` is omitted. This is Cloudflare's
 * public STUN server, a third-party service: by default, every client sends a request to it,
 * exposing that client's public IP address to Cloudflare, so peers can discover how to reach each
 * other across NATs. To use different STUN servers, set `stunServerUrls` to your own list. To use
 * no STUN server at all, set `stunServerUrls` to `[]`.
 *
 * @category Internal
 */
export const defaultStunServerUrls: ReadonlyArray<string> = [
    'stun.cloudflare.com:3478',
];

/**
 * Connection state for {@link MultiplayerRoomController}.
 *
 * @category Internal
 */
export enum MultiplayerConnectionState {
    Connecting = 'connecting',
    Connected = 'connected',
    /** The connection has not been started or has been gracefully terminated. */
    Disconnected = 'disconnected',
}

/**
 * API and room connection state for {@link MultiplayerRoomController}.
 *
 * @category Internal
 */
export type ApiAndRoomConnectionState = {
    api: MultiplayerConnectionState | Error;
    room: MultiplayerConnectionState | Error;
};

/**
 * Empty or totally disconnected state for {@link ApiAndRoomConnectionState}.
 *
 * @category Internal
 */
export const emptyApiAndRoomConnectionState: Readonly<ApiAndRoomConnectionState> = {
    room: MultiplayerConnectionState.Disconnected,
    api: MultiplayerConnectionState.Disconnected,
};

/**
 * Room operations shared by all transports and synchronization strategies.
 *
 * @category Internal
 */
export type MultiplayerRoomConnection<Message extends JsonCompatibleValue> = {
    /** The id assigned to the local room client. */
    clientId: ClientId;
    /** Whether the local client is currently the room host. */
    isHost(): boolean;
    /** Whether the local client has an active room connection. */
    isConnected(): boolean;
    /** Get the ids of clients with active peer connections. */
    getConnectedClientIds(): ClientId[];
    /** Get every known client id in the room, including the host when known. */
    getAllClientIds(): ClientId[];
    /**
     * Send a message through the room connection: from the host to every member, or from a member
     * to the host. Delivery defaults to reliable.
     */
    sendMessage(message: Readonly<Message>, delivery?: MessageDelivery | undefined): void;
    /** Send a message from the host to one specific room client. Delivery defaults to reliable. */
    sendToOnlyOneClient(
        clientId: ClientId,
        message: Readonly<Message>,
        delivery?: MessageDelivery | undefined,
    ): void;
    /**
     * On a member, treat the host as lost: drop its connection and rejoin the room, recreating it
     * if the host is gone. Does nothing on the host.
     */
    dropHost(): void;
    /** Terminate the room connection and release transport resources. */
    destroy(): void;
};

/**
 * Create a fresh transport for each room attempt. The controller destroys the connection if opening
 * or preparing it fails, and when the player leaves the room.
 *
 * @category Internal
 */
export type MultiplayerTransport<Message extends JsonCompatibleValue> = {
    connection: MultiplayerRoomConnection<Message>;
    /** Resolve when connected. Throw RoomRejectionError if the host denies entry. */
    open(abortSignal: AbortSignal | undefined): Promise<void>;
    /** Optional details for an opening error. Omit any credentials or peer addresses. */
    describeFailure?: (() => Promise<string | undefined>) | undefined;
};

/**
 * Inputs and callbacks for a single room attempt.
 *
 * @category Internal
 */
export type MultiplayerTransportParams<Message extends JsonCompatibleValue> = {
    gameId: string;
    room: Readonly<RoomInput>;
    clientId: ClientId | undefined;
    /** Undefined when discovery and transport run without an Antha server. */
    multiplayerApiClient: Readonly<MultiplayerApiClient> | undefined;
    stunServerUrls: ReadonlyArray<string>;
    /** Ask the host whether to admit a peer before opening its connection. */
    acceptConnection(clientId: ClientId): MaybePromise<boolean>;
    /** Forward incoming messages with the id of the peer that sent them. */
    onMessage(sourceClientId: ClientId, message: Message): void;
    /** Notify the room controller when membership or the host changes. */
    onConnectionUpdate(update: MultiplayerConnectionUpdate): void;
};

function createWebrtcTransport<Message extends JsonCompatibleValue>({
    gameId,
    room,
    clientId,
    multiplayerApiClient,
    stunServerUrls,
    acceptConnection,
    onMessage,
    onConnectionUpdate,
}: Readonly<MultiplayerTransportParams<Message>>): MultiplayerTransport<Message> {
    if (!multiplayerApiClient) {
        throw new Error('WebRTC requires a multiplayer API client for signaling.');
    }
    const connection = new WebrtcMultiplayerController<Message>(
        gameId,
        multiplayerApiClient,
        stunServerUrls,
        room,
        clientId,
        ({connectingClientId}) => acceptConnection(connectingClientId),
    );
    connection.listen(WebrtcMultiplayerMessageEvent<Message>, ({sourceClientId, detail}) => {
        onMessage(sourceClientId, detail);
    });
    connection.listen(WebrtcMultiplayerConnectionUpdateEvent, ({detail}) => {
        onConnectionUpdate(detail);
    });
    return {
        connection,
        async open(abortSignal) {
            await connection.initConnection({
                abortSignal,
            });
            await rejectOnAbort(
                waitUntil.isTruthy(() => connection.isConnected() || connection.isDestroyed, {
                    timeout: connectionOpenTimeout,
                }),
                abortSignal,
            );
            if (!connection.isConnected()) {
                throw new RoomRejectionError(room);
            }
        },
        async describeFailure() {
            const details = await connection.describeOwnConnection();
            return details
                ? `WebRTC connection to the room host did not open (${details}).`
                : undefined;
        },
    };
}

/**
 * Constructor parameters for {@link MultiplayerRoomController}.
 *
 * @category Internal
 */
export type MultiplayerRoomControllerParams<Message extends JsonCompatibleValue> = {
    /**
     * A unique string id that represents your game so that your lobby server can serve multiple
     * games at once. Your lobby server will need to know this game id ahead of time and match it to
     * your frontend's origin.
     *
     * If this is left empty, make sure your lobby server (if you have any) handles that, and only
     * handles one game at a time.
     */
    gameId: string;
} & PartialWithUndefined<{
    /** Reuse an existing local client id when establishing a multiplayer connection. */
    clientId: ClientId;
    /**
     * Prepare a newly connected room before it replaces the current room. Throwing keeps the
     * current room connected and discards the candidate connection.
     */
    prepareConnection: (
        connection: Readonly<MultiplayerRoomConnection<Message>>,
    ) => MaybePromise<void>;
    /**
     * This is fired when a peer attempts to connect to the host client (this will only be fired if
     * your client is the host). Return `true` to accept the connection. Return `false` to reject
     * it.
     *
     * @default accept all connections
     */
    acceptConnection?:
        | ((
              connectingClientId: ClientId,
              multiplayerController: MultiplayerRoomController<Message>,
          ) => MaybePromise<boolean>)
        | undefined;
}>;

/**
 * Supply both callbacks to run without an Antha multiplayer server.
 *
 * @category Internal
 */
export type MultiplayerProviders = {
    /** Called on each room poll. Return undefined to keep the last list when discovery fails. */
    listRooms: (gameId: string) => MaybePromise<Readonly<MultiplayerClientRooms> | undefined>;
    /** Overrides WebRTC for room traffic. */
    createTransport: <Message extends JsonCompatibleValue>(
        params: Readonly<MultiplayerTransportParams<Message>>,
    ) => MultiplayerTransport<Message>;
};

/**
 * Multiplayer mode parameters for {@link MultiplayerRoomController}.
 *
 * @category Internal
 */
export type MultiplayerInitParams = (
    | ({
          /** The origin of the server running the multiplayer API. */
          backendOrigin: string;
          /** If set, this will override the internal multiplayer API. */
          multiplayerApiClient?: Readonly<MultiplayerApiClient> | undefined;
      } & PartialWithUndefined<MultiplayerProviders>)
    | ({
          backendOrigin?: undefined;
          multiplayerApiClient?: undefined;
      } & MultiplayerProviders)
) &
    PartialWithUndefined<{
        /**
         * Set to `undefined` or `false` to disable port scanning. Set to `true` to enable port
         * scanning. Set to an options object to configure port scanning.
         *
         * It is useful to enable this so that clients can find the port that your multiplayer
         * server is running on in case it must change. Note that port scanning will not be active
         * if your `backendOrigin` does not contain a port.
         *
         * @default undefined
         */
        portScanOptions: Omit<FindPortOptions, 'startOrigin'> | boolean;
        /**
         * How long to wait before fetching the list of rooms again.
         *
         * @default {seconds: 10}
         */
        roomUpdateInterval: AnyDuration;
        /**
         * STUN server URLs used to help clients establish WebRTC connections to each other.
         *
         * When omitted, this defaults to {@link defaultStunServerUrls}, which uses Cloudflare's
         * public STUN server (a third-party service). Set this to your own list to use different
         * servers, or to `[]` to use no STUN server at all.
         *
         * @default defaultStunServerUrls
         */
        stunServerUrls: ReadonlyArray<string>;
    }> &
    MultiplayerConnectionTimeoutOptions;

/**
 * This is fired when a room message is received.
 *
 * @category Events
 */
export class MultiplayerControllerMessageEvent<
    Message extends JsonCompatibleValue,
> extends defineTypedCustomEvent<any>()('multiplayer-controller-message') {
    public declare detail: Message;

    constructor(
        public readonly sourceClientId: ClientId,
        detail: Message,
    ) {
        super({
            detail,
        });
    }
}

/**
 * This is called whenever the room list updates, even if there were no changes to the room list. By
 * default, room list updates are off. Use `MultiplayerRoomController.startRoomUpdates` to start
 * room list updates.
 *
 * @category Events
 */
export class MultiplayerControllerRoomListEvent extends defineTypedCustomEvent<
    Readonly<MultiplayerClientRooms>
>()('multiplayer-controller-room-list') {}

/**
 * Callback fired whenever the room list is fetched from the multiplayer API.
 *
 * @category Internal
 */
export type MultiplayerControllerRoomListListener = (
    rooms: Readonly<MultiplayerClientRooms>,
) => MaybePromise<void>;

/**
 * This is fired in the following situations:
 *
 * - A new host for the room was selected
 * - The room host was lost
 * - A new room client was added (only fired on the host client)
 * - A room client was lost (only fired on the host client)
 *
 * @category Events
 */
export class MultiplayerControllerClientStatusEvent extends defineTypedCustomEvent<
    Readonly<MultiplayerConnectionUpdate>
>()('multiplayer-controller-client-status') {}

/**
 * Fires when the controller's connection state is updated.
 *
 * @category Events
 */
export class MultiplayerControllerConnectionEvent extends defineTypedCustomEvent<ApiAndRoomConnectionState>()(
    'multiplayer-controller-connection',
) {}

/**
 * All events emitted by this controller.
 *
 * @category Internal
 */
export type AllMultiplayerRoomControllerEvents<Message extends JsonCompatibleValue> =
    | MultiplayerControllerMessageEvent<Message>
    | MultiplayerControllerRoomListEvent
    | MultiplayerControllerClientStatusEvent
    | MultiplayerControllerConnectionEvent;

/**
 * A generic multiplayer room controller. It manages API connectivity, room discovery, and room
 * messages. It does not impose a game-state synchronization strategy.
 *
 * @category Main
 */
export class MultiplayerRoomController<
    Message extends JsonCompatibleValue = any,
> extends ListenTarget<AllMultiplayerRoomControllerEvents<Message>> {
    /** All events emitted by this controller. */
    public static readonly events = {
        MultiplayerControllerMessageEvent,
        MultiplayerControllerRoomListEvent,
        MultiplayerControllerClientStatusEvent,
        MultiplayerControllerConnectionEvent,
    };
    /** All events emitted by this controller. */
    public readonly events = MultiplayerRoomController.events;

    public static readonly knownErrors = {
        RoomRejectionError,
    };
    public readonly knownErrors = MultiplayerRoomController.knownErrors;
    protected isListeningToRoomUpdates = false;

    /** Currently joined room id. If a room has not been joined yet, this will be empty. */
    public readonly roomId: RoomId | undefined;
    /** The current connection state of the controller's connection to a backend API. */
    public readonly apiConnectionState: ApiAndRoomConnectionState['api'] =
        MultiplayerConnectionState.Disconnected;
    /** The current connection state of the controller's connection to a multiplayer room. */
    public readonly roomConnectionState: ApiAndRoomConnectionState['room'] =
        MultiplayerConnectionState.Disconnected;

    /** Current room connection. */
    public currentConnection: MultiplayerRoomConnection<Message> | undefined;
    /**
     * Rooms that have rejected the current player, with the password they were rejected with, so
     * the player doesn't keep trying to connect to them. Another password can still be tried.
     */
    protected rejectedRoomPasswords = new Map<RoomId, string>();
    protected readonly destroyController = new AbortController();
    /**
     * The current multiplayer API client. This will be `undefined` before multiplayer starts or if
     * playing in single player or using serverless providers.
     */
    public multiplayerApiClient: Readonly<MultiplayerApiClient> | undefined;
    /** Used to keep track of the room update interval. */
    protected roomUpdateIntervalId: ReturnType<typeof globalThis.setInterval> | undefined;
    /** This is populated when `.initMultiplayer` is called. */
    protected multiplayerParams: Readonly<MultiplayerInitParams> | undefined;

    /** Get the current client's id. This will return `undefined` if there is no current connection. */
    public getClientId(): ClientId | undefined {
        return this.currentConnection?.clientId;
    }

    /**
     * Get all connected client ids.
     *
     * - For host clients, this indicates how many member clients are connected to the host client,
     *   _not_ including the host itself.
     * - For non-host clients, this only lists the local connection used to reach the host.
     */
    public getConnectedClientIds(): ClientId[] {
        return this.currentConnection?.getConnectedClientIds() || [];
    }

    /**
     * Get all room client ids.
     *
     * - For host clients, this indicates how many clients are connected to the room, including the
     *   host client itself.
     * - For non-host clients, this includes the member client and the host client once connected.
     */
    public getAllClientIds(): ClientId[] {
        return this.currentConnection?.getAllClientIds() || [];
    }

    constructor(protected readonly params: MultiplayerRoomControllerParams<Message>) {
        super();
    }

    /**
     * Initialize room discovery and transport. This does not open a room or start host pings; those
     * begin when {@link MultiplayerRoomController.joinOrCreateRoom} establishes a room connection.
     */
    public async initMultiplayer(params: Readonly<MultiplayerInitParams>) {
        if (
            this.apiConnectionState === MultiplayerConnectionState.Connecting ||
            this.roomConnectionState === MultiplayerConnectionState.Connecting
        ) {
            throw new Error('Multiplayer initialization or room join already in progress.');
        } else if (this.currentConnection) {
            throw new Error('Cannot initialize multiplayer while connected to a room.');
        }
        this.stopRoomInterval();
        this.multiplayerParams = undefined;
        this.multiplayerApiClient = undefined;
        this.updateConnectionState({
            api: MultiplayerConnectionState.Connecting,
        });
        const abortSignal = createTimeoutSignal(params.timeout);

        try {
            if (params.backendOrigin != undefined) {
                const api =
                    params.multiplayerApiClient ||
                    (await createMultiplayerApiClient({
                        gameId: this.params.gameId,
                        portScanOptions: params.portScanOptions,
                        backendOrigin: params.backendOrigin,
                        timeout: params.timeout,
                    }));

                const output = await api.fetch(multiplayerHealthEndpoint).GET({
                    options: {
                        signal: abortSignal || null,
                    },
                });
                if (!output.Ok) {
                    throw new Error(`Failed to find multiplayer API at ${api.baseUrl}.`);
                }

                this.multiplayerApiClient = api;
            }
            this.rejectedRoomPasswords.clear();
            this.multiplayerParams = params;
            this.startRoomInterval();
            this.updateConnectionState({
                api: MultiplayerConnectionState.Connected,
            });
        } catch (error: unknown) {
            this.updateConnectionState({
                api: ensureError(error),
            });
            throw error;
        }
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
        this.isListeningToRoomUpdates = true;
        this.startRoomInterval();

        if (callback) {
            return this.listen(MultiplayerControllerRoomListEvent, async (event) => {
                await callback(event.detail);
            });
        } else {
            return undefined;
        }
    }

    /** Turn off room list updates and remove callbacks added via `startRoomUpdates`. */
    public stopRoomUpdates() {
        this.isListeningToRoomUpdates = false;
        this.stopRoomInterval();
    }

    /** Send a generic message to the current room. */
    public sendMessage(message: Readonly<Message>) {
        if (!this.currentConnection || !this.currentConnection.isConnected()) {
            throw new Error('Cannot send message: not connected to a room.');
        }

        this.currentConnection.sendMessage(message);
    }

    /** Detects if this controller is the room host or not. */
    public isHost(): boolean {
        return this.currentConnection?.isHost() || false;
    }

    /** Detects if this controller is connected to a room or not. */
    public isConnected(): boolean {
        return this.currentConnection?.isConnected() || false;
    }

    /** Cleanup everything. */
    public override destroy() {
        this.destroyController.abort();
        super.destroy();
        this.updateConnectionState({
            room: MultiplayerConnectionState.Disconnected,
            api: MultiplayerConnectionState.Disconnected,
        });
        this.currentConnection?.destroy();
        this.stopRoomUpdates();
    }

    /** Join or create a room. */
    public async joinOrCreateRoom(
        room: Readonly<RoomInput>,
        {timeout}: Readonly<MultiplayerConnectionTimeoutOptions> = {},
    ) {
        if (!this.multiplayerParams) {
            throw new Error(
                'Cannot join room. Please start this controller in multiplayer mode to join rooms.',
            );
        } else if (this.roomConnectionState === MultiplayerConnectionState.Connecting) {
            throw new Error('Room join already in progress.');
        } else if (this.rejectedRoomPasswords.get(room.roomId) === room.roomPassword) {
            throw new RoomRejectionError(room);
        }

        const previousConnection = this.currentConnection;
        const previousRoomId = this.roomId;
        const timeoutSignal = createTimeoutSignal(timeout);
        const abortSignal = timeoutSignal
            ? AbortSignal.any([
                  this.destroyController.signal,
                  timeoutSignal,
              ])
            : this.destroyController.signal;
        abortSignal.throwIfAborted();

        this.updateConnectionState({
            room: MultiplayerConnectionState.Connecting,
        });

        let transport: MultiplayerTransport<Message> | undefined;
        try {
            transport = (this.multiplayerParams.createTransport || createWebrtcTransport)<Message>({
                gameId: this.params.gameId,
                multiplayerApiClient: this.multiplayerApiClient,
                stunServerUrls: this.multiplayerParams.stunServerUrls || defaultStunServerUrls,
                room,
                clientId: this.params.clientId,
                acceptConnection: (clientId) => {
                    return this.params.acceptConnection?.(clientId, this) ?? true;
                },
                onMessage: (sourceClientId, message) => {
                    this.dispatch(new MultiplayerControllerMessageEvent(sourceClientId, message));
                },
                onConnectionUpdate: (detail) => {
                    this.dispatch(
                        new MultiplayerControllerClientStatusEvent({
                            detail,
                        }),
                    );
                },
            });
            try {
                await rejectOnAbort(transport.open(abortSignal), abortSignal);
            } catch (error) {
                if (error instanceof RoomRejectionError) {
                    this.rejectedRoomPasswords.set(room.roomId, room.roomPassword);
                    throw error;
                }
                const details =
                    transport.describeFailure &&
                    (await collectConnectionDiagnostics(
                        transport.describeFailure.bind(transport),
                        abortSignal,
                    ));
                throw details ? ensureErrorAndPrependMessage(error, details) : error;
            }
            await rejectOnAbort(
                Promise.resolve(this.params.prepareConnection?.(transport.connection)),
                abortSignal,
            );
            abortSignal.throwIfAborted();
            this.currentConnection = transport.connection;
            previousConnection?.destroy();
            makeWritable(this).roomId = room.roomId;
            this.stopRoomUpdates();
            this.updateConnectionState({
                room: MultiplayerConnectionState.Connected,
            });
        } catch (error) {
            transport?.connection.destroy();
            if (this.destroyController.signal.aborted) {
                throw error;
            }

            if (previousConnection) {
                this.currentConnection = previousConnection;
                makeWritable(this).roomId = previousRoomId;
                this.updateConnectionState({
                    room: MultiplayerConnectionState.Connected,
                });
            } else {
                this.currentConnection = undefined;
                this.updateConnectionState({
                    room: ensureError(error),
                });
            }
            throw error;
        }
    }

    /** Leave the current room or single player connection. */
    public leaveRoom() {
        if (!this.currentConnection) {
            return;
        }

        makeWritable(this).roomId = undefined;
        this.currentConnection.destroy();
        this.currentConnection = undefined;
        this.updateConnectionState({
            room: MultiplayerConnectionState.Disconnected,
        });
    }

    /** Set the current connection state and fire listeners. */
    protected updateConnectionState(state: Partial<ApiAndRoomConnectionState>) {
        if (state.api) {
            makeWritable(this).apiConnectionState = state.api;
        }
        if (state.room) {
            makeWritable(this).roomConnectionState = state.room;
        }
        this.dispatch(
            new MultiplayerControllerConnectionEvent({
                detail: {
                    room: this.roomConnectionState,
                    api: this.apiConnectionState,
                },
            }),
        );
    }

    /** Stop polling for room updates. */
    protected stopRoomInterval() {
        globalThis.clearInterval(this.roomUpdateIntervalId);
        this.roomUpdateIntervalId = undefined;
    }

    /** Starts polling for room updates and fires listeners. */
    protected startRoomInterval() {
        this.stopRoomInterval();
        const params = this.multiplayerParams;
        if (!this.isListeningToRoomUpdates || !params) {
            return;
        }

        let startedPolls = 0;
        let lastDeliveredPoll = 0;
        const intervalId = globalThis.setInterval(
            async () => {
                if (this.roomUpdateIntervalId !== intervalId) {
                    return;
                }
                const poll = ++startedPolls;
                const rooms = await wrapInTry(
                    async () => {
                        if (params.listRooms) {
                            return await params.listRooms(this.params.gameId);
                        }
                        const output = await this.multiplayerApiClient
                            ?.fetch(multiplayerRoomsEndpoint)
                            .GET({
                                searchParams: {
                                    gameId: [this.params.gameId],
                                },
                            });
                        return output?.Ok?.responseData;
                    },
                    {
                        fallbackValue: undefined,
                    },
                );
                if (rooms && this.roomUpdateIntervalId === intervalId && poll > lastDeliveredPoll) {
                    lastDeliveredPoll = poll;
                    this.dispatch(
                        new MultiplayerControllerRoomListEvent({
                            detail: rooms,
                        }),
                    );
                }
            },
            convertDuration(
                params.roomUpdateInterval || {
                    seconds: 10,
                },
                {
                    milliseconds: true,
                },
            ).milliseconds,
        );
        this.roomUpdateIntervalId = intervalId;
    }
}
