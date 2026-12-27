import {enumShape, optionalShape} from 'object-shape-tester';
import {steamUserIdShape} from '../steam-id.js';
import {defineSteamMethod} from '../steam-method.js';

/**
 * Pages the Steam overlay can open to.
 *
 * @category Internal
 */
export enum SteamOverlayPage {
    Achievements = 'achievements',
    Community = 'community',
    Friends = 'friends',
    /** The game's official Steam group. */
    GameGroup = 'game-group',
    Players = 'players',
    Settings = 'settings',
    Stats = 'stats',
}

/**
 * Pages about one player that the Steam overlay can open to.
 *
 * @category Internal
 */
export enum SteamOverlayUserPage {
    AddFriend = 'add-friend',
    Chat = 'chat',
    Profile = 'profile',
}

/**
 * Definitions for `steam.overlay`. Opening anything does nothing while the overlay is disabled.
 *
 * @category Internal
 */
export const steamOverlayApi = {
    /**
     * `false` for the first few seconds after launch, when the player turned the overlay off, and
     * when the game wasn't launched through Steam.
     */
    isEnabled: defineSteamMethod<boolean>()({}),
    openPage: defineSteamMethod<void>()({
        page: enumShape(SteamOverlayPage),
    }),
    openUserPage: defineSteamMethod<void>()({
        userId: steamUserIdShape,
        page: enumShape(SteamOverlayUserPage),
    }),
    openWebPage: defineSteamMethod<void>()({
        /** Must include `https://`. */
        url: '',
    }),
    /** Opens a store page. */
    openStore: defineSteamMethod<void>()({
        /** Use this for DLC. Defaults to the running game. */
        appId: optionalShape(0, {
            alsoUndefined: true,
        }),
    }),
};
