import {RoomRejectionError, type RoomInput} from '@antha/multiplayer-core';
import {type SetOptionalAndNullable} from '@augment-vir/common';

/**
 * Why a LAN host turned a joiner away.
 *
 * @category Internal
 */
export enum LanRejectionReason {
    /** The host is hosting a different room now. */
    UnknownRoom = 'unknown-room',
    /** The game id, protocol version, or content version differs from the host's. */
    Incompatible = 'incompatible',
    WrongPassword = 'wrong-password',
    /** Another joiner in the room already uses this client id. */
    DuplicateClient = 'duplicate-client',
    /** The host game's `acceptConnection` returned `false`. */
    NotAccepted = 'not-accepted',
}

/**
 * Same as `RoomRejectionError`, plus the reason the LAN host gave.
 *
 * @category Error
 */
export class LanRoomRejectionError extends RoomRejectionError {
    public override readonly name = 'LanRoomRejectionError';
    constructor(
        room: Readonly<SetOptionalAndNullable<RoomInput, 'roomPassword'>>,
        public readonly reason: LanRejectionReason,
    ) {
        super(room);
        this.message = `LAN room connection rejected: ${reason}.`;
    }
}
