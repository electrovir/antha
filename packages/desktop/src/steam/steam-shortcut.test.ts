// cspell:word appname
import {assert, assertWrap, check} from '@augment-vir/assert';
import {type MaybePromise} from '@augment-vir/common';
import {OperatingSystem} from '@augment-vir/node';
import {describe, it} from '@augment-vir/test';
import {mkdir, readdir, readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {withScratchDir} from '../test-util/with-scratch-dir.js';
import {parseBinaryVdf, toBinaryVdf, type BinaryVdfMap} from './binary-vdf.js';
import {steamClients, type SteamClient} from './steam-client.js';
import {SteamImage} from './steam-image.js';
import {SteamLogoPin} from './steam-logo-position.js';
import {addGameToSteam, generateShortcutAppId, installSteamImages} from './steam-shortcut.js';

const packageDirPath = resolve(import.meta.dirname, '..', '..');
const imagePath = join(packageDirPath, 'test-files', 'web', 'sprites', 'player.png');
const exePath = '/home/deck/Games/My Game/my-game';
const steamUserDirRelativePath = join('.local', 'share', 'Steam', 'userdata', '12345');
const steamUserConfigRelativePath = join(steamUserDirRelativePath, 'config');

/** Stands in for the real Steam client, recording each restart. */
function createFakeSteam(
    runningProcessId?: number | undefined,
    onClose?: (() => Promise<void>) | undefined,
) {
    const restarts: {
        closedProcessId: number;
        wasReopened: boolean;
    }[] = [];

    return {
        restarts,
        steamClient: {
            findDirPath: steamClients[OperatingSystem.Linux].findDirPath,
            findRunningProcessId() {
                return Promise.resolve(runningProcessId);
            },
            async close({steamProcessId}: Readonly<{steamProcessId: number}>) {
                const restart = {
                    closedProcessId: steamProcessId,
                    wasReopened: false,
                };
                restarts.push(restart);
                await onClose?.();

                return () => {
                    restart.wasReopened = true;
                    return Promise.resolve();
                };
            },
        } satisfies SteamClient,
    };
}

const gameInput = {
    appName: 'My Game',
    steamClient: createFakeSteam().steamClient,
    exePath,
    imagePaths: {
        [SteamImage.Cover]: imagePath,
        [SteamImage.Icon]: imagePath,
    },
};

const appId = generateShortcutAppId({
    appName: gameInput.appName,
    exe: `"${exePath}"`,
});

async function withHomeDir(
    callback: (homeDirPath: string) => MaybePromise<void>,
    {
        shortcutsFile,
        hasSteam = true,
    }: Readonly<{
        shortcutsFile?: BinaryVdfMap | undefined;
        hasSteam?: boolean | undefined;
    }> = {},
) {
    await withScratchDir('steam-home-', async (homeDirPath) => {
        if (hasSteam) {
            await mkdir(join(homeDirPath, steamUserConfigRelativePath), {
                recursive: true,
            });
            await mkdir(join(homeDirPath, '.local', 'share', 'Steam', 'userdata', '0'));
        }
        if (shortcutsFile) {
            await writeFile(
                join(homeDirPath, steamUserConfigRelativePath, 'shortcuts.vdf'),
                toBinaryVdf(shortcutsFile),
            );
        }
        await callback(homeDirPath);
    });
}

async function readShortcutsFile(homeDirPath: string) {
    return parseBinaryVdf(
        await readFile(join(homeDirPath, steamUserConfigRelativePath, 'shortcuts.vdf')),
    );
}

const centeredLogoPosition = {
    pin: SteamLogoPin.CenterCenter,
    widthPercent: 50,
    heightPercent: 40,
};

async function readGridFileNames(homeDirPath: string) {
    return (await readdir(join(homeDirPath, steamUserConfigRelativePath, 'grid'))).toSorted();
}

describe(addGameToSteam.name, () => {
    it('adds a shortcut and its artwork', async () => {
        await withHomeDir(async (homeDirPath) => {
            const startSeconds = Math.floor(Date.now() / 1000);
            const results = await addGameToSteam({
                ...gameInput,
                homeDirPath,
            });
            const shortcut = assertWrap.isObject(
                assertWrap.isObject((await readShortcutsFile(homeDirPath)).shortcuts)[0],
            );
            const comparableShortcut: Record<string, unknown> = {
                ...shortcut,
                LastPlayTime:
                    check.isNumber(shortcut.LastPlayTime) &&
                    shortcut.LastPlayTime >= startSeconds &&
                    shortcut.LastPlayTime <= Date.now() / 1000,
            };

            assert.deepEquals(
                {
                    results: results.map(({writtenImagePaths, ...result}) => {
                        return {
                            ...result,
                            imageCount: writtenImagePaths.length,
                        };
                    }),
                    gridFileNames: await readGridFileNames(homeDirPath),
                    shortcut: comparableShortcut,
                },
                {
                    results: [
                        {
                            appId,
                            isNewShortcut: true,
                            imageCount: 2,
                        },
                    ],
                    gridFileNames: [
                        `${appId}_antha-images.json`,
                        `${appId}_icon.png`,
                        `${appId}p.png`,
                    ],
                    shortcut: {
                        appid: appId | 0,
                        AppName: 'My Game',
                        Exe: `"${exePath}"`,
                        StartDir: '"/home/deck/Games/My Game"',
                        icon: join(
                            homeDirPath,
                            steamUserConfigRelativePath,
                            'grid',
                            `${appId}_icon.png`,
                        ),
                        ShortcutPath: '',
                        LaunchOptions: '',
                        IsHidden: 0,
                        AllowDesktopConfig: 1,
                        AllowOverlay: 1,
                        OpenVR: 0,
                        Devkit: 0,
                        DevkitGameID: '',
                        DevkitOverrideAppID: 0,
                        /** Marked as just played. */
                        LastPlayTime: true,
                        FlatpakAppID: '',
                        tags: {},
                    },
                },
            );
        });
    });
    it('writes the logo position in the file Steam reads it from', async () => {
        await withHomeDir(async (homeDirPath) => {
            const results = await addGameToSteam({
                ...gameInput,
                homeDirPath,
                logoPosition: centeredLogoPosition,
            });

            assert.deepEquals(
                {
                    imageCount: results.map(({writtenImagePaths}) => writtenImagePaths.length),
                    logoPositionFile: JSON.parse(
                        await readFile(
                            join(homeDirPath, steamUserConfigRelativePath, 'grid', `${appId}.json`),
                            'utf8',
                        ),
                    ),
                },
                {
                    imageCount: [
                        2,
                    ],
                    logoPositionFile: {
                        nVersion: 1,
                        logoPosition: {
                            pinnedPosition: 'CenterCenter',
                            nWidthPct: 50,
                            nHeightPct: 40,
                        },
                    },
                },
            );
        });
    });
    it('keeps an existing shortcut and appends new ones after it', async () => {
        await withHomeDir(
            async (homeDirPath) => {
                await addGameToSteam({
                    ...gameInput,
                    imagePaths: {},
                    homeDirPath,
                });
                const results = await addGameToSteam({
                    ...gameInput,
                    homeDirPath,
                });

                assert.deepEquals(
                    {
                        isNewShortcut: results[0]?.isNewShortcut,
                        shortcutKeys: Object.keys(
                            assertWrap.isObject((await readShortcutsFile(homeDirPath)).shortcuts),
                        ),
                    },
                    {
                        isNewShortcut: false,
                        shortcutKeys: [
                            '2',
                            '3',
                        ],
                    },
                );
            },
            {
                shortcutsFile: {
                    shortcuts: {
                        2: {
                            AppName: 'Other Game',
                            Exe: '"/usr/bin/other"',
                        },
                    },
                },
            },
        );
    });
    it('reads old shortcuts with lowercase keys and no app id', async () => {
        await withHomeDir(
            async (homeDirPath) => {
                const results = await addGameToSteam({
                    ...gameInput,
                    homeDirPath,
                });

                assert.deepEquals(
                    results.map((result) => result.appId),
                    [
                        generateShortcutAppId({
                            appName: 'Old Name',
                            exe: exePath,
                        }),
                    ],
                );
            },
            {
                shortcutsFile: {
                    shortcuts: {
                        0: {
                            appname: 'Old Name',
                            exe: exePath,
                        },
                    },
                },
            },
        );
    });
    it('reads old shortcuts without a name', async () => {
        await withHomeDir(
            async (homeDirPath) => {
                const results = await addGameToSteam({
                    ...gameInput,
                    homeDirPath,
                });

                assert.deepEquals(
                    results.map((result) => result.appId),
                    [
                        generateShortcutAppId({
                            appName: '',
                            exe: exePath,
                        }),
                    ],
                );
            },
            {
                shortcutsFile: {
                    shortcuts: {
                        0: {
                            exe: exePath,
                        },
                    },
                },
            },
        );
    });
    it('restarts a running Steam around adding a shortcut', async () => {
        await withHomeDir(async (homeDirPath) => {
            const fakeSteam = createFakeSteam(process.pid);
            await addGameToSteam({
                ...gameInput,
                steamClient: fakeSteam.steamClient,
                homeDirPath,
            });
            const shortcuts = assertWrap.isObject(
                (await readShortcutsFile(homeDirPath))['shortcuts'],
            );

            assert.deepEquals(
                {
                    restarts: fakeSteam.restarts,
                    shortcutCount: Object.keys(shortcuts).length,
                },
                {
                    restarts: [
                        {
                            closedProcessId: process.pid,
                            wasReopened: true,
                        },
                    ],
                    shortcutCount: 1,
                },
            );
        });
    });
    it('keeps shortcuts Steam saves as it closes', async () => {
        await withHomeDir(async (homeDirPath) => {
            await addGameToSteam({
                ...gameInput,
                steamClient: createFakeSteam(process.pid, async () => {
                    await writeFile(
                        join(homeDirPath, steamUserConfigRelativePath, 'shortcuts.vdf'),
                        toBinaryVdf({
                            shortcuts: {
                                0: {
                                    AppName: 'Other Game',
                                    Exe: '"/usr/bin/other"',
                                },
                            },
                        }),
                    );
                }).steamClient,
                homeDirPath,
            });

            assert.deepEquals(
                Object.values(
                    assertWrap.isObject((await readShortcutsFile(homeDirPath)).shortcuts),
                ).map((shortcut) => assertWrap.isObject(shortcut).AppName),
                [
                    'Other Game',
                    gameInput.appName,
                ],
            );
        });
    });
    it('rejects a machine without Steam', async () => {
        await withHomeDir(
            async (homeDirPath) => {
                await assert.throws(
                    addGameToSteam({
                        ...gameInput,
                        homeDirPath,
                    }),
                    {
                        matchMessage: 'No Steam installation found.',
                    },
                );
            },
            {
                hasSteam: false,
            },
        );
    });
    it('rejects Steam without a signed-in account', async () => {
        await withHomeDir(
            async (homeDirPath) => {
                await mkdir(join(homeDirPath, '.steam', 'steam', 'userdata'), {
                    recursive: true,
                });
                await assert.throws(
                    addGameToSteam({
                        ...gameInput,
                        homeDirPath,
                    }),
                    {
                        matchMessage: 'No Steam accounts found',
                    },
                );
            },
            {
                hasSteam: false,
            },
        );
    });
});

describe(installSteamImages.name, () => {
    it('fills in missing artwork without replacing existing artwork', async () => {
        await withHomeDir(async (homeDirPath) => {
            await addGameToSteam({
                ...gameInput,
                imagePaths: {
                    [SteamImage.Cover]: imagePath,
                },
                homeDirPath,
            });
            const customCoverPath = join(
                homeDirPath,
                steamUserConfigRelativePath,
                'grid',
                `${appId}p.png`,
            );
            await writeFile(customCoverPath, 'custom');

            const writtenPaths = await installSteamImages({
                exePath,
                homeDirPath,
                imagePaths: {
                    ...gameInput.imagePaths,
                    [SteamImage.Hero]: undefined,
                },
                steamClient: gameInput.steamClient,
            });

            assert.deepEquals(
                {
                    writtenPaths,
                    customCover: await readFile(customCoverPath, 'utf8'),
                },
                {
                    writtenPaths: [
                        join(homeDirPath, steamUserConfigRelativePath, 'grid', `${appId}_icon.png`),
                    ],
                    customCover: 'custom',
                },
            );
        });
    });
    it('replaces artwork it wrote earlier but not artwork the user set', async () => {
        await withHomeDir(async (homeDirPath) => {
            await addGameToSteam({
                ...gameInput,
                homeDirPath,
            });
            const gridDirPath = join(homeDirPath, steamUserConfigRelativePath, 'grid');
            await writeFile(join(gridDirPath, `${appId}_icon.png`), 'custom icon');
            const newImagePath = join(homeDirPath, 'new-image.png');
            await writeFile(newImagePath, 'new image');

            const writtenPaths = await installSteamImages({
                exePath,
                homeDirPath,
                steamClient: gameInput.steamClient,
                imagePaths: {
                    [SteamImage.Cover]: newImagePath,
                    [SteamImage.Icon]: newImagePath,
                },
            });

            assert.deepEquals(
                {
                    writtenPaths,
                    cover: await readFile(join(gridDirPath, `${appId}p.png`), 'utf8'),
                    icon: await readFile(join(gridDirPath, `${appId}_icon.png`), 'utf8'),
                },
                {
                    writtenPaths: [
                        join(gridDirPath, `${appId}p.png`),
                    ],
                    cover: 'new image',
                    icon: 'custom icon',
                },
            );
        });
    });
    it('keeps a logo position the user picked', async () => {
        await withHomeDir(async (homeDirPath) => {
            await addGameToSteam({
                ...gameInput,
                homeDirPath,
                logoPosition: centeredLogoPosition,
            });
            const logoPositionFilePath = join(
                homeDirPath,
                steamUserConfigRelativePath,
                'grid',
                `${appId}.json`,
            );
            await writeFile(logoPositionFilePath, 'user position');

            await installSteamImages({
                exePath,
                homeDirPath,
                steamClient: gameInput.steamClient,
                imagePaths: gameInput.imagePaths,
                logoPosition: {
                    ...centeredLogoPosition,
                    pin: SteamLogoPin.UpperLeft,
                },
            });

            assert.strictEquals(await readFile(logoPositionFilePath, 'utf8'), 'user position');
        });
    });
    it('replaces a logo position it wrote earlier', async () => {
        await withHomeDir(async (homeDirPath) => {
            await addGameToSteam({
                ...gameInput,
                homeDirPath,
                logoPosition: centeredLogoPosition,
            });

            await installSteamImages({
                exePath,
                homeDirPath,
                steamClient: gameInput.steamClient,
                imagePaths: gameInput.imagePaths,
                logoPosition: {
                    ...centeredLogoPosition,
                    pin: SteamLogoPin.UpperLeft,
                },
            });

            assert.strictEquals(
                JSON.parse(
                    await readFile(
                        join(homeDirPath, steamUserConfigRelativePath, 'grid', `${appId}.json`),
                        'utf8',
                    ),
                ).logoPosition.pinnedPosition,
                SteamLogoPin.UpperLeft,
            );
        });
    });
    it("treats all artwork as the user's when its record is damaged", async () => {
        await withHomeDir(async (homeDirPath) => {
            await addGameToSteam({
                ...gameInput,
                homeDirPath,
            });
            const gridDirPath = join(homeDirPath, steamUserConfigRelativePath, 'grid');
            await writeFile(join(gridDirPath, `${appId}_antha-images.json`), 'not json');
            const newImagePath = join(homeDirPath, 'new-image.png');
            await writeFile(newImagePath, 'new image');

            assert.isLengthExactly(
                await installSteamImages({
                    exePath,
                    homeDirPath,
                    steamClient: gameInput.steamClient,
                    imagePaths: {
                        [SteamImage.Cover]: newImagePath,
                    },
                }),
                0,
            );
        });
    });
    it('skips games that are not in Steam', async () => {
        await withHomeDir(async (homeDirPath) => {
            assert.isLengthExactly(
                await installSteamImages({
                    exePath,
                    homeDirPath,
                    steamClient: gameInput.steamClient,
                    imagePaths: gameInput.imagePaths,
                }),
                0,
            );
        });
    });
    it('skips machines without Steam', async () => {
        await withHomeDir(
            async (homeDirPath) => {
                assert.isLengthExactly(
                    await installSteamImages({
                        exePath,
                        homeDirPath,
                        steamClient: gameInput.steamClient,
                        imagePaths: gameInput.imagePaths,
                    }),
                    0,
                );
            },
            {
                hasSteam: false,
            },
        );
    });
});
