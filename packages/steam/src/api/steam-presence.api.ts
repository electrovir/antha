import {defineSteamMethod} from '../steam-method.js';

/**
 * Definitions for `steam.presence`: what friends see the player doing.
 *
 * @category Internal
 */
export const steamPresenceApi = {
    /**
     * Sets one value. Two keys are special to Steam. `steam_display` names a translated line from
     * the Steamworks site, like `#Status_InLevel`. `connect` gives friends a "Join Game" button,
     * and its value reaches the friend's game in a `JoinRequested` event.
     */
    set: defineSteamMethod<void>()({
        key: '',
        /** An empty string removes the key. */
        value: '',
    }),
    clear: defineSteamMethod<void>()({}),
};
