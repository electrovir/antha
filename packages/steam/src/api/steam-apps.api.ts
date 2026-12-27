// cspell:words schinese
import {defineSteamMethod} from '../steam-method.js';

/**
 * Valve's own gaming devices.
 *
 * @category Internal
 */
export enum SteamHardware {
    Deck = 'deck',
    Machine = 'machine',
    Frame = 'frame',
}

/**
 * One of the game's DLCs.
 *
 * @category Internal
 */
export type SteamDlc = {
    appId: number;
    name: string;
    /** Whether its store page is live. */
    isAvailable: boolean;
    /** Whether the player owns it and has it installed. */
    isInstalled: boolean;
};

/**
 * What Steam says about where and how the game is running.
 *
 * @category Internal
 */
export type SteamEnvironment = {
    /** Missing on a normal PC, and on Valve hardware newer than this package. */
    hardware: SteamHardware | undefined;
    /** Also `true` in the Steam Deck's Gaming Mode. */
    isBigPicture: boolean;
    /** The game language picked in Steam, as Steam's own name for it (`'english'`, `'schinese'`). */
    language: string;
};

/**
 * Definitions for `steam.apps`: the game itself, its DLC, and what the player owns.
 *
 * @category Internal
 */
export const steamAppsApi = {
    getEnvironment: defineSteamMethod<SteamEnvironment>()({}),
    /**
     * What the game was started with, as one string. When a friend's "Join Game" button started it,
     * this has that friend's `connect` presence value. Anyone can put anything in a `steam://`
     * link, so don't trust it.
     */
    getLaunchCommand: defineSteamMethod<string>()({}),
    /** Whether the player owns an app, such as an earlier game in the series. */
    isOwned: defineSteamMethod<boolean>()({
        appId: 0,
    }),
    listDlc: defineSteamMethod<SteamDlc[]>()({}),
    /** Downloads DLC the player owns. A `DlcInstalled` event says when it is ready. */
    installDlc: defineSteamMethod<void>()({
        appId: 0,
    }),
};
