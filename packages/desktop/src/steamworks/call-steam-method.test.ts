import {assert} from '@augment-vir/assert';
import {type SelectFrom} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {callSteamMethod, type SteamApiImplementation} from './call-steam-method.js';

/** Only what these tests reach. */
const implementation = {
    cloud: {
        readFile({path}: Readonly<{path: string}>) {
            return new TextEncoder().encode(path);
        },
    },
} satisfies {
    cloud: SelectFrom<SteamApiImplementation['cloud'], {readFile: true}>;
} as Partial<Record<keyof SteamApiImplementation, object>> as SteamApiImplementation;

describe(callSteamMethod.name, () => {
    it('runs the named method', async () => {
        assert.deepEquals(
            await callSteamMethod(implementation, {
                group: 'cloud',
                method: 'readFile',
                params: {
                    path: 'save.json',
                },
            }),
            new TextEncoder().encode('save.json'),
        );
    });
    it('rejects invalid params', async () => {
        await assert.throws(
            callSteamMethod(implementation, {
                group: 'cloud',
                method: 'readFile',
                params: {
                    path: 5,
                },
            }),
        );
    });
    it('rejects methods that do not exist', async () => {
        await assert.throws(
            callSteamMethod(implementation, {
                group: 'cloud',
                method: 'constructor',
                params: {},
            }),
            {
                matchMessage: "Steam method 'cloud.constructor' does not exist",
            },
        );
        await assert.throws(
            callSteamMethod(implementation, {
                group: 'missing',
                method: 'readFile',
                params: {},
            }),
            {
                matchMessage: "Steam method 'missing.readFile' does not exist",
            },
        );
    });
    it('rejects something that is not a call', async () => {
        await assert.throws(callSteamMethod(implementation, 'cloud.readFile'));
    });
});
