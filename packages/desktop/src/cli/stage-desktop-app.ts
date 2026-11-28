// cspell:words asar koffi koromix
import {assertWrap} from '@augment-vir/assert';
import {
    awaitedForEach,
    extractExtension,
    getObjectTypedEntries,
    typedObjectFromEntries,
} from '@augment-vir/common';
import {OperatingSystem, readPackageJson, runShellCommand} from '@augment-vir/node';
import {existsSync} from 'node:fs';
import {cp, mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {appCliFileName} from '../app-cli/app-cli-file-name.js';
import {type DesktopConfig} from '../desktop-config.js';
import {bundleAppCli, bundleElectronMain} from './bundle-app-scripts.js';

/**
 * The bundled Electron main script's file name inside a staged app.
 *
 * @category Internal
 */
export const electronMainFileName = 'main.mjs';

/**
 * Staging subdirectories. `app` is packed into the app's asar archive. `resources` is copied as
 * plain files into the packaged app's resources directory, because Electron's Node mode runs the
 * CLI from there.
 *
 * @category Internal
 */
export enum StagedDirName {
    App = 'app',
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
 */
async function stageKoffiNativeModules(resourcesDirPath: string) {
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
        Pick<
            DesktopConfig,
            'appIcons' | 'mainProcessModulePath' | 'productName' | 'steam' | 'webDir'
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

    const projectPackageJson = await readPackageJson(projectDirPath);
    const appDirPath = join(stagingDirPath, StagedDirName.App);
    const resourcesDirPath = join(stagingDirPath, StagedDirName.Resources);

    await cp(webDirPath, join(appDirPath, stagedWebDirName), {
        recursive: true,
    });
    await mkdir(join(resourcesDirPath, stagedSteamDirName), {
        recursive: true,
    });
    const steamImagePaths = typedObjectFromEntries(
        await Promise.all(
            getObjectTypedEntries(config.steam?.images ?? {})
                .filter(
                    (
                        entry,
                    ): entry is [
                        (typeof entry)[0],
                        string,
                    ] => !!entry[1],
                )
                .map(
                    async ([
                        image,
                        imagePath,
                    ]) => {
                        const extension = extractExtension(imagePath).extension.toLowerCase();

                        if (!steamImageExtensions.includes(extension)) {
                            throw new Error(
                                `Steam image '${imagePath}' must be a .png or .jpg file. Steam ignores other formats.`,
                            );
                        }

                        const stagedImagePath = join(stagedSteamDirName, image + extension);
                        await cp(
                            resolve(projectDirPath, imagePath),
                            join(resourcesDirPath, stagedImagePath),
                        );

                        return [
                            image,
                            stagedImagePath,
                        ] as const;
                    },
                ),
        ),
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
        webDirPath: stagedWebDirName,
        windowIconPath: linuxIconPath ? stagedWindowIconFileName : undefined,
    });
    await stageKoffiNativeModules(resourcesDirPath);
    await bundleAppCli({
        outputFilePath: join(resourcesDirPath, appCliFileName),
        productName: config.productName,
        steamImagePaths,
    });
    await writeFile(
        join(appDirPath, 'package.json'),
        JSON.stringify({
            name: toExecutableName(config.productName),
            version: assertWrap.isTruthy(
                projectPackageJson.version,
                `The package.json in '${projectDirPath}' needs a version.`,
            ),
            main: electronMainFileName,
        }),
    );
}
