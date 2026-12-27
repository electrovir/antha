import {defineSteamMethod} from '../steam-method.js';

/**
 * Definitions for `steam.stats`. Stats themselves are created on the Steamworks site.
 *
 * @category Internal
 */
export const steamStatsApi = {
    get: defineSteamMethod<number>()({
        /** The stat's "API Name" from the Steamworks site. */
        name: '',
    }),
    /**
     * Changes a stat on this machine only, until `store` is called or the game exits. Rejects a
     * fraction for a stat that the Steamworks site lists as an integer, and a lower value for a
     * stat that it lists as increment only.
     */
    set: defineSteamMethod<void>()({
        name: '',
        value: 0,
    }),
    /**
     * Starts uploading every changed stat, and unlocks achievements tied to them. Steam limits how
     * often this can run, so call it at natural breaks like the end of a level.
     */
    store: defineSteamMethod<void>()({}),
};
