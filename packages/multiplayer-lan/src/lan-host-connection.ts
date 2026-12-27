import {
    type ClientId,
    createMultiplayerId,
    MessageDelivery,
    type MultiplayerRoomConnection,
    type MultiplayerTransportParams,
    type RoomId,
} from '@antha/multiplayer-core';
import {type JsonCompatibleValue, PromiseQueue, wait} from '@augment-vir/common';
import {type AnyDuration} from 'date-vir';
import {checkWrapValidShape} from 'object-shape-tester';
import {findLanIncompatibility} from './lan-protocol.js';
import {
    lanJoinFrameShape,
    lanMessageFrameShape,
    type LanRoomContext,
    type LanRoomFrame,
    LanRoomFrameType,
} from './lan-room-frames.js';
import {LanRejectionReason} from './lan-room-rejection-error.js';

/** How long a connection may take to send its join frame. */
const joinTimeout = {
    milliseconds: 5000,
} as const satisfies AnyDuration;

/** Slows down guessing a room password. */
const wrongPasswordDelay = {
    seconds: 1,
} as const satisfies AnyDuration;

/**
 * A member of a hosted LAN room.
 *
 * @category Internal
 */
export type LanMember = {
    clientId: ClientId;
    clientSecret: string;
};

/**
 * The room connection of a LAN host.
 *
 * @category Internal
 */
export class LanHostConnection<Message extends JsonCompatibleValue>
    implements MultiplayerRoomConnection<Message>
{
    public readonly clientId: ClientId;
    public readonly roomId: RoomId;
    protected readonly members = new Map<number, LanMember>();
    /** Connections that haven't sent their join frame yet, with the timer that closes them. */
    protected readonly joinTimeoutIds = new Map<number, ReturnType<typeof setTimeout>>();
    /** Admits one joiner at a time, so `acceptConnection` sees every earlier admission. */
    protected readonly admissionQueue = new PromiseQueue();
    protected isOpen = false;
    protected isDestroyed = false;

    constructor(
        protected readonly context: Readonly<LanRoomContext>,
        protected readonly params: Readonly<MultiplayerTransportParams<Message>>,
    ) {
        this.clientId = params.clientId || createMultiplayerId.client();
        this.roomId = params.room.roomId;
    }

    /** Starts advertising the room, then reports this side as its host. */
    public async open() {
        await this.advertise();
        this.isOpen = true;
        this.params.onConnectionUpdate({
            newHost: this.clientId,
        });
    }

    /** Tells everyone browsing the room's current details. Does nothing once destroyed. */
    public async advertise() {
        if (this.isDestroyed) {
            return;
        }
        await this.context.bridge.host({
            advertisement: {
                ...this.context.versions,
                roomId: this.roomId,
                roomName: this.params.room.roomName,
                hasRoomPassword: !!this.params.room.roomPassword,
                clientCount: this.members.size + 1,
                summary: this.context.getSummary(),
            },
        });
    }

    /** Takes an incoming connection, which becomes a member once its join frame passes. */
    public addJoiningConnection(connectionId: number) {
        this.joinTimeoutIds.set(
            connectionId,
            setTimeout(() => {
                this.joinTimeoutIds.delete(connectionId);
                this.context.bridge.close({
                    connectionId,
                });
            }, joinTimeout.milliseconds),
        );
        this.context.routes.set(connectionId, {
            onMessage: async (data) => {
                await this.receive({
                    connectionId,
                    data,
                });
            },
            onClose: async () => {
                this.stopJoinTimeout(connectionId);
                const member = this.members.get(connectionId);
                if (member) {
                    this.members.delete(connectionId);
                    this.params.onConnectionUpdate({
                        lostMember: member.clientId,
                    });
                    await this.advertise();
                }
            },
        });
    }

    public isHost() {
        return true;
    }

    public isConnected() {
        return this.isOpen && !this.isDestroyed;
    }

    public getConnectedClientIds() {
        return [...this.members.values()].map((member) => member.clientId);
    }

    public getAllClientIds() {
        return [
            ...this.getConnectedClientIds(),
            this.clientId,
        ];
    }

    public sendMessage(message: Readonly<Message>, delivery?: MessageDelivery | undefined) {
        this.members.forEach((member, connectionId) => {
            this.sendFrame({
                connectionId,
                frame: {
                    type: LanRoomFrameType.Message,
                    message: message satisfies Readonly<Message> as Message,
                },
                delivery,
            });
        });
    }

    public sendToOnlyOneClient(
        clientId: ClientId,
        message: Readonly<Message>,
        delivery?: MessageDelivery | undefined,
    ) {
        this.members.forEach((member, connectionId) => {
            if (member.clientId === clientId) {
                this.sendFrame({
                    connectionId,
                    frame: {
                        type: LanRoomFrameType.Message,
                        message: message satisfies Readonly<Message> as Message,
                    },
                    delivery,
                });
            }
        });
    }

    public dropHost() {}

    /** Tells every member the room ended, so they don't try to reconnect. */
    public destroy() {
        this.isDestroyed = true;
        [
            ...this.members.keys(),
            ...this.joinTimeoutIds.keys(),
        ].forEach((connectionId) => {
            this.sendFrame({
                connectionId,
                frame: {
                    type: LanRoomFrameType.Ended,
                },
            });
            this.context.bridge.close({
                connectionId,
            });
        });
        this.members.clear();
        this.joinTimeoutIds.forEach((timeoutId) => {
            clearTimeout(timeoutId);
        });
        this.joinTimeoutIds.clear();
        this.context.releaseHost(this);
    }

    /** Returns whether the connection was still waiting to join. */
    protected stopJoinTimeout(connectionId: number) {
        clearTimeout(this.joinTimeoutIds.get(connectionId));
        return this.joinTimeoutIds.delete(connectionId);
    }

    /** Members are keyed by connection id, so this searches them. */
    protected findMember(clientId: ClientId) {
        return [...this.members.values()].find((member) => member.clientId === clientId);
    }

    /** Sends reliably unless told otherwise. */
    protected sendFrame({
        connectionId,
        frame,
        delivery = MessageDelivery.Reliable,
    }: Readonly<{
        connectionId: number;
        frame: Readonly<LanRoomFrame>;
        delivery?: MessageDelivery | undefined;
    }>) {
        this.context.bridge.send({
            connectionId,
            data: frame,
            delivery,
        });
    }

    /** Passes a member's game messages on and admits a joining connection's first frame. */
    protected async receive({
        connectionId,
        data,
    }: Readonly<{connectionId: number; data: JsonCompatibleValue}>) {
        const member = this.members.get(connectionId);
        if (member) {
            const frame = checkWrapValidShape(data, lanMessageFrameShape);
            if (frame) {
                this.params.onMessage(
                    member.clientId,
                    frame.message satisfies JsonCompatibleValue as Message,
                );
            }
        } else if (this.stopJoinTimeout(connectionId)) {
            await this.admissionQueue.add(async () => {
                try {
                    await this.admit({
                        connectionId,
                        data,
                    });
                } catch (error) {
                    this.context.bridge.close({
                        connectionId,
                    });
                    throw error;
                }
            });
        }
    }

    /**
     * Resolves to `undefined` when the joiner may join. A reconnecting member skips
     * `acceptConnection`, since it already counts toward the room.
     */
    protected async findRejectionReason(join: Readonly<typeof lanJoinFrameShape.runtimeType>) {
        const existingMember = this.findMember(join.clientId);

        if (join.roomId !== this.params.room.roomId) {
            return LanRejectionReason.UnknownRoom;
        } else if (
            findLanIncompatibility({
                local: this.context.versions,
                remote: join,
            })
        ) {
            return LanRejectionReason.Incompatible;
        } else if (join.roomPassword !== this.params.room.roomPassword) {
            await wait(wrongPasswordDelay);
            return LanRejectionReason.WrongPassword;
        } else if (
            join.clientId === this.clientId ||
            (existingMember && existingMember.clientSecret !== join.clientSecret)
        ) {
            return LanRejectionReason.DuplicateClient;
        } else if (existingMember || (await this.params.acceptConnection(join.clientId))) {
            return undefined;
        } else {
            return LanRejectionReason.NotAccepted;
        }
    }

    /**
     * Accepts or rejects a joining connection from its join frame. Closes it if the frame is
     * malformed.
     */
    protected async admit({
        connectionId,
        data,
    }: Readonly<{connectionId: number; data: JsonCompatibleValue}>) {
        const join = checkWrapValidShape(data, lanJoinFrameShape);
        const rejectionReason = join && (await this.findRejectionReason(join));

        if (!join || this.isDestroyed || !this.context.routes.has(connectionId)) {
            this.context.bridge.close({
                connectionId,
            });
            return;
        } else if (rejectionReason) {
            this.sendFrame({
                connectionId,
                frame: {
                    type: LanRoomFrameType.Rejected,
                    reason: rejectionReason,
                },
            });
            this.context.bridge.close({
                connectionId,
            });
            return;
        }

        /** A reconnecting member replaces its old connection, which may not have timed out yet. */
        this.members.forEach((member, memberConnectionId) => {
            if (member.clientId === join.clientId) {
                this.members.delete(memberConnectionId);
                this.context.bridge.close({
                    connectionId: memberConnectionId,
                });
                this.params.onConnectionUpdate({
                    lostMember: member.clientId,
                });
            }
        });

        this.members.set(connectionId, {
            clientId: join.clientId,
            clientSecret: join.clientSecret,
        });
        this.sendFrame({
            connectionId,
            frame: {
                type: LanRoomFrameType.Accepted,
                hostClientId: this.clientId,
            },
        });
        this.params.onConnectionUpdate({
            newMember: join.clientId,
        });
        await this.advertise();
    }
}
