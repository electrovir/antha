import {describe, itCases} from '@augment-vir/test';
import {epochSecondsToIsoString} from './epoch-seconds-to-iso-string.js';

describe(epochSecondsToIsoString.name, () => {
    itCases(epochSecondsToIsoString, [
        {
            it: 'converts seconds',
            input: 1_700_000_000,
            expect: '2023-11-14T22:13:20.000Z',
        },
    ]);
});
