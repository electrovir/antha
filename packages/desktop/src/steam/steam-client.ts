// cspell:words hkcu ifrunning lsappinfo osascript rungameid valvesoftware
import {check, waitUntil} from '@augment-vir/assert';
import {
    type MaybePromise,
    omitObjectKeys,
    typedObjectFromEntries,
    wrapInTry,
} from '@augment-vir/common';
import {OperatingSystem} from '@augment-vir/node';
import {execFile, spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {promisify} from 'node:util';
import {launcherPathEnvKey} from '../cli/launcher-path-env-key.js';
import {electronNodeModeEnvKey} from '../electron/electron-node-mode-env-key.js';

const execFileAsync = promisify(execFile);

/** The systemd user service SteamOS runs Steam under in Gaming Mode. */
const gamingModeSteamService = 'steam-launcher.service';
/** The Steam client's app id on macOS. */
const macSteamBundleId = 'com.valvesoftware.steam';
/** Where Windows Steam records its install directory and its running process. */
const windowsSteamRegistryKey = String.raw`HKCU\Software\Valve\Steam`;

/** The Steam client's Flatpak app id. */
const flatpakSteamAppId = 'com.valvesoftware.Steam';
/** Where Flatpak Steam lives relative to the home directory: the home directory of its sandbox. */
const flatpakSteamDirRelativePath = [
    '.var',
    'app',
    flatpakSteamAppId,
    '.local',
    'share',
    'Steam',
];

/** Where Steam lives relative to the home directory on SteamOS, desktop Linux, and Flatpak. */
const linuxSteamDirRelativePaths = [
    [
        '.steam',
        'steam',
    ],
    [
        '.local',
        'share',
        'Steam',
    ],
    flatpakSteamDirRelativePath,
];

function isFlatpakSteamDir({homeDirPath, steamDirPath}: Readonly<SteamDirParams>) {
    return steamDirPath === join(homeDirPath, ...flatpakSteamDirRelativePath);
}

/**
 * The command and args that start Linux Steam with the given Steam args: `flatpak run` for Flatpak
 * Steam, the install's `steam.sh` for any other.
 *
 * @category Internal
 */
export function createLinuxSteamCommand({
    args,
    isFlatpak,
    steamDirPath,
}: Readonly<{
    args: ReadonlyArray<string>;
    isFlatpak: boolean;
    steamDirPath: string;
}>) {
    return isFlatpak
        ? {
              command: 'flatpak',
              args: [
                  'run',
                  flatpakSteamAppId,
                  ...args,
              ],
          }
        : {
              command: join(steamDirPath, 'steam.sh'),
              args,
          };
}

function hasSteamUsers(steamDirPath: string) {
    return existsSync(join(steamDirPath, 'userdata'));
}

function findLinuxSteamDirPath(homeDirPath: string) {
    return linuxSteamDirRelativePaths
        .map((relativePath) => join(homeDirPath, ...relativePath))
        .find(hasSteamUsers);
}

function findMacSteamDirPath(homeDirPath: string) {
    const steamDirPath = join(homeDirPath, 'Library', 'Application Support', 'Steam');

    return hasSteamUsers(steamDirPath) ? steamDirPath : undefined;
}

function isProcessRunning(processId: number) {
    try {
        /** Signal 0 only checks that the process exists. */
        process.kill(processId, 0);
        return true;
    } catch (error) {
        /** The process exists but belongs to another user. */
        return check.hasKey(error, 'code') && error.code === 'EPERM';
    }
}

/**
 * Finds the running Steam client from the process id Steam writes to `~/.steam/steam.pid`. Flatpak
 * Steam writes a process id from inside its sandbox, which has its own process ids, so `flatpak ps`
 * finds it instead.
 */
async function findRunningLinuxSteamProcessId(params: Readonly<SteamDirParams>) {
    if (isFlatpakSteamDir(params)) {
        return await findRunningFlatpakSteamProcessId();
    }

    const steamProcessId = Number(
        await wrapInTry(() => readFile(join(params.homeDirPath, '.steam', 'steam.pid'), 'utf8'), {
            fallbackValue: '',
        }),
    );

    return steamProcessId && isProcessRunning(steamProcessId) ? steamProcessId : undefined;
}

/* node:coverage disable: this drives the real Steam client, which tests cannot run. */
/**
 * Steam inherits the environment of whatever starts it and passes it on to every game it starts. A
 * game started in Electron's Node mode exits at once.
 */
function createSteamEnvironment() {
    return omitObjectKeys(process.env, [
        electronNodeModeEnvKey,
        launcherPathEnvKey,
    ]);
}

/**
 * Starts Steam again when it doesn't exit in time, because the caller never receives `restartSteam`
 * when this throws.
 */
async function waitForSteamExit({
    restartSteam,
    steamProcessId,
}: Readonly<{
    restartSteam: () => MaybePromise<void>;
    steamProcessId: number;
}>) {
    try {
        await waitUntil.isFalse(
            () => isProcessRunning(steamProcessId),
            {
                interval: {
                    milliseconds: 500,
                },
                timeout: {
                    minutes: 1,
                },
            },
            'Steam did not close. Close it yourself and try again.',
        );
    } catch (error) {
        await restartSteam();
        throw error;
    }

    return restartSteam;
}

/**
 * The process id `flatpak ps` reports is the host's id for the sandbox, which exits along with
 * Steam.
 */
async function findRunningFlatpakSteamProcessId() {
    const {stdout} = await wrapInTry(
        () => {
            return execFileAsync('flatpak', [
                'ps',
                '--columns=application,pid',
            ]);
        },
        {
            fallbackValue: {
                stdout: '',
            },
        },
    );
    const processId = stdout
        .split('\n')
        .map((line) => line.trim().split(/\s+/))
        .find(([appId]) => appId === flatpakSteamAppId)?.[1];

    return processId ? Number(processId) : undefined;
}

function createRunGameUrl(gameId: bigint) {
    return `steam://rungameid/${gameId}`;
}

async function isGamingModeRunning() {
    return await wrapInTry(
        async () => {
            await execFileAsync('systemctl', [
                '--user',
                'is-active',
                '--quiet',
                gamingModeSteamService,
            ]);
            return true;
        },
        {
            fallbackValue: false,
        },
    );
}

async function launchLinuxSteamGame({
    gameId,
    homeDirPath,
    steamDirPath,
}: Readonly<LaunchSteamGameParams>) {
    const isFlatpak = isFlatpakSteamDir({
        homeDirPath,
        steamDirPath,
    });

    const {command, args} = createLinuxSteamCommand({
        /** `-ifrunning` hands the URL to the Steam that is already running. */
        args: [
            '-ifrunning',
            createRunGameUrl(gameId),
        ],
        isFlatpak,
        steamDirPath,
    });

    await execFileAsync(command, args, {
        env: createSteamEnvironment(),
    });
}

/**
 * In SteamOS Gaming Mode this stops Steam's systemd service, which takes the Gaming Mode UI down
 * with it until Steam starts again.
 */
async function closeLinuxSteam({
    homeDirPath,
    steamDirPath,
    steamProcessId,
}: Readonly<CloseSteamParams>) {
    const isFlatpak = isFlatpakSteamDir({
        homeDirPath,
        steamDirPath,
    });
    const isGamingMode = !isFlatpak && (await isGamingModeRunning());
    /**
     * Steam needs its original display and session variables to start again, which a terminal or
     * SSH session running this may not have.
     */
    const steamEnvironment = typedObjectFromEntries(
        (await readFile(join('/proc', `${steamProcessId}`, 'environ'), 'utf8'))
            .split('\0')
            .filter(check.isTruthy)
            .map((entry) => {
                const separatorIndex = entry.indexOf('=');
                return [
                    entry.slice(0, separatorIndex),
                    entry.slice(separatorIndex + 1),
                ] as const;
            }),
    );

    async function restartSteam() {
        if (isGamingMode) {
            await execFileAsync('systemctl', [
                '--user',
                'start',
                gamingModeSteamService,
            ]);
        } else {
            const {command, args} = createLinuxSteamCommand({
                args: [],
                isFlatpak,
                steamDirPath,
            });

            spawn(command, args, {
                detached: true,
                env: steamEnvironment,
                stdio: 'ignore',
            }).unref();
        }
    }

    if (isGamingMode) {
        await execFileAsync('systemctl', [
            '--user',
            'stop',
            gamingModeSteamService,
        ]);
    } else {
        /** A second Flatpak Steam passes `-shutdown` on to the running one. */
        const {command, args} = createLinuxSteamCommand({
            args: [
                '-shutdown',
            ],
            isFlatpak,
            steamDirPath,
        });

        await execFileAsync(command, args, {
            env: steamEnvironment,
        });
    }
    return await waitForSteamExit({
        restartSteam,
        steamProcessId,
    });
}

async function findRunningMacSteamProcessId() {
    const {stdout} = await execFileAsync('lsappinfo', [
        'info',
        '-only',
        'pid',
        '-app',
        macSteamBundleId,
    ]);
    const processId = /"pid"=(\d+)/.exec(stdout)?.[1];

    return processId ? Number(processId) : undefined;
}

async function closeMacSteam({steamProcessId}: Readonly<CloseSteamParams>) {
    /** Steam answers the quit request with a "User canceled" error, even though it does quit. */
    await wrapInTry(
        () => {
            return execFileAsync('osascript', [
                '-e',
                `tell application id "${macSteamBundleId}" to quit`,
            ]);
        },
        {
            fallbackValue: undefined,
        },
    );

    return await waitForSteamExit({
        async restartSteam() {
            await execFileAsync(
                'open',
                [
                    '-b',
                    macSteamBundleId,
                ],
                {
                    env: createSteamEnvironment(),
                },
            );
        },
        steamProcessId,
    });
}

async function launchMacSteamGame({gameId}: Readonly<LaunchSteamGameParams>) {
    await execFileAsync(
        'open',
        [
            '-b',
            macSteamBundleId,
            createRunGameUrl(gameId),
        ],
        {
            env: createSteamEnvironment(),
        },
    );
}

async function readWindowsSteamRegistryValue({
    keyPath,
    valueName,
}: Readonly<{
    keyPath: string;
    valueName: string;
}>) {
    /** `reg query` fails when the key or value doesn't exist. */
    const {stdout} = await wrapInTry(
        () => {
            return execFileAsync('reg', [
                'query',
                keyPath,
                '/v',
                valueName,
            ]);
        },
        {
            fallbackValue: {
                stdout: '',
            },
        },
    );

    return new RegExp(String.raw`^\s*${valueName}\s+REG_\w+\s+(.+?)\s*$`, 'm').exec(stdout)?.[1];
}

async function findWindowsSteamDirPath() {
    const steamDirPath = await readWindowsSteamRegistryValue({
        keyPath: windowsSteamRegistryKey,
        valueName: 'SteamPath',
    });

    return steamDirPath && hasSteamUsers(steamDirPath) ? resolve(steamDirPath) : undefined;
}

/** Steam keeps the running client's process id in the registry, and 0 while it isn't running. */
async function findRunningWindowsSteamProcessId() {
    const steamProcessId = Number(
        await readWindowsSteamRegistryValue({
            keyPath: String.raw`${windowsSteamRegistryKey}\ActiveProcess`,
            valueName: 'pid',
        }),
    );

    return steamProcessId && isProcessRunning(steamProcessId) ? steamProcessId : undefined;
}

async function closeWindowsSteam({steamDirPath, steamProcessId}: Readonly<CloseSteamParams>) {
    const steamExePath = join(steamDirPath, 'steam.exe');

    spawn(
        steamExePath,
        [
            '-shutdown',
        ],
        {
            detached: true,
            stdio: 'ignore',
        },
    ).unref();

    return await waitForSteamExit({
        restartSteam() {
            spawn(steamExePath, [], {
                detached: true,
                env: createSteamEnvironment(),
                stdio: 'ignore',
            }).unref();
        },
        steamProcessId,
    });
}

/** A second `steam.exe` passes the URL on to the running one. */
function launchWindowsSteamGame({gameId, steamDirPath}: Readonly<LaunchSteamGameParams>) {
    spawn(
        join(steamDirPath, 'steam.exe'),
        [
            createRunGameUrl(gameId),
        ],
        {
            detached: true,
            env: createSteamEnvironment(),
            stdio: 'ignore',
        },
    ).unref();
}
/* node:coverage enable */

/**
 * Params for {@link SteamClient.findRunningProcessId}.
 *
 * @category Internal
 */
export type SteamDirParams = {
    homeDirPath: string;
    /** The Steam installation's directory, the one containing every user's `userdata`. */
    steamDirPath: string;
};

/**
 * Params for {@link SteamClient.close}.
 *
 * @category Internal
 */
export type CloseSteamParams = SteamDirParams & {
    steamProcessId: number;
};

/**
 * Params for {@link SteamClient.launchGame}.
 *
 * @category Internal
 */
export type LaunchSteamGameParams = SteamDirParams & {
    /** The 64-bit id Steam launches a game by, which is not the shortcut's app id. */
    gameId: bigint;
};

/**
 * Finds, restarts, and launches games through the Steam client on one platform, and finds where it
 * is installed.
 *
 * @category Internal
 */
export type SteamClient = {
    /** Finds the Steam installation's directory, the one containing every user's `userdata`. */
    findDirPath: (homeDirPath: string) => MaybePromise<string | undefined>;
    /** `undefined` while Steam isn't running. */
    findRunningProcessId: (params: Readonly<SteamDirParams>) => Promise<number | undefined>;
    /**
     * Cleanly shuts down the running Steam client and waits for it to exit.
     *
     * @returns A function that starts Steam again the way it was running.
     */
    close: (params: Readonly<CloseSteamParams>) => Promise<() => MaybePromise<void>>;
    /**
     * Asks the running Steam client to launch a game once, through `steam://rungameid`. A launch
     * Steam gets before its UI has loaded hangs on "launching" and blocks every later one.
     */
    launchGame: (params: Readonly<LaunchSteamGameParams>) => MaybePromise<void>;
};

/**
 * The {@link SteamClient} for each platform.
 *
 * @category Internal
 */
export const steamClients: Record<OperatingSystem, SteamClient> = {
    [OperatingSystem.Linux]: {
        findDirPath: findLinuxSteamDirPath,
        findRunningProcessId: findRunningLinuxSteamProcessId,
        close: closeLinuxSteam,
        launchGame: launchLinuxSteamGame,
    },
    [OperatingSystem.Mac]: {
        findDirPath: findMacSteamDirPath,
        findRunningProcessId: findRunningMacSteamProcessId,
        close: closeMacSteam,
        launchGame: launchMacSteamGame,
    },
    [OperatingSystem.Windows]: {
        findDirPath: findWindowsSteamDirPath,
        findRunningProcessId: findRunningWindowsSteamProcessId,
        close: closeWindowsSteam,
        launchGame: launchWindowsSteamGame,
    },
};
