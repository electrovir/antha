import {classShape, optionalShape} from 'object-shape-tester';
import {type SteamConnectionId, steamConnectionIdShape, steamUserIdShape} from '../steam-id.js';
import {defineSteamMethod} from '../steam-method.js';

/**
 * Where a connection is in its life.
 *
 * @category Internal
 */
export enum SteamConnectionState {
    /** An incoming connection stays here until `accept` is called on it. */
    Connecting = 'connecting',
    /** Accepted, and working out how to reach the other player. */
    FindingRoute = 'finding-route',
    Connected = 'connected',
    /** The other player closed it. */
    ClosedByPeer = 'closed-by-peer',
    /** It timed out or failed. */
    Failed = 'failed',
}

/**
 * Definitions for `steam.networking`: direct connections between two players, relayed through
 * Valve's servers so neither sees the other's IP address.
 *
 * @category Internal
 */
export const steamNetworkingApi = {
    /**
     * Lets other players connect to this one. Each arrives as a `ConnectionChanged` event with
     * `isIncoming` set, which must be accepted or closed.
     */
    startListening: defineSteamMethod<void>()({}),
    /** Also closes every connection that came in through it. */
    stopListening: defineSteamMethod<void>()({}),
    /** Starts connecting to a listening player. Watch `ConnectionChanged` for the outcome. */
    connect: defineSteamMethod<SteamConnectionId>()({
        userId: steamUserIdShape,
    }),
    accept: defineSteamMethod<void>()({
        connectionId: steamConnectionIdShape,
    }),
    /**
     * Closes a connection, after sending anything still queued. The other player gets a
     * `ClosedByPeer` event. This side gets no event.
     */
    close: defineSteamMethod<void>()({
        connectionId: steamConnectionIdShape,
        /** Given to the other player as `endReason`. */
        reason: optionalShape('', {
            alsoUndefined: true,
        }),
    }),
    /** Sends a message, which arrives whole as one `MessageReceived` event. */
    send: defineSteamMethod<void>()({
        connectionId: steamConnectionIdShape,
        /** At most 512 KiB. */
        data: classShape(Uint8Array),
        /**
         * Reliable messages always arrive, in order. Others can get lost or arrive out of order,
         * but never wait behind a lost one.
         */
        isReliable: false,
    }),
};
