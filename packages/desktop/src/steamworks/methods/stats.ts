/* node:coverage disable: this only calls Steam. */
import {type SteamApi} from '@antha/steam';
import {assert} from '@augment-vir/assert';
import {createOutputBuffer} from '../native-buffers.js';
import {
    type SteamMethodImplementations,
    type SteamworksContext,
} from '../steam-method-implementations.js';
import {assertSteamSuccess} from '../steam-result.js';

/**
 * Implements `steam.stats`.
 *
 * @category Internal
 */
export function createStatMethods({
    dispatcher,
    steamworks: {
        functions: {SteamUserStats},
    },
}: Readonly<SteamworksContext>): SteamMethodImplementations<SteamApi['stats']> {
    dispatcher.on('UserStatsStored', ({result}) => {
        assertSteamSuccess(result, 'Steam failed to save stats or achievements');
    });

    /**
     * Steam's integer and float functions each fail for the other type of stat, which is the only
     * way to tell the types apart.
     */
    return {
        get({name}) {
            const value = createOutputBuffer('int32');

            if (SteamUserStats.GetStatInt32(name, value)) {
                return value.readInt32LE();
            }

            assert.isTrue(
                SteamUserStats.GetStatFloat(name, value),
                `The game has no '${name}' stat, or Steam is offline and hasn't loaded it yet.`,
            );
            return value.readFloatLE();
        },
        set({name, value}) {
            assert.isTrue(
                /** `| 0` is how JavaScript truncates and wraps to 32 bits. */
                (value === (value | 0) && SteamUserStats.SetStatInt32(name, value)) ||
                    SteamUserStats.SetStatFloat(name, value),
                `Steam refused to set the '${name}' stat to ${value}.`,
            );
        },
        store() {
            assert.isTrue(SteamUserStats.StoreStats(), 'Steam failed to save stats.');
        },
    };
}
