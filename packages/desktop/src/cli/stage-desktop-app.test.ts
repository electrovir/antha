import {assert} from '@augment-vir/assert';
import {OperatingSystem} from '@augment-vir/node';
import {describe, it} from '@augment-vir/test';
import {readdir, readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {appCliFileName} from '../app-cli/app-cli-file-name.js';
import {electronPreloadFileName} from '../electron/electron-preload-file-name.js';
import {SteamImage} from '../steam/steam-image.js';
import {SteamLogoPin} from '../steam/steam-logo-position.js';
import {withScratchDir} from '../test-util/with-scratch-dir.js';
import {electronMainFileName} from './electron-main-file-name.js';
import {StagedDirName, stageDesktopApp} from './stage-desktop-app.js';

const packageDirPath = resolve(import.meta.dirname, '..', '..');
function importsOnly(script: string, allowedSources: ReadonlyArray<string>) {
    const sources = [
        ...script.matchAll(/from "([^"]+)"/g),
    ];

    return (
        !!sources.length &&
        sources.every(
            ([
                ,
                source,
            ]) => !!source && (allowedSources.includes(source) || source.startsWith('node:')),
        )
    );
}

/** The options the bundled main script passes to `startDesktopApp`. */
function parseStartOptions(mainScript: string) {
    return JSON.parse(mainScript.match(/\nstartDesktopApp\((\{[\s\S]*?\})\);\n/)?.[1] || 'null');
}

describe(stageDesktopApp.name, () => {
    it('stages the web build, a bundled main script, and package metadata', async () => {
        await withScratchDir('desktop-stage-', async (stagingDirPath) => {
            await stageDesktopApp({
                config: {
                    productName: 'My Game: Deluxe',
                    steam: {
                        images: {
                            [SteamImage.Cover]: 'test-files/web/sprites/player.png',
                        },
                        logoPosition: {
                            pin: SteamLogoPin.CenterCenter,
                            widthPercent: 37,
                            heightPercent: 41,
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
            const preloadScript = await readFile(join(appDirPath, electronPreloadFileName), 'utf8');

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
                    preloadImportsOnlyElectron: importsOnly(preloadScript, [
                        'electron',
                    ]),
                    cliImportsOnlyNode: importsOnly(cliScript, []),
                    cliHasLogoPosition: /"widthPercent": 37,\s*"heightPercent": 41/.test(cliScript),
                    startOptions: parseStartOptions(mainScript),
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
                    preloadImportsOnlyElectron: true,
                    cliImportsOnlyNode: true,
                    cliHasLogoPosition: true,
                    startOptions: {
                        steamImagePaths: {
                            [SteamImage.Cover]: join('steam', 'cover.png'),
                        },
                        steamLogoPosition: {
                            pin: SteamLogoPin.CenterCenter,
                            widthPercent: 37,
                            heightPercent: 41,
                        },
                        webDirPath: 'web',
                    },
                },
            );
        });
    });
    it('bundles the main process module into the main script', async () => {
        await withScratchDir('desktop-stage-', async (stagingDirPath) => {
            await stageDesktopApp({
                config: {
                    mainProcessModulePath: 'test-files/main-process-module.ts',
                    productName: 'My Game',
                    webDir: 'test-files/web',
                },
                projectDirPath: packageDirPath,
                stagingDirPath,
            });

            const mainScript = await readFile(
                join(stagingDirPath, StagedDirName.App, electronMainFileName),
                'utf8',
            );

            assert.deepEquals(
                {
                    importsOnlyElectron: importsOnly(mainScript, [
                        'electron',
                    ]),
                    hasModule: mainScript.includes('test main process module: '),
                },
                {
                    importsOnlyElectron: true,
                    hasModule: true,
                },
            );
        });
    });
    it('stages a game without Steam images', async () => {
        await withScratchDir('desktop-stage-', async (stagingDirPath) => {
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
    it('passes Steam settings to the app', async () => {
        await withScratchDir('desktop-stage-', async (stagingDirPath) => {
            await stageDesktopApp({
                config: {
                    productName: 'My Game',
                    steamworks: {
                        appId: 480,
                        sdkDirPath: '../sdk',
                        enableOverlay: true,
                    },
                    webDir: 'test-files/web',
                },
                projectDirPath: packageDirPath,
                stagingDirPath,
            });

            assert.deepEquals(
                parseStartOptions(
                    await readFile(
                        join(stagingDirPath, StagedDirName.App, electronMainFileName),
                        'utf8',
                    ),
                ).steamworks,
                {
                    appId: 480,
                    enableOverlay: true,
                    libraryDirPath: 'steamworks',
                },
            );
        });
    });
    it('passes the LAN setting to the app', async () => {
        await withScratchDir('desktop-stage-', async (stagingDirPath) => {
            await stageDesktopApp({
                config: {
                    productName: 'My Game',
                    enableLan: true,
                    webDir: 'test-files/web',
                },
                projectDirPath: packageDirPath,
                stagingDirPath,
            });

            assert.isTrue(
                parseStartOptions(
                    await readFile(
                        join(stagingDirPath, StagedDirName.App, electronMainFileName),
                        'utf8',
                    ),
                ).enableLan,
            );
        });
    });
    it('stages the Linux window icon', async () => {
        await withScratchDir('desktop-stage-', async (stagingDirPath) => {
            await stageDesktopApp({
                config: {
                    productName: 'My Game',
                    webDir: 'test-files/web',
                    appIcons: {
                        [OperatingSystem.Linux]: 'test-files/web/sprites/player.png',
                        [OperatingSystem.Mac]: '',
                        [OperatingSystem.Windows]: '',
                    },
                },
                projectDirPath: packageDirPath,
                stagingDirPath,
            });

            const mainScript = await readFile(
                join(stagingDirPath, StagedDirName.App, electronMainFileName),
                'utf8',
            );

            assert.deepEquals(
                {
                    stagedResources: (
                        await readdir(join(stagingDirPath, StagedDirName.Resources))
                    ).toSorted(),
                    windowIconPath: parseStartOptions(mainScript).windowIconPath,
                },
                {
                    stagedResources: [
                        appCliFileName,
                        'steam',
                        'window-icon.png',
                    ],
                    windowIconPath: 'window-icon.png',
                },
            );
        });
    });
    it('rejects Steam images Steam cannot read', async () => {
        await withScratchDir('desktop-stage-', async (stagingDirPath) => {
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
    it('versions a project without a package.json version as 0.0.0', async () => {
        await withScratchDir('desktop-project-', async (projectDirPath) => {
            await writeFile(join(projectDirPath, 'package.json'), JSON.stringify({}));

            await withScratchDir('desktop-stage-', async (stagingDirPath) => {
                await stageDesktopApp({
                    config: {
                        productName: 'My Game',
                        webDir: join(packageDirPath, 'test-files', 'web'),
                    },
                    projectDirPath,
                    stagingDirPath,
                });

                assert.strictEquals(
                    JSON.parse(
                        await readFile(
                            join(stagingDirPath, StagedDirName.App, 'package.json'),
                            'utf8',
                        ),
                    ).version,
                    '0.0.0',
                );
            });
        });
    });
    it('rejects a Steam logo position Steam ignores', async () => {
        await withScratchDir('desktop-stage-', async (stagingDirPath) => {
            await assert.throws(
                stageDesktopApp({
                    config: {
                        productName: 'My Game',
                        steam: {
                            images: {},
                            logoPosition: {
                                pin: SteamLogoPin.CenterCenter,
                                widthPercent: 50,
                                heightPercent: 0,
                            },
                        },
                        webDir: 'test-files/web',
                    },
                    projectDirPath: packageDirPath,
                    stagingDirPath,
                }),
                {
                    matchMessage: 'got 0',
                },
            );
        });
    });
    it('rejects a web directory without an index.html', async () => {
        await withScratchDir('desktop-stage-', async (stagingDirPath) => {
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
