/* node:coverage disable: this opens an Electron window. */
import {assertWrap} from '@augment-vir/assert';
import {type SelectFrom} from '@augment-vir/common';
import {currentOperatingSystem, OperatingSystem} from '@augment-vir/node';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {type DesktopConfig} from '../desktop-config.js';
import {steamworksSdkLibrariesDirName} from '../steamworks/steamworks-library.js';
import {bundleElectronMain} from './bundle-app-scripts.js';
import {electronMainFileName} from './electron-main-file-name.js';

/**
 * Opens the game in the same fullscreen Electron window a packaged app uses, without packaging.
 * Starts a Vite dev server for the game when the config sets `viteConfigPath`, otherwise loads the
 * built `webDir`. Resolves when the window is closed.
 *
 * @category Main
 */
export async function startDesktopDev({
    config,
    projectDirPath,
}: Readonly<{
    config: Readonly<
        SelectFrom<
            DesktopConfig,
            {
                appIcons: true;
                enableLan: true;
                mainProcessModulePath: true;
                steamworks: true;
                viteConfigPath: true;
                webDir: true;
            }
        >
    >;
    /** The game's package directory, which every path in the config is relative to. */
    projectDirPath: string;
}>) {
    const windowIconPath = config.appIcons?.[currentOperatingSystem];
    const dockIconPath = config.appIcons?.[OperatingSystem.Mac];
    const viteServer = config.viteConfigPath
        ? await (
              await import('vite')
          ).createServer({
              configFile: resolve(projectDirPath, config.viteConfigPath),
          })
        : undefined;
    const tempDirPath = await mkdtemp(join(tmpdir(), 'antha-desktop-dev-'));

    try {
        await viteServer?.listen();
        viteServer?.printUrls();

        const mainFilePath = join(tempDirPath, electronMainFileName);
        await bundleElectronMain({
            enableLan: config.enableLan || undefined,
            devServerUrl: viteServer
                ? assertWrap.isTruthy(
                      viteServer.resolvedUrls?.local[0],
                      'The Vite dev server has no local URL.',
                  )
                : undefined,
            dockIconPath: dockIconPath && resolve(projectDirPath, dockIconPath),
            mainProcessModulePath: config.mainProcessModulePath
                ? resolve(projectDirPath, config.mainProcessModulePath)
                : undefined,
            outputFilePath: mainFilePath,
            steamworks: config.steamworks
                ? {
                      appId: config.steamworks.appId,
                      enableOverlay: !!config.steamworks.enableOverlay,
                      libraryDirPath: resolve(
                          projectDirPath,
                          config.steamworks.sdkDirPath,
                          steamworksSdkLibrariesDirName,
                      ),
                  }
                : undefined,
            useInstalledKoffi: true,
            webDirPath: resolve(projectDirPath, config.webDir),
            windowIconPath: windowIconPath && resolve(projectDirPath, windowIconPath),
        });

        /** The `electron` package's Node entry exports the binary's path, downloading it if needed. */
        const electronBinaryPath = assertWrap.isString(createRequire(import.meta.url)('electron'));
        const electronProcess = spawn(electronBinaryPath, [mainFilePath], {
            stdio: 'inherit',
        });
        const [exitCode] = await once(electronProcess, 'exit');

        if (exitCode) {
            throw new Error(`Electron exited with code ${String(exitCode)}.`);
        }
    } finally {
        await viteServer?.close();
        await rm(tempDirPath, {
            force: true,
            recursive: true,
        });
    }
}
