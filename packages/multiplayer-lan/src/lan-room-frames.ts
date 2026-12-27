import {multiplayerIdShapes} from '@antha/multiplayer-core';
import {type JsonCompatibleValue, type MaybePromise} from '@augment-vir/common';
import {defineShape, enumShape, exactShape, unionShape, unknownShape} from 'object-shape-tester';
import {type LanBridge} from './lan-bridge.js';
import {type LanSummary, type LanVersions} from './lan-protocol.js';
import {LanRejectionReason} from './lan-room-rejection-error.js';

/**
 * Kinds of room messages between a LAN host and its members.
 *
 * @category Internal
 */
export enum LanRoomFrameType {
    /** The first message from a joiner. */
    Join = 'join',
    Accepted = 'accepted',
    Rejected = 'rejected',
    /** The host closed the room, so members shouldn't reconnect. */
    Ended = 'ended',
    /** A game message. */
    Message = 'message',
}

/**
 * Shape definition for the first room message from a joiner.
 *
 * @category Internal
 */
export const lanJoinFrameShape = defineShape({
    type: exactShape(LanRoomFrameType.Join),
    clientId: multiplayerIdShapes.client(),
    /**
     * Lets a member that reconnects replace its old connection, which the host may not know is gone
     * yet.
     */
    clientSecret: '',
    roomId: multiplayerIdShapes.room(),
    roomPassword: '',
    gameId: '',
    protocolVersion: 0,
    contentVersion: '',
});

/**
 * Shape definition for a room message that carries a game message.
 *
 * @category Internal
 */
export const lanMessageFrameShape = defineShape({
    type: exactShape(LanRoomFrameType.Message),
    message: unknownShape<JsonCompatibleValue>(),
});

/**
 * Shape definition for room messages from a LAN host to a member.
 *
 * @category Internal
 */
export const lanHostFrameShape = defineShape(
    unionShape(
        {
            type: exactShape(LanRoomFrameType.Accepted),
            hostClientId: multiplayerIdShapes.client(),
        },
        {
            type: exactShape(LanRoomFrameType.Rejected),
            reason: enumShape(LanRejectionReason),
        },
        {
            type: exactShape(LanRoomFrameType.Ended),
        },
        lanMessageFrameShape,
    ),
);

/**
 * A room message between a LAN host and a member.
 *
 * @category Internal
 */
export type LanRoomFrame =
    | typeof lanJoinFrameShape.runtimeType
    | typeof lanHostFrameShape.runtimeType;

/**
 * Where `LanMultiplayer` sends a connection's events.
 *
 * @category Internal
 */
export type LanConnectionRoute = {
    /** Gets each message from the connection's peer. */
    onMessage(data: JsonCompatibleValue): MaybePromise<void>;
    /** Called once the connection closes, from either side. */
    onClose(): MaybePromise<void>;
};

/**
 * What `LanMultiplayer` shares with its room connections.
 *
 * @category Internal
 */
export type LanRoomContext = {
    bridge: LanBridge;
    versions: LanVersions;
    /** The summary that hosted rooms advertise. */
    getSummary(): LanSummary;
    routes: Map<number, LanConnectionRoute>;
    /** Called by a destroyed host connection. */
    releaseHost(host: unknown): void;
};
