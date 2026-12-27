/* node:coverage disable: this only calls Steam. */
import {type SteamApi} from '@antha/steam';
import {assert} from '@augment-vir/assert';
import {createArray} from '@augment-vir/common';
import {epochSecondsToIsoString} from '../../util/epoch-seconds-to-iso-string.js';
import {createOutputBuffer} from '../native-buffers.js';
import {
    type SteamMethodImplementations,
    type SteamworksContext,
} from '../steam-method-implementations.js';

/**
 * Implements `steam.achievements`.
 *
 * @category Internal
 */
export function createAchievementMethods({
    steamworks: {
        functions: {SteamUserStats},
    },
}: Readonly<SteamworksContext>): SteamMethodImplementations<SteamApi['achievements']> {
    function storeAchievements() {
        assert.isTrue(SteamUserStats.StoreStats(), 'Steam failed to save achievements.');
    }

    return {
        list() {
            return createArray(SteamUserStats.GetNumAchievements(), (index) => {
                const name = SteamUserStats.GetAchievementName(index) || '';
                const isUnlocked = createOutputBuffer('uint32');
                const unlockedAtSeconds = createOutputBuffer('uint32');
                SteamUserStats.GetAchievementAndUnlockTime(name, isUnlocked, unlockedAtSeconds);

                return {
                    name,
                    displayName: SteamUserStats.GetAchievementDisplayAttribute(name, 'name') || '',
                    description: SteamUserStats.GetAchievementDisplayAttribute(name, 'desc') || '',
                    isHidden: SteamUserStats.GetAchievementDisplayAttribute(name, 'hidden') === '1',
                    isUnlocked: !!isUnlocked.readUInt8(),
                    /** Steam gives zero for achievements unlocked before it recorded times. */
                    unlockedAt: unlockedAtSeconds.readUInt32LE()
                        ? epochSecondsToIsoString(unlockedAtSeconds.readUInt32LE())
                        : undefined,
                };
            });
        },
        unlock({name}) {
            assert.isTrue(
                SteamUserStats.SetAchievement(name),
                `The game has no '${name}' achievement, or Steam is offline and hasn't loaded it yet.`,
            );
            storeAchievements();
        },
        clear({name}) {
            assert.isTrue(
                SteamUserStats.ClearAchievement(name),
                `The game has no '${name}' achievement, or Steam is offline and hasn't loaded it yet.`,
            );
            storeAchievements();
        },
        showProgress({currentProgress, maxProgress, name}) {
            assert.isTrue(
                SteamUserStats.IndicateAchievementProgress(name, currentProgress, maxProgress),
                `Steam failed to show progress for the '${name}' achievement.`,
            );
        },
    };
}
