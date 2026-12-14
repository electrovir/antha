// cspell:words appname gameprocess loginusers rungameid valvesoftware webhelper
import {assertWrap, check, waitUntil} from '@augment-vir/assert';
import {
    extractErrorMessage,
    extractExtension,
    getObjectTypedEntries,
    getObjectTypedValues,
    log,
    mapEnumToObject,
    type MaybePromise,
    type SelectFrom,
    typedObjectFromEntries,
    wrapInTry,
} from '@augment-vir/common';
import {type AnyDuration} from 'date-vir';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir, readdir, readFile, stat, writeFile} from 'node:fs/promises';
import {basename, dirname, join} from 'node:path';
import {crc32} from 'node:zlib';
import {defineShape, parseJsonWithShape, recordShape} from 'object-shape-tester';
import {type BinaryVdfMap, parseBinaryVdf, toBinaryVdf} from './binary-vdf.js';
import {type SteamClient} from './steam-client.js';
import {steamGridFileSuffixes, SteamImage} from './steam-image.js';
import {type SteamLogoPosition, toSteamLogoPositionFile} from './steam-logo-position.js';

/**
 * Absolute paths of the artwork to give a game in Steam.
 *
 * @category Internal
 */
export type SteamImagePaths = Readonly<Partial<Record<SteamImage, string | undefined>>>;

/**
 * The app id formula Steam has long used for non-Steam games: a CRC32 of the shortcut's exe and
 * name. Steam uses whatever id a shortcut stores and names the game's artwork files after it.
 *
 * @category Internal
 */
export function generateShortcutAppId({
    appName,
    exe,
}: Readonly<{
    appName: string;
    /** The shortcut's `Exe` field exactly as stored, quotes included. */
    exe: string;
}>) {
    return (crc32(exe + appName) | 0x80_00_00_00) >>> 0;
}

/**
 * The id `steam://rungameid` takes to launch a non-Steam game, built from its shortcut's app id.
 *
 * @category Internal
 * @example
 *
 * ```ts
 * toShortcutGameId(3_255_622_915); // 13982793948066742272n
 * ```
 */
export function toShortcutGameId(appId: number) {
    return (BigInt(appId >>> 0) << 32n) | 0x02_00_00_00n;
}

/** Files in Steam's `logs` directory. */
enum SteamLog {
    GameProcess = 'gameprocess_log.txt',
    SteamUi = 'webhelper_js.txt',
}

async function readSteamLogSizes(steamDirPath: string) {
    return await mapEnumToObject(SteamLog, async (log) => {
        const logPath = join(steamDirPath, 'logs', log);

        return existsSync(logPath) ? (await stat(logPath)).size : 0;
    });
}

/** Resolves `false` when the line doesn't show up in time. */
async function waitForSteamLogLine({
    linePattern,
    log,
    logSizes,
    steamDirPath,
    timeout,
}: Readonly<{
    linePattern: RegExp;
    log: SteamLog;
    /** From before Steam started again, so only lines logged since then count. */
    logSizes: Readonly<Record<SteamLog, number>>;
    steamDirPath: string;
    timeout: Readonly<AnyDuration>;
}>) {
    const logPath = join(steamDirPath, 'logs', log);

    return await wrapInTry(
        async () => {
            await waitUntil.isTrue(
                async () => {
                    if (!existsSync(logPath)) {
                        return false;
                    }

                    const contents = await readFile(logPath);
                    /** A log that shrank was started over, so all of it is new. */
                    const newContents = contents.subarray(
                        contents.length < logSizes[log] ? 0 : logSizes[log],
                    );

                    return linePattern.test(newContents.toString('utf8'));
                },
                {
                    interval: {
                        milliseconds: 250,
                    },
                    timeout,
                },
            );
            return true;
        },
        {
            fallbackValue: false,
        },
    );
}

/**
 * Steam's Home "Recently played" shelf leaves out a non-Steam game until Steam has launched it,
 * whatever the shortcut's `LastPlayTime` says.
 *
 * The launch request goes out once, after Steam's UI logs that it finished loading for the
 * signed-in user. A request the UI handles before its app list has loaded fails to look up the
 * shortcut, is left "launching" forever, and swallows every later request.
 */
async function launchAfterSteamRestart({
    appId,
    homeDirPath,
    logSizes,
    steamClient,
    steamDirPath,
}: Readonly<{
    appId: number;
    homeDirPath: string;
    logSizes: Readonly<Record<SteamLog, number>>;
    steamClient: Readonly<SelectFrom<SteamClient, {launchGame: true}>>;
    steamDirPath: string;
}>) {
    const gameId = toShortcutGameId(appId);
    /* node:coverage disable: a Steam UI that never loads waits out the whole timeout. */
    if (
        !(await waitForSteamLogLine({
            linePattern: /SteamApp Init - After Login total time/,
            log: SteamLog.SteamUi,
            logSizes,
            steamDirPath,
            timeout: {
                minutes: 10,
            },
        }))
    ) {
        return false;
    }
    /* node:coverage enable */

    try {
        await steamClient.launchGame({
            gameId,
            homeDirPath,
            steamDirPath,
        });
    } catch (error) {
        log.warning(`Steam did not launch the new shortcut: ${extractErrorMessage(error)}`);
        return false;
    }

    return await waitForSteamLogLine({
        linePattern: new RegExp(`AppID ${gameId} adding PID`),
        log: SteamLog.GameProcess,
        logSizes,
        steamDirPath,
        timeout: {
            minutes: 1,
        },
    });
}

function quote(value: string) {
    return `"${value}"`;
}

function findField(map: Readonly<BinaryVdfMap>, fieldName: string) {
    /** Older Steam versions wrote these keys in lowercase. */
    return getObjectTypedEntries(map).find(
        ([key]) => `${key}`.toLowerCase() === fieldName.toLowerCase(),
    )?.[1];
}

function findShortcutAppId(shortcuts: Readonly<BinaryVdfMap>, exePath: string) {
    const shortcut = getObjectTypedValues(shortcuts)
        .filter((value) => check.isNotPrimitive(value))
        .find((value) => {
            const exe = findField(value, 'exe');
            return check.isString(exe) && exe.replace(/^"(.*)"$/, '$1') === exePath;
        });

    if (!shortcut) {
        return undefined;
    }

    const appId = findField(shortcut, 'appid');
    const appName = findField(shortcut, 'appname');

    return check.isNumber(appId)
        ? appId >>> 0
        : generateShortcutAppId({
              appName: check.isString(appName) ? appName : '',
              exe: assertWrap.isString(findField(shortcut, 'exe')),
          });
}

/** Added to a `userdata` directory's account id, it gives the account's SteamID64. */
const steamId64Offset = 76_561_197_960_265_728n;

/**
 * Profile names keyed by account id, for accounts Steam remembers signing in. `loginusers.vdf` is
 * text VDF whose per-account blocks hold only flat key/value pairs.
 */
async function readSteamPersonaNames(steamDirPath: string) {
    const loginUsersFilePath = join(steamDirPath, 'config', 'loginusers.vdf');
    const contents = existsSync(loginUsersFilePath)
        ? await readFile(loginUsersFilePath, 'utf8')
        : '';

    return typedObjectFromEntries(
        [...contents.matchAll(/"(\d+)"\s*\{([^{}]*)\}/g)].flatMap(
            ([
                ,
                steamId64 = '',
                fields = '',
            ]) => {
                const personaName = /"PersonaName"\s*"((?:[^"\\]|\\.)*)"/.exec(fields)?.[1];

                return personaName
                    ? [
                          [
                              String(BigInt(steamId64) - steamId64Offset),
                              personaName.replaceAll(/\\(.)/g, '$1'),
                          ] as const,
                      ]
                    : [];
            },
        ),
    );
}

async function readSteamUsers(steamDirPath: string) {
    const userDataDirPath = join(steamDirPath, 'userdata');
    const personaNames = await readSteamPersonaNames(steamDirPath);
    /** Steam keeps a `0` directory that is not a signed-in account. */
    const userIds = (await readdir(userDataDirPath)).filter(
        (name) => /^\d+$/.test(name) && name !== '0',
    );

    return await Promise.all(
        userIds.map(async (userId) => {
            const configDirPath = join(userDataDirPath, userId, 'config');
            const shortcutsFilePath = join(configDirPath, 'shortcuts.vdf');
            const shortcutsFile = existsSync(shortcutsFilePath)
                ? parseBinaryVdf(await readFile(shortcutsFilePath))
                : {};

            return {
                userId,
                personaName: personaNames[userId],
                shortcutsFilePath,
                gridDirPath: join(configDirPath, 'grid'),
                shortcutsFile,
                shortcuts: assertWrap.isObject(
                    shortcutsFile['shortcuts'] ?? {},
                    `Unexpected contents in '${shortcutsFilePath}'.`,
                ),
            };
        }),
    );
}

function getGridImagePath({
    appId,
    gridDirPath,
    image,
    sourcePath,
}: Readonly<{
    appId: number;
    gridDirPath: string;
    image: SteamImage;
    sourcePath: string;
}>) {
    return join(
        gridDirPath,
        [
            appId,
            steamGridFileSuffixes[image],
            extractExtension(sourcePath).extension,
        ].join(''),
    );
}

/**
 * Which artwork files Antha wrote for a game, by file name, with the SHA-256 of what it wrote. A
 * file whose contents still match was not replaced by the user, so newer artwork may replace it.
 */
const writtenImagesShape = defineShape(
    recordShape({
        keys: '',
        values: '',
    }),
);

function hashContents(contents: Readonly<Buffer>) {
    return createHash('sha256').update(contents).digest('hex');
}

async function readWrittenImages(recordFilePath: string) {
    if (!existsSync(recordFilePath)) {
        return {};
    }

    try {
        return parseJsonWithShape(await readFile(recordFilePath, 'utf8'), writtenImagesShape);
    } catch {
        /** A damaged record only means existing artwork is treated as the user's. */
        return {};
    }
}

async function readSteamGridFiles({
    appId,
    gridDirPath,
    imagePaths,
    logoPosition,
}: Readonly<{
    appId: number;
    gridDirPath: string;
    imagePaths: SteamImagePaths;
    logoPosition: Readonly<SteamLogoPosition> | undefined;
}>) {
    const imageFiles = await Promise.all(
        getObjectTypedEntries(imagePaths).map(
            async ([
                image,
                sourcePath,
            ]) => {
                return sourcePath
                    ? {
                          sourceContents: await readFile(sourcePath),
                          targetPath: getGridImagePath({
                              appId,
                              gridDirPath,
                              image,
                              sourcePath,
                          }),
                      }
                    : undefined;
            },
        ),
    );

    return {
        imageFiles: imageFiles.filter(check.isTruthy),
        logoPositionFile: logoPosition
            ? {
                  sourceContents: Buffer.from(toSteamLogoPositionFile(logoPosition)),
                  targetPath: join(gridDirPath, `${appId}.json`),
              }
            : undefined,
    };
}

async function writeSteamImages({
    appId,
    gridDirPath,
    imagePaths,
    logoPosition,
    overwriteExisting,
}: Readonly<{
    appId: number;
    gridDirPath: string;
    imagePaths: SteamImagePaths;
    logoPosition: Readonly<SteamLogoPosition> | undefined;
    /**
     * When `false`, only artwork that is missing or that Antha wrote earlier is replaced. Steam's
     * "Adjust Logo Position" editor writes the logo position file, so it counts as artwork.
     */
    overwriteExisting: boolean;
}>) {
    await mkdir(gridDirPath, {
        recursive: true,
    });

    const recordFilePath = join(gridDirPath, `${appId}_antha-images.json`);
    const writtenImages = await readWrittenImages(recordFilePath);
    const {imageFiles, logoPositionFile} = await readSteamGridFiles({
        appId,
        gridDirPath,
        imagePaths,
        logoPosition,
    });

    const writes = await Promise.all(
        [
            ...imageFiles,
            logoPositionFile,
        ]
            .filter(check.isTruthy)
            .map(async ({sourceContents, targetPath}) => {
                const fileName = basename(targetPath);
                const sourceHash = hashContents(sourceContents);
                const existingHash = existsSync(targetPath)
                    ? hashContents(await readFile(targetPath))
                    : undefined;
                const isReplaceable =
                    existingHash == undefined ||
                    overwriteExisting ||
                    existingHash === writtenImages[fileName];

                if (!isReplaceable || existingHash === sourceHash) {
                    return undefined;
                }

                await writeFile(targetPath, sourceContents);
                return {
                    fileName,
                    sourceHash,
                    targetPath,
                };
            }),
    );
    const successfulWrites = writes.filter(check.isTruthy);

    if (successfulWrites.length) {
        await writeFile(
            recordFilePath,
            JSON.stringify({
                ...writtenImages,
                ...typedObjectFromEntries(
                    successfulWrites.map((write) => {
                        return [
                            write.fileName,
                            write.sourceHash,
                        ];
                    }),
                ),
            }),
        );
    }

    return successfulWrites
        .map((write) => write.targetPath)
        .filter((targetPath) => targetPath !== logoPositionFile?.targetPath);
}

/**
 * Adds a game to every Steam account on this machine as a non-Steam game, with its artwork. A game
 * that is already added keeps its shortcut and gets its artwork replaced.
 *
 * Steam rewrites its list of non-Steam games from memory when it exits, so when a shortcut needs
 * adding while Steam runs, Steam is closed with `steamClient` first and started again afterwards.
 * Steam is then asked to launch the new game once, which is what puts it in Home's "Recently
 * played". The game stays open.
 *
 * @category Internal
 */
export async function addGameToSteam({
    appName,
    exePath,
    homeDirPath,
    imagePaths,
    logoPosition,
    steamClient,
}: Readonly<{
    appName: string;
    exePath: string;
    homeDirPath: string;
    imagePaths: SteamImagePaths;
    logoPosition?: Readonly<SteamLogoPosition> | undefined;
    steamClient: Readonly<SteamClient>;
}>) {
    const steamDirPath = await steamClient.findDirPath(homeDirPath);

    if (!steamDirPath) {
        throw new Error('No Steam installation found. Install Steam and sign in to it first.');
    }

    const users = await readSteamUsers(steamDirPath);

    if (!users.length) {
        throw new Error(`No Steam accounts found in '${steamDirPath}'. Sign in to Steam first.`);
    }

    const isShortcutMissing = users.some(
        (user) => findShortcutAppId(user.shortcuts, exePath) == undefined,
    );

    const steamProcessId = isShortcutMissing
        ? await steamClient.findRunningProcessId({
              homeDirPath,
              steamDirPath,
          })
        : undefined;
    const reopenSteam = steamProcessId
        ? await steamClient.close({
              homeDirPath,
              steamDirPath,
              steamProcessId,
          })
        : undefined;

    const {logSizes, shortcuts} = await writeShortcutsWhileSteamIsClosed({
        appName,
        exePath,
        imagePaths,
        logoPosition,
        reopenSteam,
        steamDirPath,
        users,
    });
    const newAppId = shortcuts.find((shortcut) => shortcut.isNewShortcut)?.appId;

    return {
        /**
         * Only launches when Steam was running and got restarted. A Steam that wasn't running loads
         * the shortcut when it next starts.
         */
        isLaunched:
            logSizes && newAppId != undefined
                ? await launchAfterSteamRestart({
                      appId: newAppId,
                      homeDirPath,
                      logSizes,
                      steamClient,
                      steamDirPath,
                  })
                : false,
        shortcuts,
    };
}

async function writeShortcutsWhileSteamIsClosed({
    reopenSteam,
    steamDirPath,
    users,
    ...params
}: Readonly<
    Omit<Parameters<typeof writeSteamShortcuts>[0], 'users'> & {
        reopenSteam: (() => MaybePromise<void>) | undefined;
        steamDirPath: string;
        users: Parameters<typeof writeSteamShortcuts>[0]['users'];
    }
>) {
    try {
        const logSizes = reopenSteam ? await readSteamLogSizes(steamDirPath) : undefined;

        return {
            logSizes,
            shortcuts: await writeSteamShortcuts({
                ...params,
                /** Steam rewrites the shortcut files from memory as it exits. */
                users: reopenSteam ? await readSteamUsers(steamDirPath) : users,
            }),
        };
    } finally {
        await reopenSteam?.();
    }
}

async function writeSteamShortcuts({
    appName,
    exePath,
    imagePaths,
    logoPosition,
    users,
}: Readonly<{
    appName: string;
    exePath: string;
    imagePaths: SteamImagePaths;
    logoPosition: Readonly<SteamLogoPosition> | undefined;
    users: ReadonlyArray<Awaited<ReturnType<typeof readSteamUsers>>[number]>;
}>) {
    return await Promise.all(
        users.map(async (user) => {
            const existingAppId = findShortcutAppId(user.shortcuts, exePath);
            const exe = quote(exePath);
            const appId =
                existingAppId ??
                generateShortcutAppId({
                    appName,
                    exe,
                });
            const writtenImagePaths = await writeSteamImages({
                appId,
                gridDirPath: user.gridDirPath,
                imagePaths,
                logoPosition,
                overwriteExisting: true,
            });

            if (existingAppId == undefined) {
                const nextIndex =
                    Math.max(
                        -1,
                        ...Object.keys(user.shortcuts).map(Number).filter(Number.isInteger),
                    ) + 1;

                await mkdir(dirname(user.shortcutsFilePath), {
                    recursive: true,
                });
                await writeFile(
                    user.shortcutsFilePath,
                    toBinaryVdf({
                        ...user.shortcutsFile,
                        shortcuts: {
                            ...user.shortcuts,
                            [nextIndex]: {
                                /** Stored signed, the way Steam writes it. */
                                appid: appId | 0,
                                AppName: appName,
                                Exe: exe,
                                StartDir: quote(dirname(exePath)),
                                icon: imagePaths[SteamImage.Icon]
                                    ? getGridImagePath({
                                          appId,
                                          gridDirPath: user.gridDirPath,
                                          image: SteamImage.Icon,
                                          sourcePath: imagePaths[SteamImage.Icon],
                                      })
                                    : '',
                                ShortcutPath: '',
                                LaunchOptions: '',
                                IsHidden: 0,
                                AllowDesktopConfig: 1,
                                AllowOverlay: 1,
                                OpenVR: 0,
                                Devkit: 0,
                                DevkitGameID: '',
                                DevkitOverrideAppID: 0,
                                /**
                                 * This alone does not put the game in Home's "Recently played". A
                                 * launch through Steam does.
                                 */
                                LastPlayTime: Math.floor(Date.now() / 1000),
                                FlatpakAppID: '',
                                tags: {},
                            },
                        },
                    }),
                );
            }

            return {
                appId,
                userId: user.userId,
                personaName: user.personaName,
                isNewShortcut: existingAppId == undefined,
                writtenImagePaths,
            };
        }),
    );
}

/**
 * Gives a game's existing Steam shortcuts its current artwork: fills in missing images and replaces
 * ones Antha wrote earlier. Unlike {@link addGameToSteam}, this is safe while Steam runs: it never
 * touches the shortcut list or artwork the user set.
 *
 * @category Internal
 * @returns The written image paths.
 */
export async function installSteamImages({
    exePath,
    homeDirPath,
    imagePaths,
    logoPosition,
    steamClient,
}: Readonly<{
    exePath: string;
    homeDirPath: string;
    imagePaths: SteamImagePaths;
    logoPosition?: Readonly<SteamLogoPosition> | undefined;
    steamClient: Readonly<SelectFrom<SteamClient, {findDirPath: true}>>;
}>) {
    const steamDirPath = await steamClient.findDirPath(homeDirPath);

    if (!steamDirPath) {
        return [];
    }

    const writtenPaths = await Promise.all(
        (await readSteamUsers(steamDirPath)).map(async (user) => {
            const appId = findShortcutAppId(user.shortcuts, exePath);

            return appId == undefined
                ? []
                : await writeSteamImages({
                      appId,
                      gridDirPath: user.gridDirPath,
                      imagePaths,
                      logoPosition,
                      overwriteExisting: false,
                  });
        }),
    );

    return writtenPaths.flat();
}
