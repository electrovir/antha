import {type UtcIsoString} from 'date-vir';
import {defineSteamMethod} from '../steam-method.js';

/**
 * An achievement and the current player's progress on it.
 *
 * @category Internal
 */
export type SteamAchievement = {
    /** The "API Name" from the Steamworks site. */
    name: string;
    /** Translated into the player's language. */
    displayName: string;
    /** Translated into the player's language. Empty for a hidden achievement. */
    description: string;
    isHidden: boolean;
    isUnlocked: boolean;
    /** Missing while locked. */
    unlockedAt: UtcIsoString | undefined;
};

/**
 * Definitions for `steam.achievements`. Achievements themselves are created on the Steamworks site.
 *
 * @category Internal
 */
export const steamAchievementsApi = {
    list: defineSteamMethod<SteamAchievement[]>()({}),
    /** Shows Steam's popup the first time. Does nothing when it is already unlocked. */
    unlock: defineSteamMethod<void>()({
        name: '',
    }),
    /** Locks an achievement again. Meant for testing. */
    clear: defineSteamMethod<void>()({
        name: '',
    }),
    /** Shows a "3 of 10" popup. This saves nothing and never unlocks the achievement. */
    showProgress: defineSteamMethod<void>()({
        name: '',
        currentProgress: 0,
        maxProgress: 0,
    }),
};
