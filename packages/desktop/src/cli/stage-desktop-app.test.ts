import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {mkdir, mkdtemp, readdir, readFile, rm} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {appCliFileName} from '../app-cli/app-cli-file-name.js';
import {electronPreloadFileName} from '../electron/electron-preload-file-name.js';
import {SteamImage} from '../steam/steam-image.js';
import {electronMainFileName, StagedDirName, stageDesktopApp} from './stage-desktop-app.js';

const packageDirPath = resolve(import.meta.dirname, '..', '..');
const notCommittedDirPath = resolve(packageDirPath, '..', '..', '.not-committed');

function importsOnly(script: string, allowedSources: ReadonlyArray<string>) {
    return [
        ...script.matchAll(/from "([^"]+)"/g),
    ].every(
        ([
            ,
            source,
        ]) => !!source && (allowedSources.includes(source) || source.startsWith('node:')),
    );
}

async function withStagingDir(callback: (stagingDirPath: string) => Promise<void>) {
    await mkdir(notCommittedDirPath, {
        recursive: true,
    });
    const stagingDirPath = await mkdtemp(join(notCommittedDirPath, 'desktop-stage-'));

    try {
        await callback(stagingDirPath);
    } finally {
        await rm(stagingDirPath, {
            force: true,
            recursive: true,
        });
    }
}

describe(stageDesktopApp.name, () => {
    it('stages the web build, a bundled main script, and package metadata', async () => {
        await withStagingDir(async (stagingDirPath) => {
            await stageDesktopApp({
                config: {
                    productName: 'My Game: Deluxe',
                    steam: {
                        images: {
                            [SteamImage.Cover]: 'test-files/web/sprites/player.png',
                        },
                    },
                    webDir: 'test-files/web',
                },
                projectDirPath: packageDirPath,
                stagingDirPath,
            });

            const appDirPath = join(stagingDirPath, StagedDirName.App);
            const resourcesDirPath = join(stagingDirPath, StagedDirName.Resources);
            const packageJson = JSON.parse(
                await readFile(join(appDirPath, 'package.json'), 'utf8'),
            );
            const mainScript = await readFile(join(appDirPath, electronMainFileName), 'utf8');
            const cliScript = await readFile(join(resourcesDirPath, appCliFileName), 'utf8');

            assert.deepEquals(
                {
                    stagedFiles: (await readdir(appDirPath)).toSorted(),
                    stagedResources: (await readdir(resourcesDirPath)).toSorted(),
                    stagedWebFiles: (await readdir(join(appDirPath, 'web'))).toSorted(),
                    stagedSteamFiles: await readdir(join(resourcesDirPath, 'steam')),
                    main: packageJson.main,
                    name: packageJson.name,
                    mainImportsOnlyElectron: importsOnly(mainScript, [
                        'electron',
                    ]),
                    cliImportsOnlyNode: importsOnly(cliScript, []),
                    startOptions: JSON.parse(
                        mainScript.match(/\nstartDesktopApp\((\{[\s\S]*?\})\);\n/)?.[1] || 'null',
                    ),
                },
                {
                    stagedFiles: [
                        electronMainFileName,
                        'package.json',
                        electronPreloadFileName,
                        'web',
                    ],
                    stagedResources: [
                        appCliFileName,
                        'koffi',
                        'steam',
                    ],
                    stagedWebFiles: [
                        'index.html',
                        'sprites',
                    ],
                    stagedSteamFiles: [
                        'cover.png',
                    ],
                    main: electronMainFileName,
                    name: 'my-game-deluxe',
                    mainImportsOnlyElectron: true,
                    cliImportsOnlyNode: true,
                    startOptions: {
                        steamImagePaths: {
                            [SteamImage.Cover]: join('steam', 'cover.png'),
                        },
                        webDirPath: 'web',
                    },
                },
            );
        });
    });
    it('stages a game without Steam images', async () => {
        await withStagingDir(async (stagingDirPath) => {
            await stageDesktopApp({
                config: {
                    productName: 'My Game',
                    webDir: 'test-files/web',
                },
                projectDirPath: packageDirPath,
                stagingDirPath,
            });

            assert.isLengthExactly(
                await readdir(join(stagingDirPath, StagedDirName.Resources, 'steam')),
                0,
            );
        });
    });
    it('rejects Steam images Steam cannot read', async () => {
        await withStagingDir(async (stagingDirPath) => {
            await assert.throws(
                stageDesktopApp({
                    config: {
                        productName: 'My Game',
                        steam: {
                            images: {
                                [SteamImage.Hero]: 'test-files/web/index.html',
                            },
                        },
                        webDir: 'test-files/web',
                    },
                    projectDirPath: packageDirPath,
                    stagingDirPath,
                }),
                {
                    matchMessage: 'must be a .png or .jpg file',
                },
            );
        });
    });
    it('rejects a web directory without an index.html', async () => {
        await withStagingDir(async (stagingDirPath) => {
            await assert.throws(
                stageDesktopApp({
                    config: {
                        productName: 'My Game',
                        webDir: 'test-files/web/sprites',
                    },
                    projectDirPath: packageDirPath,
                    stagingDirPath,
                }),
                {
                    matchMessage: 'Build the game before packaging it.',
                },
            );
        });
    });
});
