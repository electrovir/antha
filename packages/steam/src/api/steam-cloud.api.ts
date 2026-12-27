import {classShape} from 'object-shape-tester';
import {defineSteamMethod} from '../steam-method.js';

/**
 * A file saved in the player's Steam Cloud.
 *
 * @category Internal
 */
export type SteamCloudFile = {
    path: string;
    byteSize: number;
};

/**
 * Definitions for `steam.cloud`. Files are written on this machine right away, and Steam uploads
 * them when the game exits. The game needs a Steam Cloud quota set on the Steamworks site.
 *
 * @category Internal
 */
export const steamCloudApi = {
    /** `false` when the player or the game has Steam Cloud off. Files then stay on this machine. */
    isEnabled: defineSteamMethod<boolean>()({}),
    listFiles: defineSteamMethod<SteamCloudFile[]>()({}),
    /** Resolves to `undefined` when there is no such file. */
    readFile: defineSteamMethod<Uint8Array | undefined>()({
        path: '',
    }),
    /** Replaces the whole file. Rejects empty data, and data that goes over the game's quota. */
    writeFile: defineSteamMethod<void>()({
        /** Steam lowercases this. */
        path: '',
        data: classShape(Uint8Array),
    }),
    /** Deletes the file from the cloud and all of the player's machines. */
    deleteFile: defineSteamMethod<void>()({
        path: '',
    }),
};
