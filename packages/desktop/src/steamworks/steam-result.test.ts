import {describe, itCases} from '@augment-vir/test';
import {assertSteamSuccess} from './steam-result.js';

describe(assertSteamSuccess.name, () => {
    itCases(assertSteamSuccess, [
        {
            it: 'accepts success',
            inputs: [
                1,
                'Failed to save',
            ],
            throws: undefined,
        },
        {
            it: 'names a failure',
            inputs: [
                3,
                'Failed to save',
            ],
            throws: {
                matchMessage: 'Failed to save: NoConnection.',
            },
        },
        {
            it: 'handles a result newer than this package',
            inputs: [
                9999,
                'Failed to save',
            ],
            throws: {
                matchMessage: 'Failed to save: result 9999.',
            },
        },
    ]);
});
