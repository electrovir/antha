// cspell:words koffi
import {assert, assertWrap} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {withScratchDir} from '../test-util/with-scratch-dir.js';
import {bundleElectronMain} from './bundle-app-scripts.js';
import {electronMainFileName} from './electron-main-file-name.js';

describe(bundleElectronMain.name, () => {
    it('imports koffi from where it is installed', async () => {
        await withScratchDir('bundle-', async (dirPath) => {
            const outputFilePath = join(dirPath, electronMainFileName);
            await bundleElectronMain({
                outputFilePath,
                useInstalledKoffi: true,
                webDirPath: 'web',
            });

            const koffiUrls = [
                ...(await readFile(outputFilePath, 'utf8')).matchAll(
                    /import\("(file:[^"]+koffi[^"]+)"\)/g,
                ),
            ].map(
                ([
                    ,
                    koffiUrl,
                ]) => koffiUrl || '',
            );

            assert.isLengthAtLeast(koffiUrls, 1);
            assert.isTrue(koffiUrls.every((koffiUrl) => existsSync(fileURLToPath(koffiUrl))));
            /** `linux-rumble.ts` uses koffi's named exports, which its CommonJS entry lacks. */
            await Promise.all(
                koffiUrls.map(async (koffiUrl) => {
                    assert.isFunction(assertWrap.hasKey(await import(koffiUrl), 'load').load);
                }),
            );
        });
    });
});
