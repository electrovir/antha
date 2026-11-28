// cspell:words hkcu lsappinfo osascript valvesoftware
import {check, waitUntil} from '@augment-vir/assert';
import {omitObjectKeys, typedObjectFromEntries, wrapInTry} from '@augment-vir/common';
import {OperatingSystem} from '@augment-vir/node';
import {execFile, spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {promisify} from 'node:util';
import {launcherPathEnvKey} from '../cli/launcher-path-env-key.js';

/** The systemd user service SteamOS runs Steam under in Gaming Mode. */
const gamingModeSteamService = 'steam-launcher.service';
/** The Steam client's app id on macOS. */
const macSteamBundleId = 'com.valvesoftware.steam';
/** Where Windows Steam records its install directory and its running process. */
const windowsSteamRegistryKey = String.raw`HKCU\Software\Valve\Steam`;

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
    [
        '.var',
        'app',
        'com.valvesoftware.Steam',
        '.local',
        'share',
        'Steam',
    ],
];

function hasSteamUsers(steamDirPath: string) {
    return existsSync(join(steamDirPath, 'userdata'));
}

function findLinuxSteamDirPath(homeDirPath: string) {
    return Promise.resolve(
        linuxSteamDirRelativePaths
            .map((relativePath) => join(homeDirPath, ...relativePath))
            .find(hasSteamUsers),
    );
}

function findMacSteamDirPath(homeDirPath: string) {
    const steamDirPath = join(homeDirPath, 'Library', 'Application Support', 'Steam');

    return Promise.resolve(hasSteamUsers(steamDirPath) ? steamDirPath : undefined);
}

/**
 * Steam inherits the environment of whatever starts it and passes it on to every game it starts. A
 * game started in Electron's Node mode exits at once.
 */
function createSteamEnvironment() {
    return omitObjectKeys(process.env, [
        'ELECTRON_RUN_AS_NODE',
        launcherPathEnvKey,
    ]);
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

/** Finds the running Steam client from the process id Steam writes to `~/.steam/steam.pid`. */
async function findRunningLinuxSteamProcessId(homeDirPath: string) {
    const steamProcessId = Number(
        await wrapInTry(() => readFile(join(homeDirPath, '.steam', 'steam.pid'), 'utf8'), {
            fallbackValue: '',
        }),
    );

    return steamProcessId && isProcessRunning(steamProcessId) ? steamProcessId : undefined;
}

/* node:coverage disable: this drives the real Steam client, which tests cannot run. */
async function waitForSteamExit(steamProcessId: number) {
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
}

/**
 * In SteamOS Gaming Mode this stops Steam's systemd service, which takes the Gaming Mode UI down
 * with it until Steam starts again.
 */
async function closeLinuxSteam({steamDirPath, steamProcessId}: Readonly<CloseSteamParams>) {
    const isGamingMode = await wrapInTry(
        async () => {
            await promisify(execFile)('systemctl', [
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

    await (isGamingMode
        ? promisify(execFile)('systemctl', [
              '--user',
              'stop',
              gamingModeSteamService,
          ])
        : promisify(execFile)(
              join(steamDirPath, 'steam.sh'),
              [
                  '-shutdown',
              ],
              {
                  env: steamEnvironment,
              },
          ));
    await waitForSteamExit(steamProcessId);

    return async () => {
        if (isGamingMode) {
            await promisify(execFile)('systemctl', [
                '--user',
                'start',
                gamingModeSteamService,
            ]);
        } else {
            spawn(join(steamDirPath, 'steam.sh'), [], {
                detached: true,
                env: steamEnvironment,
                stdio: 'ignore',
            }).unref();
        }
    };
}

async function findRunningMacSteamProcessId() {
    const {stdout} = await promisify(execFile)('lsappinfo', [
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
            return promisify(execFile)('osascript', [
                '-e',
                `tell application id "${macSteamBundleId}" to quit`,
            ]);
        },
        {
            fallbackValue: undefined,
        },
    );
    await waitForSteamExit(steamProcessId);

    return async () => {
        await promisify(execFile)(
            'open',
            [
                '-b',
                macSteamBundleId,
            ],
            {
                env: createSteamEnvironment(),
            },
        );
    };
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
            return promisify(execFile)('reg', [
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
    await waitForSteamExit(steamProcessId);

    return () => {
        spawn(steamExePath, [], {
            detached: true,
            env: createSteamEnvironment(),
            stdio: 'ignore',
        }).unref();
        return Promise.resolve();
    };
}
/* node:coverage enable */

/**
 * Params for {@link SteamClient.close}.
 *
 * @category Internal
 */
export type CloseSteamParams = {
    /** The Steam installation's directory, the one containing every user's `userdata`. */
    steamDirPath: string;
    steamProcessId: number;
};

/**
 * Finds and restarts the Steam client on one platform, and finds where it is installed.
 *
 * @category Internal
 */
export type SteamClient = {
    /** Finds the Steam installation's directory, the one containing every user's `userdata`. */
    findDirPath: (homeDirPath: string) => Promise<string | undefined>;
    /** `undefined` while Steam isn't running. */
    findRunningProcessId: (homeDirPath: string) => Promise<number | undefined>;
    /**
     * Cleanly shuts down the running Steam client and waits for it to exit.
     *
     * @returns A function that starts Steam again the way it was running.
     */
    close: (params: Readonly<CloseSteamParams>) => Promise<() => Promise<void>>;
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
    },
    [OperatingSystem.Mac]: {
        findDirPath: findMacSteamDirPath,
        findRunningProcessId: findRunningMacSteamProcessId,
        close: closeMacSteam,
    },
    [OperatingSystem.Windows]: {
        findDirPath: findWindowsSteamDirPath,
        findRunningProcessId: findRunningWindowsSteamProcessId,
        close: closeWindowsSteam,
    },
};
