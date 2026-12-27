/* node:coverage disable: this only calls Steam. */
import {
    type SteamApi,
    SteamLeaderboardDisplay,
    SteamLeaderboardRange,
    SteamLeaderboardSort,
} from '@antha/steam';
import {assert} from '@augment-vir/assert';
import {createArray, PromiseQueue} from '@augment-vir/common';
import {
    type SteamMethodImplementations,
    type SteamworksContext,
} from '../steam-method-implementations.js';
import {loadSteamUser, toSteamUser} from '../steam-users.js';
import {type NativeInteger} from '../steamworks-functions.js';

/** Steam's `ELeaderboardSortMethod`. */
const sortNumbers: Readonly<Record<SteamLeaderboardSort, number>> = {
    [SteamLeaderboardSort.LowestFirst]: 1,
    [SteamLeaderboardSort.HighestFirst]: 2,
};

/** Steam's `ELeaderboardDisplayType`. */
const displayNumbers: Readonly<Record<SteamLeaderboardDisplay, number>> = {
    [SteamLeaderboardDisplay.Number]: 1,
    [SteamLeaderboardDisplay.Seconds]: 2,
    [SteamLeaderboardDisplay.Milliseconds]: 3,
};

/** Steam's `ELeaderboardDataRequest`. */
const rangeNumbers: Readonly<Record<SteamLeaderboardRange, number>> = {
    [SteamLeaderboardRange.Global]: 0,
    [SteamLeaderboardRange.AroundUser]: 1,
    [SteamLeaderboardRange.Friends]: 2,
};

/** Steam's `ELeaderboardUploadScoreMethod`. */
const keepBestScore = 1;
const replaceScore = 2;

/**
 * Implements `steam.leaderboards`.
 *
 * @category Internal
 */
export function createLeaderboardMethods(
    context: Readonly<SteamworksContext>,
): SteamMethodImplementations<SteamApi['leaderboards']> {
    const {SteamUserStats} = context.steamworks.functions;
    const leaderboardIds = new Map<string, NativeInteger>();
    /** Steam only allows one upload at a time. */
    const uploadQueue = new PromiseQueue();

    async function waitForLeaderboard({
        callId,
        leaderboardName,
    }: Readonly<{
        callId: NativeInteger;
        leaderboardName: string;
    }>) {
        const {isFound, leaderboardId} = await context.dispatcher.waitForCall(
            callId,
            'LeaderboardFindResult',
        );
        assert.isTruthy(isFound, `Steam has no '${leaderboardName}' leaderboard for this game.`);
        leaderboardIds.set(leaderboardName, leaderboardId);
        return leaderboardId;
    }

    async function findLeaderboardId(leaderboardName: string) {
        return (
            leaderboardIds.get(leaderboardName) ||
            (await waitForLeaderboard({
                callId: SteamUserStats.FindLeaderboard(leaderboardName),
                leaderboardName,
            }))
        );
    }

    return {
        async ensure({display, leaderboardName, sort}) {
            await waitForLeaderboard({
                callId: SteamUserStats.FindOrCreateLeaderboard(
                    leaderboardName,
                    sortNumbers[sort],
                    displayNumbers[display],
                ),
                leaderboardName,
            });
        },
        async uploadScore({leaderboardName, replaceBetterScore, score}) {
            assert.strictEquals(score, score | 0, 'A leaderboard score must be a 32-bit integer.');
            const leaderboardId = await findLeaderboardId(leaderboardName);

            return await uploadQueue.add(async () => {
                const upload = await context.dispatcher.waitForCall(
                    SteamUserStats.UploadLeaderboardScore(
                        leaderboardId,
                        replaceBetterScore ? replaceScore : keepBestScore,
                        score,
                        undefined,
                        0,
                    ),
                    'LeaderboardScoreUploaded',
                );
                assert.isTruthy(
                    upload.isSuccess,
                    `Steam refused a score for the '${leaderboardName}' leaderboard.`,
                );

                return {
                    isScoreChanged: !!upload.isScoreChanged,
                    globalRank: upload.globalRank,
                };
            });
        },
        async listEntries({end, leaderboardName, range, start}) {
            const {entriesId, entryCount} = await context.dispatcher.waitForCall(
                SteamUserStats.DownloadLeaderboardEntries(
                    await findLeaderboardId(leaderboardName),
                    rangeNumbers[range],
                    start,
                    end,
                ),
                'LeaderboardScoresDownloaded',
            );
            const entries = createArray(entryCount, (index) => {
                const entry = context.steamworks.createStructBuffer('LeaderboardEntry');
                assert.isTrue(
                    SteamUserStats.GetDownloadedLeaderboardEntry(
                        entriesId,
                        index,
                        entry,
                        undefined,
                        0,
                    ),
                    'Steam failed to read a leaderboard entry.',
                );
                return context.steamworks.decodeStruct('LeaderboardEntry', entry);
            });

            return await Promise.all(
                entries.map(async ({globalRank, score, userId}) => {
                    await loadSteamUser(context, {
                        isAvatarNeeded: false,
                        userId,
                    });
                    return {
                        user: toSteamUser(context, userId),
                        globalRank,
                        score,
                    };
                }),
            );
        },
    };
}
