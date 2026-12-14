// cspell:words asar koffi koromix
import {assertWrap} from '@augment-vir/assert';
import {
    awaitedForEach,
    extractExtension,
    filterObject,
    mapObjectValues,
    type SelectFrom,
} from '@augment-vir/common';
import {OperatingSystem, readPackageJson, runShellCommand} from '@augment-vir/node';
import {existsSync} from 'node:fs';
import {cp, mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {appCliFileName} from '../app-cli/app-cli-file-name.js';
import {type DesktopConfig} from '../desktop-config.js';
import {assertValidSteamLogoPosition} from '../steam/steam-logo-position.js';
import {bundleAppCli, bundleElectronMain} from './bundle-app-scripts.js';
import {electronMainFileName} from './electron-main-file-name.js';

/**
 * Staging subdirectories. `app` is packed into the app's asar archive. `resources` is copied as
 * plain files into the packaged app's resources directory, because Electron's Node mode runs the
 * CLI from there.
 *
 * @category Internal
 */
export enum StagedDirName {
    App = 'app',
    /** Resources only the Linux build ships. */
    LinuxResources = 'linux-resources',
    Resources = 'resources',
}

const stagedWebDirName = 'web';
const stagedSteamDirName = 'steam';
const stagedWindowIconFileName = 'window-icon.png';
const steamImageExtensions = [
    '.jpg',
    '.png',
];

/**
 * A file-name-safe name derived from a product name, used for the packaged executable.
 *
 * @category Internal
 */
export function toExecutableName(productName: string) {
    return productName.toLowerCase().replaceAll(/[^a-z\d]+/g, '-');
}

/**
 * Copies koffi's Linux native modules to where koffi looks for them in a packaged app. Its npm
 * packages only install on Linux, so they are downloaded with `npm pack` instead, matching the
 * koffi version that gets bundled.
 *
 * @category Internal
 */
export async function stageKoffiNativeModules(resourcesDirPath: string) {
    const koffiVersion = assertWrap.isTruthy(
        (await readPackageJson(dirname(createRequire(import.meta.url).resolve('koffi')))).version,
        'Failed to read the installed koffi version.',
    );
    const downloadDirPath = await mkdtemp(join(tmpdir(), 'antha-koffi-'));

    try {
        await awaitedForEach(
            [
                'x64',
                'arm64',
            ],
            async (arch) => {
                const archDirName = `linux_${arch}`;

                await runShellCommand(
                    `npm pack @koromix/koffi-linux-${arch}@${koffiVersion} --pack-destination . --silent`,
                    {
                        cwd: downloadDirPath,
                        rejectOnError: true,
                    },
                );
                await runShellCommand(`tar -xzf koromix-koffi-linux-${arch}-${koffiVersion}.tgz`, {
                    cwd: downloadDirPath,
                    rejectOnError: true,
                });
                await mkdir(join(resourcesDirPath, 'koffi', archDirName), {
                    recursive: true,
                });
                await cp(
                    join(downloadDirPath, 'package', archDirName, 'koffi.node'),
                    join(resourcesDirPath, 'koffi', archDirName, 'koffi.node'),
                );
            },
        );
    } finally {
        await rm(downloadDirPath, {
            force: true,
            recursive: true,
        });
    }
}

/**
 * Writes everything a packaged desktop app contains into `stagingDirPath`, split into the
 * {@link StagedDirName} directories: the game's web build, the bundled Electron main script, and a
 * `package.json` carrying the project's version in `app`, and the bundled CLI script and Steam
 * artwork in `resources`.
 *
 * @category Internal
 */
export async function stageDesktopApp({
    config,
    projectDirPath,
    stagingDirPath,
}: Readonly<{
    config: Readonly<
        SelectFrom<
            DesktopConfig,
            {
                appIcons: true;
                mainProcessModulePath: true;
                productName: true;
                steam: true;
                webDir: true;
            }
        >
    >;
    projectDirPath: string;
    stagingDirPath: string;
}>) {
    const webDirPath = resolve(projectDirPath, config.webDir);

    if (!existsSync(join(webDirPath, 'index.html'))) {
        throw new Error(
            `No index.html found in '${webDirPath}'. Build the game before packaging it.`,
        );
    }

    if (config.steam?.logoPosition) {
        assertValidSteamLogoPosition(config.steam.logoPosition);
    }

    const projectPackageJson = await readPackageJson(projectDirPath);
    const appDirPath = join(stagingDirPath, StagedDirName.App);
    const resourcesDirPath = join(stagingDirPath, StagedDirName.Resources);

    await cp(webDirPath, join(appDirPath, stagedWebDirName), {
        recursive: true,
    });
    await mkdir(join(resourcesDirPath, stagedSteamDirName), {
        recursive: true,
    });
    const steamImagePaths = await mapObjectValues(
        filterObject(config.steam?.images || {}, (image, imagePath) => !!imagePath),
        async (image, imagePath) => {
            const definedImagePath = assertWrap.isTruthy(imagePath);
            const extension = extractExtension(definedImagePath).extension.toLowerCase();

            if (!steamImageExtensions.includes(extension)) {
                throw new Error(
                    `Steam image '${definedImagePath}' must be a .png or .jpg file. Steam ignores other formats.`,
                );
            }

            const stagedImagePath = join(stagedSteamDirName, `${image}${extension}`);
            await cp(
                resolve(projectDirPath, definedImagePath),
                join(resourcesDirPath, stagedImagePath),
            );

            return stagedImagePath;
        },
    );

    /** MacOS ignores window icons and shows the `.app` bundle's icon, so only Linux needs one. */
    const linuxIconPath = config.appIcons?.[OperatingSystem.Linux];

    if (linuxIconPath) {
        await cp(
            resolve(projectDirPath, linuxIconPath),
            join(resourcesDirPath, stagedWindowIconFileName),
        );
    }

    await bundleElectronMain({
        mainProcessModulePath: config.mainProcessModulePath
            ? resolve(projectDirPath, config.mainProcessModulePath)
            : undefined,
        outputFilePath: join(appDirPath, electronMainFileName),
        steamImagePaths,
        steamLogoPosition: config.steam?.logoPosition || undefined,
        webDirPath: stagedWebDirName,
        windowIconPath: linuxIconPath ? stagedWindowIconFileName : undefined,
    });
    await bundleAppCli({
        outputFilePath: join(resourcesDirPath, appCliFileName),
        productName: config.productName,
        steamImagePaths,
        steamLogoPosition: config.steam?.logoPosition || undefined,
    });
    await writeFile(
        join(appDirPath, 'package.json'),
        JSON.stringify({
            name: toExecutableName(config.productName),
            /** Electron-builder throws `Invalid version` on a missing or non-semver version. */
            version: projectPackageJson.version || '0.0.0',
            main: electronMainFileName,
        }),
    );
}
