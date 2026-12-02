// cspell:words appname gameprocess rungameid webhelper
import {assert, assertWrap, check} from '@augment-vir/assert';
import {wait, type MaybePromise, type PartialWithUndefined} from '@augment-vir/common';
import {OperatingSystem} from '@augment-vir/node';
import {describe, it} from '@augment-vir/test';
import {mkdir, readdir, readFile, writeFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {withScratchDir} from '../test-util/with-scratch-dir.js';
import {parseBinaryVdf, toBinaryVdf, type BinaryVdfMap} from './binary-vdf.js';
import {steamClients, type SteamClient} from './steam-client.js';
import {SteamImage} from './steam-image.js';
import {SteamLogoPin} from './steam-logo-position.js';
import {
    addGameToSteam,
    generateShortcutAppId,
    installSteamImages,
    toShortcutGameId,
} from './steam-shortcut.js';

const packageDirPath = resolve(import.meta.dirname, '..', '..');
const imagePath = join(packageDirPath, 'test-files', 'web', 'sprites', 'player.png');
const exePath = '/home/deck/Games/My Game/my-game';
const steamUserDirRelativePath = join('.local', 'share', 'Steam', 'userdata', '12345');
const steamUserConfigRelativePath = join(steamUserDirRelativePath, 'config');

const uiLoadedLogLine =
    '[2026-11-29 12:30:04] SteamUI: VERBOSE: SteamApp Init - After Login total time: 992.6 ms\n';

/**
 * Stands in for the real Steam client, recording each restart and launch. Like the real Steam, it
 * logs its UI loading when it starts again and logs each game it launches.
 */
function createFakeSteam({
    isLogDelayed,
    isUiLogStartedOver,
    onClose,
    runningProcessId,
}: PartialWithUndefined<{
    /** Steam logs its UI loading and launching a game a little after it is asked to. */
    isLogDelayed: boolean;
    /** Steam replaces its UI log instead of adding to it when it starts again. */
    isUiLogStartedOver: boolean;
    onClose: () => Promise<void>;
    runningProcessId: number;
}> = {}) {
    const events: string[] = [];
    const restarts: {
        closedProcessId: number;
        wasReopened: boolean;
    }[] = [];

    /** A delayed log write is left running, the way Steam keeps going after it is asked. */
    async function writeLog({
        contents,
        event,
        logPath,
    }: Readonly<{
        contents: string;
        event: string;
        logPath: string;
    }>) {
        if (isLogDelayed) {
            await wait({
                milliseconds: 500,
            });
        }
        events.push(event);
        await mkdir(dirname(logPath), {
            recursive: true,
        });
        await writeFile(logPath, contents, {
            flag: isUiLogStartedOver && event === 'UI loaded' ? 'w' : 'a',
        });
    }

    return {
        events,
        restarts,
        steamClient: {
            findDirPath: steamClients[OperatingSystem.Linux].findDirPath,
            findRunningProcessId() {
                return Promise.resolve(runningProcessId);
            },
            async close({steamDirPath, steamProcessId}) {
                const restart = {
                    closedProcessId: steamProcessId,
                    wasReopened: false,
                };
                restarts.push(restart);
                await onClose?.();

                return async () => {
                    restart.wasReopened = true;
                    const uiLoad = writeLog({
                        contents: uiLoadedLogLine,
                        event: 'UI loaded',
                        logPath: join(steamDirPath, 'logs', 'webhelper_js.txt'),
                    });
                    await (isLogDelayed ? undefined : uiLoad);
                };
            },
            async launchGame({gameId, steamDirPath}) {
                events.push(`launch ${gameId}`);
                const launch = writeLog({
                    contents: `[2026-11-29 07:17:00] AppID ${gameId} adding PID 1234 as a tracked process\n`,
                    event: 'launched',
                    logPath: join(steamDirPath, 'logs', 'gameprocess_log.txt'),
                });
                await (isLogDelayed ? undefined : launch);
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
            const {isLaunched, shortcuts} = await addGameToSteam({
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
                    isLaunched,
                    results: shortcuts.map(({writtenImagePaths, ...result}) => {
                        return {
                            ...result,
                            imageCount: writtenImagePaths.length,
                        };
                    }),
                    gridFileNames: await readGridFileNames(homeDirPath),
                    shortcut: comparableShortcut,
                },
                {
                    /** Steam wasn't running, so it has nothing to launch the game. */
                    isLaunched: false,
                    results: [
                        {
                            appId,
                            userId: '12345',
                            personaName: undefined,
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
                    imageCount: results.shortcuts.map(
                        ({writtenImagePaths}) => writtenImagePaths.length,
                    ),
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
                        isNewShortcut: results.shortcuts[0]?.isNewShortcut,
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
                    results.shortcuts.map((result) => result.appId),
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
                    results.shortcuts.map((result) => result.appId),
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
            const fakeSteam = createFakeSteam({
                runningProcessId: process.pid,
            });
            const {isLaunched} = await addGameToSteam({
                ...gameInput,
                steamClient: fakeSteam.steamClient,
                homeDirPath,
            });
            const shortcuts = assertWrap.isObject(
                (await readShortcutsFile(homeDirPath))['shortcuts'],
            );

            assert.deepEquals(
                {
                    events: fakeSteam.events,
                    isLaunched,
                    restarts: fakeSteam.restarts,
                    shortcutCount: Object.keys(shortcuts).length,
                },
                {
                    events: [
                        'UI loaded',
                        `launch ${toShortcutGameId(appId)}`,
                        'launched',
                    ],
                    isLaunched: true,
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
    it('still returns the shortcuts when launching the game fails', async () => {
        await withHomeDir(async (homeDirPath) => {
            const fakeSteam = createFakeSteam({
                runningProcessId: process.pid,
            });
            const {isLaunched, shortcuts} = await addGameToSteam({
                ...gameInput,
                steamClient: {
                    ...fakeSteam.steamClient,
                    launchGame() {
                        return Promise.reject(new Error('launch failed'));
                    },
                },
                homeDirPath,
            });

            assert.deepEquals(
                {
                    isLaunched,
                    shortcutCount: shortcuts.length,
                },
                {
                    isLaunched: false,
                    shortcutCount: 1,
                },
            );
        });
    });
    it("launches only once Steam's UI has loaded again", async () => {
        await withHomeDir(async (homeDirPath) => {
            const steamDirPath = join(homeDirPath, '.local', 'share', 'Steam');
            await mkdir(join(steamDirPath, 'logs'));
            /** Logged before the restart, so it must not count. */
            await writeFile(
                join(steamDirPath, 'logs', 'webhelper_js.txt'),
                uiLoadedLogLine.repeat(3),
            );
            const fakeSteam = createFakeSteam({
                isLogDelayed: true,
                runningProcessId: process.pid,
            });
            const {isLaunched} = await addGameToSteam({
                ...gameInput,
                steamClient: fakeSteam.steamClient,
                homeDirPath,
            });

            assert.deepEquals(
                {
                    events: fakeSteam.events,
                    isLaunched,
                },
                {
                    events: [
                        'UI loaded',
                        `launch ${toShortcutGameId(appId)}`,
                        'launched',
                    ],
                    isLaunched: true,
                },
            );
        });
    });
    it('reads all of a log that Steam started over', async () => {
        await withHomeDir(async (homeDirPath) => {
            const steamDirPath = join(homeDirPath, '.local', 'share', 'Steam');
            await mkdir(join(steamDirPath, 'logs'));
            await writeFile(
                join(steamDirPath, 'logs', 'webhelper_js.txt'),
                uiLoadedLogLine.repeat(3),
            );
            const {isLaunched} = await addGameToSteam({
                ...gameInput,
                steamClient: createFakeSteam({
                    isUiLogStartedOver: true,
                    runningProcessId: process.pid,
                }).steamClient,
                homeDirPath,
            });

            assert.isTrue(isLaunched);
        });
    });
    it('keeps shortcuts Steam saves as it closes', async () => {
        await withHomeDir(async (homeDirPath) => {
            await addGameToSteam({
                ...gameInput,
                steamClient: createFakeSteam({
                    runningProcessId: process.pid,
                    async onClose() {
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
                    },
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

describe(toShortcutGameId.name, () => {
    it('matches the id Steam launched a real shortcut by', () => {
        assert.strictEquals(toShortcutGameId(3_255_622_915), 13_982_793_948_066_742_272n);
    });
    it('reads a signed app id the way Steam stores it', () => {
        assert.strictEquals(toShortcutGameId(3_255_622_915 | 0), 13_982_793_948_066_742_272n);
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
