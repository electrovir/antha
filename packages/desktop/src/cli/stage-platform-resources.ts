// cspell:words koffi koromix
import {assertWrap} from '@augment-vir/assert';
import {awaitedForEach, type SelectFrom} from '@augment-vir/common';
import {type OperatingSystem, readPackageJson, runShellCommand} from '@augment-vir/node';
import {existsSync} from 'node:fs';
import {cp, mkdir, mkdtemp, rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {type DesktopConfig} from '../desktop-config.js';
import {
    type CpuArchitecture,
    steamworksLibraryPaths,
    steamworksSdkLibrariesDirName,
} from '../steamworks/steamworks-library.js';
import {desktopPlatforms} from './desktop-platforms.js';

/**
 * Where packaged apps keep Valve's libraries, relative to the app's resources directory.
 *
 * @category Internal
 */
export const stagedSteamworksDirName = 'steamworks';

/**
 * Copies koffi's native modules to where koffi looks for them in a packaged app. Each of its npm
 * packages only installs on its own platform, so they are downloaded with `npm pack` instead,
 * matching the koffi version that gets bundled.
 */
async function stageKoffiNativeModules({
    architectures,
    nodePlatform,
    resourcesDirPath,
}: Readonly<{
    architectures: ReadonlyArray<CpuArchitecture>;
    nodePlatform: string;
    resourcesDirPath: string;
}>) {
    const koffiVersion = assertWrap.isTruthy(
        (await readPackageJson(dirname(createRequire(import.meta.url).resolve('koffi')))).version,
        'Failed to read the installed koffi version.',
    );
    const downloadDirPath = await mkdtemp(join(tmpdir(), 'antha-koffi-'));

    try {
        await awaitedForEach(architectures, async (architecture) => {
            const packageName = `koffi-${nodePlatform}-${architecture}`;
            const moduleDirName = `${nodePlatform}_${architecture}`;

            await runShellCommand(
                `npm pack @koromix/${packageName}@${koffiVersion} --pack-destination . --silent`,
                {
                    cwd: downloadDirPath,
                    rejectOnError: true,
                },
            );
            await runShellCommand(`tar -xzf koromix-${packageName}-${koffiVersion}.tgz`, {
                cwd: downloadDirPath,
                rejectOnError: true,
            });
            await cp(
                join(downloadDirPath, 'package', moduleDirName, 'koffi.node'),
                join(resourcesDirPath, 'koffi', moduleDirName, 'koffi.node'),
            );
        });
    } finally {
        await rm(downloadDirPath, {
            force: true,
            recursive: true,
        });
    }
}

/**
 * Writes the native libraries that only one platform's app ships into `resourcesDirPath`: Valve's
 * library when the config sets `steamworks`, and koffi's native modules.
 *
 * @category Internal
 */
export async function stagePlatformResources({
    config,
    operatingSystem,
    projectDirPath,
    resourcesDirPath,
}: Readonly<{
    config: Readonly<SelectFrom<DesktopConfig, {steamworks: true}>>;
    operatingSystem: OperatingSystem;
    projectDirPath: string;
    resourcesDirPath: string;
}>) {
    const {alwaysNeedsKoffi, architectures, nodePlatform} = desktopPlatforms[operatingSystem];
    const {steamworks} = config;

    await mkdir(resourcesDirPath, {
        recursive: true,
    });

    if (steamworks) {
        await awaitedForEach(architectures, async (architecture) => {
            const libraryPath = steamworksLibraryPaths[operatingSystem][architecture];

            if (!libraryPath) {
                return;
            }

            const sdkLibraryPath = resolve(
                projectDirPath,
                steamworks.sdkDirPath,
                steamworksSdkLibrariesDirName,
                libraryPath,
            );

            if (!existsSync(sdkLibraryPath)) {
                throw new Error(
                    `No Steam library found at '${sdkLibraryPath}'. Point steamworks.sdkDirPath at an unzipped Steamworks SDK.`,
                );
            }

            await cp(sdkLibraryPath, join(resourcesDirPath, stagedSteamworksDirName, libraryPath));
        });
    }

    await stageKoffiNativeModules({
        architectures: architectures.filter((architecture) => {
            return (
                alwaysNeedsKoffi ||
                (steamworks && steamworksLibraryPaths[operatingSystem][architecture])
            );
        }),
        nodePlatform,
        resourcesDirPath,
    });
}
