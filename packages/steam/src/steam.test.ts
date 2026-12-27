import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {type SteamBridge, steamBridgeGlobalKey} from './steam-bridge.js';

describe('steam', () => {
    it('uses the bridge the preload script exposes', async () => {
        const bridge: SteamBridge = {
            call() {
                return Promise.resolve('result');
            },
            onEvent() {},
        };
        Reflect.set(globalThis, steamBridgeGlobalKey, bridge);

        try {
            const {steam} = await import('./steam.js');

            assert.deepEquals<unknown, unknown>(await steam?.user.getCurrentUser(), 'result');
        } finally {
            Reflect.deleteProperty(globalThis, steamBridgeGlobalKey);
        }
    });
});
