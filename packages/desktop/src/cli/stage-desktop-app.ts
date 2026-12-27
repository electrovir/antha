// cspell:word asar
import {assertWrap} from '@augment-vir/assert';
import {
    extractExtension,
    filterObject,
    mapObjectValues,
    type SelectFrom,
} from '@augment-vir/common';
import {OperatingSystem, readPackageJson} from '@augment-vir/node';
import {existsSync} from 'node:fs';
import {cp, mkdir, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {appCliFileName} from '../app-cli/app-cli-file-name.js';
import {type DesktopConfig} from '../desktop-config.js';
import {assertValidSteamLogoPosition} from '../steam/steam-logo-position.js';
import {bundleAppCli, bundleElectronMain} from './bundle-app-scripts.js';
import {electronMainFileName} from './electron-main-file-name.js';
import {stagedSteamworksDirName} from './stage-platform-resources.js';

/**
 * Staging subdirectories. `app` is packed into the app's asar archive. `resources` is copied as
 * plain files into the packaged app's resources directory, because Electron's Node mode runs the
 * CLI from there.
 *
 * @category Internal
 */
export enum StagedDirName {
    App = 'app',
    /** Holds a directory of extra resources for each platform. */
    PlatformResources = 'platform-resources',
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
                enableLan: true;
                mainProcessModulePath: true;
                productName: true;
                steam: true;
                steamworks: true;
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
        enableLan: config.enableLan || undefined,
        mainProcessModulePath: config.mainProcessModulePath
            ? resolve(projectDirPath, config.mainProcessModulePath)
            : undefined,
        outputFilePath: join(appDirPath, electronMainFileName),
        steamImagePaths,
        steamLogoPosition: config.steam?.logoPosition || undefined,
        steamworks: config.steamworks
            ? {
                  appId: config.steamworks.appId,
                  enableOverlay: !!config.steamworks.enableOverlay,
                  libraryDirPath: stagedSteamworksDirName,
              }
            : undefined,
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
