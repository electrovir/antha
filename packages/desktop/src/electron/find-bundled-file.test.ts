// cspell:word fpackage
import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {join, resolve} from 'node:path';
import {findBundledFilePath} from './find-bundled-file.js';

const webDirPath = resolve(import.meta.dirname, '..', '..', 'test-files', 'web');

describe(findBundledFilePath.name, () => {
    it('finds a requested file', async () => {
        assert.strictEquals(
            await findBundledFilePath({
                requestUrl: 'app://game/sprites/player.png',
                webDirPath,
            }),
            join(webDirPath, 'sprites', 'player.png'),
        );
    });
    it('falls back to index.html for routes and directories', async () => {
        assert.deepEquals(
            await Promise.all(
                [
                    'app://game/',
                    'app://game/23-physics-3d',
                    'app://game/sprites',
                ].map((requestUrl) => {
                    return findBundledFilePath({
                        requestUrl,
                        webDirPath,
                    });
                }),
            ),
            [
                join(webDirPath, 'index.html'),
                join(webDirPath, 'index.html'),
                join(webDirPath, 'index.html'),
            ],
        );
    });
    it('rejects encoded paths that escape the web directory', async () => {
        assert.isUndefined(
            await findBundledFilePath({
                requestUrl: 'app://game/..%2F..%2Fpackage.json',
                webDirPath,
            }),
        );
    });
    it('rejects malformed percent escapes', async () => {
        assert.isUndefined(
            await findBundledFilePath({
                requestUrl: 'app://game/%E0%A4%A',
                webDirPath,
            }),
        );
    });
});
