import {enumShape, optionalShape} from 'object-shape-tester';
import {defineSteamMethod} from '../steam-method.js';
import {type SteamUser} from './steam-user.api.js';

/**
 * Which scores rank first.
 *
 * @category Internal
 */
export enum SteamLeaderboardSort {
    LowestFirst = 'lowest-first',
    HighestFirst = 'highest-first',
}

/**
 * How Steam's own pages show the leaderboard's scores.
 *
 * @category Internal
 */
export enum SteamLeaderboardDisplay {
    Number = 'number',
    Seconds = 'seconds',
    Milliseconds = 'milliseconds',
}

/**
 * Which slice of a leaderboard to read.
 *
 * @category Internal
 */
export enum SteamLeaderboardRange {
    /** `start` and `end` are ranks, where 1 is first place. */
    Global = 'global',
    /** `start` and `end` are offsets from the current player, so -4 to 5 gives ten entries. */
    AroundUser = 'around-user',
    /** Every friend with a score. `start` and `end` are ignored. */
    Friends = 'friends',
}

/**
 * One player's place on a leaderboard.
 *
 * @category Internal
 */
export type SteamLeaderboardEntry = {
    user: SteamUser;
    /** Counts up from 1. */
    globalRank: number;
    score: number;
};

/**
 * What happened to an uploaded score.
 *
 * @category Internal
 */
export type SteamLeaderboardUpload = {
    /** `false` when the player already had a better score. */
    isScoreChanged: boolean;
    globalRank: number;
};

/**
 * Definitions for `steam.leaderboards`.
 *
 * @category Internal
 */
export const steamLeaderboardsApi = {
    /**
     * Creates a leaderboard unless it already exists. The other methods reject for a leaderboard
     * that was never created here or on the Steamworks site.
     */
    ensure: defineSteamMethod<void>()({
        leaderboardName: '',
        sort: enumShape(SteamLeaderboardSort),
        display: enumShape(SteamLeaderboardDisplay),
    }),
    /** Steam allows ten uploads per ten minutes, and only one at a time. */
    uploadScore: defineSteamMethod<SteamLeaderboardUpload>()({
        leaderboardName: '',
        /** A 32-bit integer. */
        score: 0,
        /** Overwrites the player's score even when it was better. */
        replaceBetterScore: optionalShape(false, {
            alsoUndefined: true,
        }),
    }),
    listEntries: defineSteamMethod<SteamLeaderboardEntry[]>()({
        leaderboardName: '',
        range: enumShape(SteamLeaderboardRange),
        start: 0,
        /** Inclusive. Steam returns at most 100 entries at a time. */
        end: 0,
    }),
};
