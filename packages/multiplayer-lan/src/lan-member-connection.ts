import {
    type ClientId,
    connectionOpenTimeout,
    createMultiplayerId,
    createTimeoutSignal,
    MessageDelivery,
    type MultiplayerRoomConnection,
    type MultiplayerTransportParams,
    rejectOnAbort,
} from '@antha/multiplayer-core';
import {type JsonCompatibleValue, randomString} from '@augment-vir/common';
import {type AnyDuration} from 'date-vir';
import {checkWrapValidShape} from 'object-shape-tester';
import {dispatchByType} from './dispatch-by-type.js';
import {lanHostFrameShape, type LanRoomContext, LanRoomFrameType} from './lan-room-frames.js';
import {LanRoomRejectionError} from './lan-room-rejection-error.js';

const firstReconnectWait = {
    milliseconds: 250,
} as const satisfies AnyDuration;
const maxReconnectWait = {
    milliseconds: 5000,
} as const satisfies AnyDuration;

/**
 * The room connection of a LAN member. Reconnects to the host whenever the connection drops.
 *
 * @category Internal
 */
export class LanMemberConnection<Message extends JsonCompatibleValue>
    implements MultiplayerRoomConnection<Message>
{
    public readonly clientId: ClientId;
    protected readonly clientSecret = randomString(32);
    protected connectionId: number | undefined;
    protected hostClientId: ClientId | undefined;
    protected isAccepted = false;
    /** Set once the host rejects this member or ends the room, which stops reconnecting. */
    protected isFinished = false;
    protected isDestroyed = false;
    protected reconnectCount = 0;
    protected reconnectTimeoutId: ReturnType<typeof setTimeout> | undefined;
    /** Settles the join attempt in progress. */
    protected settleJoin: ((error?: Error) => void) | undefined;

    constructor(
        protected readonly context: Readonly<LanRoomContext>,
        protected readonly params: Readonly<MultiplayerTransportParams<Message>>,
        protected readonly host: Readonly<{address: string; gamePort: number}>,
    ) {
        this.clientId = params.clientId || createMultiplayerId.client();
    }

    /** Connects and joins the host's room. */
    public async join() {
        const {connectionId} = await this.context.bridge.connect({
            address: this.host.address,
            port: this.host.gamePort,
        });
        if (this.isDestroyed) {
            this.context.bridge.close({
                connectionId,
            });
            throw new Error('The LAN room connection was destroyed while connecting.');
        }

        this.connectionId = connectionId;
        this.context.routes.set(connectionId, {
            onMessage: (data) => {
                this.receive(data);
            },
            onClose: () => {
                this.handleClose();
            },
        });

        const joined = new Promise<void>((resolve, reject) => {
            this.settleJoin = (error) => {
                this.settleJoin = undefined;
                if (error) {
                    reject(error);
                } else {
                    resolve();
                }
            };
        });
        this.context.bridge.send({
            connectionId,
            data: {
                type: LanRoomFrameType.Join,
                clientId: this.clientId,
                clientSecret: this.clientSecret,
                roomId: this.params.room.roomId,
                roomPassword: this.params.room.roomPassword,
                ...this.context.versions,
            },
            delivery: MessageDelivery.Reliable,
        });

        try {
            await rejectOnAbort(joined, createTimeoutSignal(connectionOpenTimeout));
        } catch (error) {
            this.settleJoin = undefined;
            /**
             * Without its route, this connection's close can't reach `handleClose` after a later
             * join.
             */
            this.context.routes.delete(connectionId);
            this.context.bridge.close({
                connectionId,
            });
            this.connectionId = undefined;
            throw error;
        }
    }

    public isHost() {
        return false;
    }

    public isConnected() {
        return this.isAccepted && !this.isDestroyed;
    }

    public getConnectedClientIds() {
        return this.isConnected()
            ? [
                  this.clientId,
              ]
            : [];
    }

    public getAllClientIds() {
        return this.hostClientId
            ? [
                  this.clientId,
                  this.hostClientId,
              ]
            : [
                  this.clientId,
              ];
    }

    public sendMessage(message: Readonly<Message>, delivery?: MessageDelivery | undefined) {
        if (this.connectionId != undefined && this.isAccepted) {
            this.context.bridge.send({
                connectionId: this.connectionId,
                data: {
                    type: LanRoomFrameType.Message,
                    message: message satisfies Readonly<Message> as Message,
                },
                delivery: delivery || MessageDelivery.Reliable,
            });
        }
    }

    public sendToOnlyOneClient(
        clientId: ClientId,
        message: Readonly<Message>,
        delivery?: MessageDelivery | undefined,
    ) {
        if (clientId === this.hostClientId) {
            this.sendMessage(message, delivery);
        }
    }

    /** Closes the connection, which reconnects. */
    public dropHost() {
        if (this.connectionId != undefined) {
            this.context.bridge.close({
                connectionId: this.connectionId,
            });
        }
    }

    public destroy() {
        this.isDestroyed = true;
        clearTimeout(this.reconnectTimeoutId);
        this.settleJoin?.(new Error('The LAN room connection was destroyed.'));
        this.dropHost();
    }

    /** Handles a frame from the host. Ignores malformed frames. */
    protected receive(data: JsonCompatibleValue) {
        const frame = checkWrapValidShape(data, lanHostFrameShape);
        if (!frame) {
            return;
        }

        dispatchByType(frame, {
            [LanRoomFrameType.Accepted]: ({hostClientId}) => {
                if (!this.hostClientId) {
                    this.params.onConnectionUpdate({
                        newHost: hostClientId,
                    });
                }
                this.hostClientId = hostClientId;
                this.isAccepted = true;
                this.reconnectCount = 0;
                this.params.onConnectionUpdate({
                    connectedToHost: hostClientId,
                });
                this.settleJoin?.();
            },
            [LanRoomFrameType.Rejected]: ({reason}) => {
                this.isFinished = true;
                this.settleJoin?.(new LanRoomRejectionError(this.params.room, reason));
            },
            [LanRoomFrameType.Ended]: () => {
                this.isFinished = true;
                this.settleJoin?.(new Error('The LAN host ended the room.'));
            },
            [LanRoomFrameType.Message]: ({message}) => {
                if (this.hostClientId) {
                    this.params.onMessage(
                        this.hostClientId,
                        message satisfies JsonCompatibleValue as Message,
                    );
                }
            },
        });
    }

    /** Reconnects if the host had accepted this member. */
    protected handleClose() {
        const wasAccepted = this.isAccepted;
        this.connectionId = undefined;
        this.isAccepted = false;
        this.settleJoin?.(new Error('The LAN host closed the connection.'));

        if (wasAccepted && this.hostClientId && !this.isDestroyed) {
            this.params.onConnectionUpdate({
                lostHost: this.hostClientId,
            });
            this.scheduleReconnect();
        }
    }

    /**
     * Waits longer after each failed attempt, up to a limit. Does nothing once the host rejected
     * this member or ended the room.
     */
    protected scheduleReconnect() {
        if (this.isDestroyed || this.isFinished) {
            return;
        }
        const wait = Math.min(
            firstReconnectWait.milliseconds * 2 ** this.reconnectCount,
            maxReconnectWait.milliseconds,
        );
        this.reconnectCount++;
        this.reconnectTimeoutId = setTimeout(async () => {
            try {
                await this.join();
            } catch {
                this.scheduleReconnect();
            }
        }, wait);
    }
}
