import {assert} from '@augment-vir/assert';
import {describe, it, itCases} from '@augment-vir/test';
import {readFile, symlink, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {withScratchDir} from '../test-util/with-scratch-dir.js';
import {
    getPreviewImageExtension,
    listWorkshopFiles,
    readWorkshopFile,
    writeWorkshopFiles,
} from './workshop-files.js';

const levelData = new Uint8Array([
    1,
    2,
    3,
]);

describe('Workshop files', () => {
    it('lists and reads what was written', async () => {
        await withScratchDir('workshop-', async (dirPath) => {
            await writeWorkshopFiles({
                dirPath,
                files: {
                    'levels/one.bin': levelData,
                    'info.json': new Uint8Array(),
                },
            });

            assert.deepEquals(await listWorkshopFiles(dirPath), [
                'info.json',
                'levels/one.bin',
            ]);
            assert.deepEquals(
                await readWorkshopFile({
                    installPath: dirPath,
                    path: 'levels/one.bin',
                }),
                levelData,
            );
        });
    });
    it('supports an item that is one file', async () => {
        await withScratchDir('workshop-', async (dirPath) => {
            const installPath = join(dirPath, 'item.bin');
            await writeFile(installPath, levelData);
            await writeFile(join(dirPath, 'neighbor.bin'), levelData);

            assert.deepEquals(await listWorkshopFiles(installPath), [
                'item.bin',
            ]);
            assert.deepEquals(
                await readWorkshopFile({
                    installPath,
                    path: 'item.bin',
                }),
                levelData,
            );
            await assert.throws(
                readWorkshopFile({
                    installPath,
                    path: 'neighbor.bin',
                }),
                {
                    matchMessage: "The Workshop item has no 'neighbor.bin' file",
                },
            );
        });
    });
    it('blocks reads outside of the item', async () => {
        await withScratchDir('workshop-', async (dirPath) => {
            const installPath = join(dirPath, 'item');
            await writeWorkshopFiles({
                dirPath,
                files: {
                    'secret.txt': levelData,
                    'item/info.json': levelData,
                },
            });
            await symlink(join(dirPath, 'secret.txt'), join(installPath, 'link.txt'));

            await Promise.all(
                [
                    '../secret.txt',
                    'link.txt',
                    'missing.txt',
                ].map(async (path) => {
                    await assert.throws(
                        readWorkshopFile({
                            installPath,
                            path,
                        }),
                        {
                            matchMessage: `The Workshop item has no '${path}' file`,
                        },
                    );
                }),
            );
        });
    });
    it('blocks writes outside of the directory', async () => {
        await withScratchDir('workshop-', async (dirPath) => {
            await assert.throws(
                writeWorkshopFiles({
                    dirPath: join(dirPath, 'item'),
                    files: {
                        '../escaped.txt': levelData,
                    },
                }),
                {
                    matchMessage: "Invalid Workshop file path: '../escaped.txt'",
                },
            );
            await assert.throws(readFile(join(dirPath, 'escaped.txt')));
        });
    });
});

describe(getPreviewImageExtension.name, () => {
    itCases(getPreviewImageExtension, [
        {
            it: 'recognizes a PNG',
            input: new Uint8Array([
                0x89,
                0x50,
                0x4e,
                0x47,
                0x0d,
            ]),
            expect: '.png',
        },
        {
            it: 'rejects other data',
            input: new Uint8Array([
                0x3c,
                0x68,
            ]),
            throws: {
                matchMessage: 'must be a JPG, PNG, or GIF file',
            },
        },
    ]);
});
