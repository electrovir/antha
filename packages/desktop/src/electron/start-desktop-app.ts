/* node:coverage disable: this only runs inside the Electron main process. */
// cspell:word backgrounding
import {steamBridgeIpcChannels} from '@antha/steam';
import {type AnthaDesktopApi, anthaDesktopIpcChannels} from '@antha/util';
import {check} from '@augment-vir/assert';
import {getObjectTypedEntries, mapObjectValues} from '@augment-vir/common';
import {currentOperatingSystem, OperatingSystem} from '@augment-vir/node';
import {convertDuration} from 'date-vir';
import {
    app,
    BrowserWindow,
    dialog,
    ipcMain,
    Menu,
    net,
    powerSaveBlocker,
    protocol,
    shell,
} from 'electron';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {assertWrapValidShape} from 'object-shape-tester';
import {parseUrl} from 'url-vir';
import {appCliFileName} from '../app-cli/app-cli-file-name.js';
import {AppCliCommand} from '../app-cli/app-cli.js';
import {launcherPathEnvKey} from '../cli/launcher-path-env-key.js';
import {steamClients} from '../steam/steam-client.js';
import {installSteamImages} from '../steam/steam-shortcut.js';
import {
    steamGamepadRumbleIpcChannel,
    steamGamepadRumbleShape,
    steamGamepadsIpcChannel,
} from '../steam/steam-virtual-gamepad.js';
import {startSteamworks} from '../steamworks/start-steamworks.js';
import {steamAvailableArg} from '../steamworks/steam-available-arg.js';
import {CpuArchitecture, steamworksLibraryPaths} from '../steamworks/steamworks-library.js';
import {
    type AppLog,
    AppLogLevel,
    AppLogSource,
    createAppLog,
    type DesktopMainProcessModule,
    toErrorText,
} from './app-log.js';
import {electronNodeModeEnvKey} from './electron-node-mode-env-key.js';
import {electronPreloadFileName} from './electron-preload-file-name.js';
import {findBundledFilePath} from './find-bundled-file.js';
import {
    findSteamClientProcess,
    isSameProcessRunning,
    type ProcessStat,
} from './find-steam-client-process.js';
import {type StartDesktopAppOptions} from './start-desktop-app-options.js';
import {watchSteamGamepads} from './watch-steam-gamepads.js';

const bundledAppScheme = 'app';

/** What the main process does for each {@link AnthaDesktopApi} call from the game page. */
const desktopApiHandlers: Record<keyof AnthaDesktopApi, () => void> = {
    quit() {
        app.quit();
    },
};

/** The path Steam shortcuts launch, known only in a packaged app. */
const launcherPathFinders: Record<OperatingSystem, () => string | undefined> = {
    /** The launcher script exports it. */
    [OperatingSystem.Linux]() {
        return process.env[launcherPathEnvKey];
    },
    /** Steam fails to start a shortcut that points at the `.app` itself. */
    [OperatingSystem.Mac]() {
        return app.isPackaged ? process.execPath : undefined;
    },
    [OperatingSystem.Windows]() {
        return app.isPackaged ? process.execPath : undefined;
    },
};

/**
 * Runs the packaged app's CLI script in Electron's Node mode, the way the Linux launcher script
 * does, then quits.
 */
function runAppCliInNodeMode(launcherPath: string) {
    app.dock?.hide();
    spawn(
        process.execPath,
        [
            join(process.resourcesPath, appCliFileName),
            ...process.argv.slice(1),
        ],
        {
            env: {
                ...process.env,
                [electronNodeModeEnvKey]: '1',
                [launcherPathEnvKey]: launcherPath,
            },
            stdio: 'inherit',
        },
    ).on('exit', (exitCode) => {
        app.exit(exitCode ?? 1);
    });
}

/**
 * Logs what Chromium and the game report about failures, which otherwise only reach a terminal that
 * a game launched from Steam does not have.
 */
function logAppFailures(appLog: AppLog) {
    process.on('uncaughtException', (error) => {
        appLog.write({
            level: AppLogLevel.Error,
            source: AppLogSource.MainProcess,
            message: 'Uncaught exception',
            error,
        });
    });
    process.on('unhandledRejection', (reason) => {
        appLog.write({
            level: AppLogLevel.Error,
            source: AppLogSource.MainProcess,
            message: 'Unhandled rejection',
            error: reason,
        });
    });
    app.on('child-process-gone', (event, details) => {
        appLog.write({
            level: details.reason === 'clean-exit' ? AppLogLevel.Info : AppLogLevel.Error,
            source: AppLogSource.ProcessExit,
            message: `${details.type} process exited: ${details.reason} (code ${details.exitCode}).`,
        });
    });
    app.on('web-contents-created', (event, webContents) => {
        webContents.on('render-process-gone', (renderEvent, details) => {
            appLog.write({
                level: AppLogLevel.Error,
                source: AppLogSource.ProcessExit,
                message: `Game page process exited: ${details.reason} (code ${details.exitCode}).`,
            });
        });
        webContents.on('did-fail-load', (loadEvent, errorCode, errorDescription, url) => {
            appLog.write({
                level: AppLogLevel.Error,
                source: AppLogSource.GamePage,
                message: `Failed to load '${url}': ${errorDescription} (${errorCode}).`,
            });
        });
        webContents.on('preload-error', (preloadEvent, preloadPath, error) => {
            appLog.write({
                level: AppLogLevel.Error,
                source: AppLogSource.GamePage,
                message: `Preload '${preloadPath}' failed`,
                error,
            });
        });
        webContents.on('unresponsive', () => {
            appLog.write({
                level: AppLogLevel.Warning,
                source: AppLogSource.GamePage,
                message: 'The game page stopped responding.',
            });
        });
        webContents.on('console-message', ({level, lineNumber, message, sourceId}) => {
            /** Info and debug output is skipped: games can log every frame. */
            if (level === 'warning' || level === 'error') {
                appLog.write({
                    level: level === 'error' ? AppLogLevel.Error : AppLogLevel.Warning,
                    source: AppLogSource.GameConsole,
                    message: `Game console: ${message} (${sourceId}:${lineNumber})`,
                });
            }
        });
    });
    app.on('will-quit', () => {
        appLog.write({
            level: AppLogLevel.Info,
            source: AppLogSource.Desktop,
            message: 'Quitting.',
        });
    });
}

async function readProcessStatFile(pid: number) {
    try {
        return await readFile(join('/proc', `${pid}`, 'stat'), 'utf8');
    } catch {
        return undefined;
    }
}

/**
 * Quits once the Steam client that launched the game exits.
 *
 * Restarting Steam in Gaming Mode (`systemctl --user stop steam-launcher.service`) kills Steam's
 * launch wrapper but not the game, which runs in its own systemd scope. The new Steam never tracks
 * the old game, so its Exit game cannot close it.
 */
async function quitWhenSteamExits(appLog: AppLog) {
    const steamProcess = await findSteamClientProcess({
        pid: process.ppid,
        readStat: readProcessStatFile,
    });

    if (!steamProcess) {
        return;
    }

    async function quitIfSteamExited(steamClient: Readonly<ProcessStat>) {
        if (
            !isSameProcessRunning({
                process: steamClient,
                currentStat: await readProcessStatFile(steamClient.pid),
            })
        ) {
            clearInterval(intervalId);
            appLog.write({
                level: AppLogLevel.Info,
                source: AppLogSource.Desktop,
                message: `Steam (pid ${steamClient.pid}) exited.`,
            });
            app.quit();
        }
    }

    const intervalId = setInterval(
        async () => {
            await quitIfSteamExited(steamProcess);
        },
        convertDuration(
            {
                seconds: 1,
            },
            {
                milliseconds: true,
            },
        ).milliseconds,
    );
}

/**
 * Opens the game in a fullscreen window. Must be called from the Electron main process before the
 * app is ready. Startup failures are shown in an error dialog, then the app exits.
 *
 * Failures are logged to `game.log` in Electron's logs directory (`~/.config/<package name>/logs`
 * on Linux, `~/Library/Logs/<package name>` on macOS, `%APPDATA%\<package name>\logs` on Windows),
 * and Chromium's own log goes to `chromium.log` beside it.
 *
 * This is synchronous on purpose: Electron never emits `ready` while an ESM main script's top-level
 * `await` is pending, so awaiting startup from the main script would hang forever.
 *
 * @category Internal
 */
export function startDesktopApp(
    options: Readonly<StartDesktopAppOptions>,
    mainProcessModule?: Readonly<DesktopMainProcessModule> | undefined,
) {
    const launcherPath = launcherPathFinders[currentOperatingSystem]();

    /** On Linux the launcher script runs these commands before Electron starts. */
    if (launcherPath && process.argv.some((arg) => check.isEnumValue(arg, AppCliCommand))) {
        runAppCliInNodeMode(launcherPath);
        return;
    }

    const logDirPath = app.getPath('logs');
    const appLog = createAppLog({
        logFilePath: join(logDirPath, 'game.log'),
        maxSize: {
            megabytes: 5,
        },
        onLog: mainProcessModule?.onLog,
    });
    /** Chromium reads these switches only before the app is ready. */
    app.commandLine.appendSwitch('enable-logging', 'file');
    app.commandLine.appendSwitch('log-file', join(logDirPath, 'chromium.log'));
    app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
    /** Asks dual-GPU Windows and macOS laptops for the dedicated GPU. */
    app.commandLine.appendSwitch('force_high_performance_gpu');
    /** Keeps a hidden window's process priority up so lock-step peers don't fall behind. */
    app.commandLine.appendSwitch('disable-renderer-backgrounding');
    /** Leaves the keyboard's media keys to the OS instead of the page's `<audio>` and `<video>`. */
    app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling');
    if (options.steamworks?.enableOverlay) {
        /** Steam's overlay draws over the process it was launched as, not Chromium's GPU process. */
        app.commandLine.appendSwitch('in-process-gpu');
        /** Steam's overlay can't hook into DirectComposition on Windows. */
        app.commandLine.appendSwitch('disable-direct-composition');
    }
    appLog.write({
        level: AppLogLevel.Info,
        source: AppLogSource.Desktop,
        message: `Starting version ${app.getVersion()} with args: ${process.argv.join(' ')}`,
    });
    logAppFailures(appLog);

    if (currentOperatingSystem === OperatingSystem.Linux) {
        quitWhenSteamExits(appLog).catch((error: unknown) => {
            appLog.write({
                level: AppLogLevel.Warning,
                source: AppLogSource.Desktop,
                message: 'Failed to watch Steam',
                error,
            });
        });
    }

    /**
     * Web builds reference files by absolute path (`/assets/...`) and single-page-app routes need
     * to fall back to `index.html`. Neither works from `file://`, so the game gets its own origin.
     */
    protocol.registerSchemesAsPrivileged([
        {
            scheme: bundledAppScheme,
            privileges: {
                standard: true,
                secure: true,
                supportFetchAPI: true,
                stream: true,
                codeCache: true,
            },
        },
    ]);

    app.on('window-all-closed', () => {
        app.quit();
    });

    if (launcherPath && options.steamImagePaths) {
        installSteamImages({
            exePath: launcherPath,
            steamClient: steamClients[currentOperatingSystem],
            homeDirPath: homedir(),
            imagePaths: mapObjectValues(options.steamImagePaths, (image, imagePath) => {
                return resolve(process.resourcesPath, imagePath);
            }),
            logoPosition: options.steamLogoPosition,
        }).catch((error: unknown) => {
            /** Missing artwork must never stop the game from starting. */
            appLog.write({
                level: AppLogLevel.Warning,
                source: AppLogSource.Desktop,
                message: 'Failed to install Steam images',
                error,
            });
        });
    }

    openGameWindow({
        ...options,
        appLog,
    }).catch((error: unknown) => {
        appLog.write({
            level: AppLogLevel.Error,
            source: AppLogSource.Desktop,
            message: 'Failed to start',
            error,
        });
        dialog.showErrorBox(
            'The game failed to start.',
            [
                toErrorText(error),
                `Log: ${appLog.logFilePath}`,
            ].join('\n\n'),
        );
        app.exit(1);
    });
}

/** Connects to Steam. Resolves to `undefined` when that fails, so the game starts without it. */
async function connectSteam({
    appLog,
    steamworks,
}: Readonly<{appLog: AppLog; steamworks: NonNullable<StartDesktopAppOptions['steamworks']>}>) {
    const libraryPath = check.isEnumValue(process.arch, CpuArchitecture)
        ? steamworksLibraryPaths[currentOperatingSystem][process.arch]
        : undefined;

    function logSteamError(error: unknown) {
        appLog.write({
            level: AppLogLevel.Warning,
            source: AppLogSource.Desktop,
            message: 'Steam error',
            error,
        });
    }

    try {
        if (!libraryPath) {
            throw new Error(`Valve has no Steam library for ${process.platform} ${process.arch}.`);
        }

        return await startSteamworks({
            appId: steamworks.appId,
            /** Unpackaged, the main script's path comes first. */
            launchArgs: process.argv.slice(app.isPackaged ? 1 : 2),
            libraryPath: resolve(process.resourcesPath, steamworks.libraryDirPath, libraryPath),
            onError: logSteamError,
        });
    } catch (error) {
        logSteamError(error);
        return undefined;
    }
}

function openInBrowser({appLog, url}: Readonly<{appLog: AppLog; url: string}>) {
    if (
        ![
            'http',
            'https',
        ].includes(parseUrl(url).protocol)
    ) {
        return;
    }

    shell.openExternal(url).catch((error: unknown) => {
        appLog.write({
            level: AppLogLevel.Warning,
            source: AppLogSource.Desktop,
            message: `Failed to open '${url}'`,
            error,
        });
    });
}

async function openGameWindow({
    appLog,
    devServerUrl,
    dockIconPath,
    steamworks,
    webDirPath,
    windowIconPath,
}: Readonly<StartDesktopAppOptions & {appLog: AppLog}>) {
    await app.whenReady();
    /**
     * Controller input alone may not count as activity to the OS, so the screen could sleep
     * mid-game.
     */
    powerSaveBlocker.start('prevent-display-sleep');

    if (dockIconPath) {
        app.dock?.setIcon(dockIconPath);
    }

    const resolvedWebDirPath = resolve(app.getAppPath(), webDirPath);

    protocol.handle(bundledAppScheme, async (request) => {
        const filePath = await findBundledFilePath({
            requestUrl: request.url,
            webDirPath: resolvedWebDirPath,
        });

        if (!filePath) {
            appLog.write({
                level: AppLogLevel.Warning,
                source: AppLogSource.GamePage,
                message: `No bundled file for '${request.url}'.`,
            });
            return new Response(undefined, {
                status: 404,
            });
        }

        return await net.fetch(pathToFileURL(filePath).href);
    });

    /**
     * Electron's default menu keeps its shortcuts even while hidden: reload, DevTools, zoom, and
     * leaving fullscreen. macOS keeps its app and edit menus so Cmd+Q and copy/paste still work.
     */
    Menu.setApplicationMenu(
        currentOperatingSystem === OperatingSystem.Mac
            ? Menu.buildFromTemplate([
                  {
                      role: 'appMenu',
                  },
                  {
                      role: 'editMenu',
                  },
              ])
            : null,
    );

    const steam =
        steamworks &&
        (await connectSteam({
            appLog,
            steamworks,
        }));

    /** Only Linux has Steam Input virtual gamepads. */
    const isLinux = currentOperatingSystem === OperatingSystem.Linux;
    const window = new BrowserWindow({
        autoHideMenuBar: true,
        backgroundColor: '#000000',
        fullscreen: true,
        ...(windowIconPath
            ? {
                  icon: resolve(process.resourcesPath, windowIconPath),
              }
            : {}),
        webPreferences: {
            preload: join(app.getAppPath(), electronPreloadFileName),
            /** Electron only runs ES module preload scripts outside its sandbox. */
            sandbox: false,
            autoplayPolicy: 'no-user-gesture-required',
            /**
             * A hidden or covered window would otherwise slow its timers and fall behind lock-step
             * peers.
             */
            backgroundThrottling: false,
            spellcheck: false,
            additionalArguments: [
                steam ? steamAvailableArg : undefined,
            ].filter(check.isTruthy),
        },
    });

    /** Not reloaded: whatever crashed the page would most likely crash it again. */
    window.webContents.on('render-process-gone', (event, details) => {
        if (details.reason === 'clean-exit') {
            return;
        }
        dialog.showErrorBox(
            'The game crashed.',
            [
                `Reason: ${details.reason}`,
                `Log: ${appLog.logFilePath}`,
            ].join('\n\n'),
        );
        app.exit(1);
    });

    getObjectTypedEntries(desktopApiHandlers).forEach(
        ([
            method,
            handler,
        ]) => {
            ipcMain.on(anthaDesktopIpcChannels[method], handler);
        },
    );

    if (steam) {
        ipcMain.handle(steamBridgeIpcChannels.call, async (event, steamCall) => {
            return await steam.call(steamCall);
        });
        steam.onEvent((steamEvent) => {
            window.webContents.send(steamBridgeIpcChannels.onEvent, steamEvent);
        });
        window.on('closed', () => {
            ipcMain.removeHandler(steamBridgeIpcChannels.call);
            steam.stop();
        });
    }

    if (isLinux) {
        const steamGamepads = watchSteamGamepads({
            appLog,
            onChange(gamepads) {
                window.webContents.send(steamGamepadsIpcChannel, gamepads);
            },
        });
        /** A reloaded page starts with no gamepads and only hears about later changes. */
        window.webContents.on('dom-ready', () => {
            window.webContents.send(steamGamepadsIpcChannel, steamGamepads.readSnapshot());
        });
        ipcMain.on(steamGamepadRumbleIpcChannel, async (event, rumble: unknown) => {
            await steamGamepads.rumble(assertWrapValidShape(rumble, steamGamepadRumbleShape));
        });
        window.on('closed', () => {
            ipcMain.removeAllListeners(steamGamepadRumbleIpcChannel);
            steamGamepads.stop();
        });
    }

    const gameUrl = devServerUrl || `${bundledAppScheme}://game/`;
    /** Other sites open in the system browser, so no remote page gets the preload or gamepad IPC. */
    window.webContents.setWindowOpenHandler(({url}) => {
        openInBrowser({
            appLog,
            url,
        });
        return {
            action: 'deny',
        };
    });
    window.webContents.on('will-navigate', (event) => {
        if (parseUrl(event.url).origin !== parseUrl(gameUrl).origin) {
            event.preventDefault();
            openInBrowser({
                appLog,
                url: event.url,
            });
        }
    });

    await window.loadURL(gameUrl);
    appLog.write({
        level: AppLogLevel.Info,
        source: AppLogSource.Desktop,
        message: 'Game page loaded.',
    });
}
