import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {anthaDesktop, anthaDesktopGlobalKey, type AnthaDesktopApi} from './antha-desktop.js';

describe('anthaDesktop', () => {
    it('is undefined outside the desktop app', () => {
        assert.isUndefined(anthaDesktop);
    });

    it('is the API the preload script exposes', async () => {
        const api: AnthaDesktopApi = {
            quit() {},
        };
        Reflect.set(globalThis, anthaDesktopGlobalKey, api);

        try {
            /** The query gives a fresh module instance that reads the global set above. */
            const freshModule: Readonly<typeof import('./antha-desktop.js')> = await import(
                new URL('antha-desktop.ts?with-global', import.meta.url).href
            );

            assert.strictEquals(freshModule.anthaDesktop, api);
        } finally {
            Reflect.deleteProperty(globalThis, anthaDesktopGlobalKey);
        }
    });
});
