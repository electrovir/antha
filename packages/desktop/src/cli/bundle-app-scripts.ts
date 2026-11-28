import {build} from 'esbuild';
import {dirname, join} from 'node:path';
import {type AppCliOptions} from '../app-cli/app-cli.js';
import {electronPreloadFileName} from '../electron/electron-preload-file-name.js';
import {type StartDesktopAppOptions} from '../electron/start-desktop-app-options.js';
import {launcherPathEnvKey} from './launcher-path-env-key.js';

async function bundleScript({
    contents,
    outputFilePath,
}: Readonly<{
    contents: string;
    outputFilePath: string;
}>) {
    await build({
        stdin: {
            contents,
            loader: 'ts',
            resolveDir: import.meta.dirname,
        },
        bundle: true,
        external: [
            'electron',
            /**
             * Only the CLI uses these. A main-process module importing from `@antha/desktop`
             * reaches them through `index.ts`, and esbuild resolves every import before
             * tree-shaking drops the unused CLI files.
             */
            'electron-builder',
            'esbuild',
            'vite',
        ],
        format: 'esm',
        logLevel: 'warning',
        outfile: outputFilePath,
        platform: 'node',
    });
}

/**
 * Bundles a single-file Electron main script that calls `startDesktopApp` with the given options,
 * and the game page's preload script beside it. Everything except `electron` itself is inlined, so
 * the packaged app needs no `node_modules`.
 *
 * @category Internal
 */
export async function bundleElectronMain({
    mainProcessModulePath,
    outputFilePath,
    ...startOptions
}: Readonly<
    StartDesktopAppOptions & {
        /** Absolute. The desktop config's `mainProcessModulePath`, resolved. */
        mainProcessModulePath?: string | undefined;
        outputFilePath: string;
    }
>) {
    await bundleScript({
        contents: mainProcessModulePath
            ? `
                import mainProcessModule from ${JSON.stringify(mainProcessModulePath)};
                import {startDesktopApp} from '../electron/start-desktop-app.js';

                startDesktopApp(${JSON.stringify(startOptions)}, mainProcessModule);
            `
            : `
                import {startDesktopApp} from '../electron/start-desktop-app.js';

                startDesktopApp(${JSON.stringify(startOptions)});
            `,
        outputFilePath,
    });
    await bundleScript({
        contents: "import '../electron/preload.js';",
        outputFilePath: join(dirname(outputFilePath), electronPreloadFileName),
    });
}

/**
 * Bundles a single-file script that runs `runAppCli` with the given options. It imports nothing
 * from Electron, so it runs under plain Node or Electron's Node mode.
 *
 * @category Internal
 */
export async function bundleAppCli({
    outputFilePath,
    ...cliOptions
}: Readonly<
    AppCliOptions & {
        outputFilePath: string;
    }
>) {
    await bundleScript({
        contents: `
            import {extractErrorMessage, log} from '@augment-vir/common';
            import {currentOperatingSystem} from '@augment-vir/node';
            import {homedir} from 'node:os';
            import {runAppCli} from '../app-cli/app-cli.js';
            import {steamClients} from '../steam/steam-client.js';

            try {
                log.success(
                    await runAppCli({
                        ...${JSON.stringify(cliOptions)},
                        args: process.argv,
                        homeDirPath: homedir(),
                        importMeta: import.meta,
                        launcherPath: process.env[${JSON.stringify(launcherPathEnvKey)}],
                        scriptDirPath: import.meta.dirname,
                        steamClient: steamClients[currentOperatingSystem],
                    }),
                );
            } catch (error) {
                log.error(extractErrorMessage(error));
                process.exitCode = 1;
            }
        `,
        outputFilePath,
    });
}
