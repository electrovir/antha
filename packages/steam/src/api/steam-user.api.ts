import {enumShape} from 'object-shape-tester';
import {type SteamUserId, steamUserIdShape} from '../steam-id.js';
import {defineSteamMethod} from '../steam-method.js';

/**
 * A Steam player.
 *
 * @category Internal
 */
export type SteamUser = {
    userId: SteamUserId;
    /** The player's current display name. Players can change it, so never use it as an id. */
    name: string;
};

/**
 * Avatar sizes that Steam serves.
 *
 * @category Internal
 */
export enum SteamAvatarSize {
    /** 32×32 pixels. */
    Small = 'small',
    /** 64×64 pixels. */
    Medium = 'medium',
    /** Up to 184×184 pixels. */
    Large = 'large',
}

/**
 * A decoded image. `new ImageData(new Uint8ClampedArray(pixels), width, height)` draws it on a
 * canvas.
 *
 * @category Internal
 */
export type SteamImageData = {
    width: number;
    height: number;
    /** RGBA, one byte per channel. */
    pixels: Uint8Array;
};

/**
 * Proof of the player's identity, for a game server to verify.
 *
 * @category Internal
 */
export type SteamAuthTicket = {
    /** Give this to `cancelAuthTicket`. */
    ticketId: number;
    /** What Steam's `ISteamUserAuth/AuthenticateUserTicket` web API takes as its `ticket`. */
    hexTicket: string;
};

/**
 * Definitions for `steam.user`.
 *
 * @category Internal
 */
export const steamUserApi = {
    /** The player running the game. */
    getCurrentUser: defineSteamMethod<SteamUser>()({}),
    /** Looks up any player, such as someone in the same lobby. */
    getUser: defineSteamMethod<SteamUser>()({
        userId: steamUserIdShape,
    }),
    /** The current player's friends. */
    listFriends: defineSteamMethod<(SteamUser & {isOnline: boolean})[]>()({}),
    /** Resolves to `undefined` for a player with no avatar. */
    getAvatar: defineSteamMethod<SteamImageData | undefined>()({
        userId: steamUserIdShape,
        size: enumShape(SteamAvatarSize),
    }),
    /**
     * Creates a ticket that a game server exchanges with Steam's web API to learn who is really
     * connecting. A Steam ID sent on its own proves nothing.
     */
    createAuthTicket: defineSteamMethod<SteamAuthTicket>()({
        /** Names the service the ticket is for. The server must pass Steam the same string. */
        serviceName: '',
    }),
    /** Call when the player is done with the server the ticket was for. */
    cancelAuthTicket: defineSteamMethod<void>()({
        ticketId: 0,
    }),
};
