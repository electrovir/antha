/* node:coverage disable: packaging downloads Electron and runs electron-builder, too slow and network-bound for unit tests. */
// cspell:words blockmap blockmaps codesign
import {assertWrap} from '@augment-vir/assert';
import {
    awaitedBlockingMap,
    extractExtension,
    getEnumValues,
    type SelectFrom,
} from '@augment-vir/common';
import {currentOperatingSystem, OperatingSystem, runShellCommand} from '@augment-vir/node';
import {Arch, build, type Configuration, Platform} from 'electron-builder';
import {chmod, mkdtemp, rename, rm, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {appCliFileName} from '../app-cli/app-cli-file-name.js';
import {type DesktopConfig} from '../desktop-config.js';
import {buildLauncherScript} from './build-launcher-script.js';
import {desktopPlatforms} from './desktop-platforms.js';
import {StagedDirName, stageDesktopApp, toExecutableName} from './stage-desktop-app.js';
import {stagePlatformResources} from './stage-platform-resources.js';

const platformBuilds: Record<
    OperatingSystem,
    {
        builderPlatform: Platform;
        /** One of electron-builder's target names. */
        archiveType: string;
        /** The operating systems that can build this platform's app. */
        buildHosts: ReadonlyArray<OperatingSystem>;
        createBuild: (
            params: Readonly<{
                config: Readonly<DesktopConfig>;
                executableName: string;
                projectDirPath: string;
            }>,
        ) => {
            config: SelectFrom<Configuration, {afterPack: true; linux: true; mac: true; win: true}>;
        };
    }
> = {
    [OperatingSystem.Linux]: {
        builderPlatform: Platform.LINUX,
        /**
         * Not an AppImage: Steam stops every process of a game at once on exit, including the
         * AppImage process that mounts the app's files, so Electron crashes with SIGBUS while it
         * shuts down.
         */
        archiveType: 'tar.gz',
        /** Windows can't give the launcher script its executable permission. */
        buildHosts: [
            OperatingSystem.Linux,
            OperatingSystem.Mac,
        ],
        createBuild({executableName}) {
            const electronBinaryName = `${executableName}-electron`;

            return {
                config: {
                    linux: {
                        /**
                         * The archive's top folder takes this name. Leaving the version out keeps
                         * the folder's path, and so its Steam shortcut, the same across updates.
                         */
                        artifactName: `${executableName}-linux-\${arch}.\${ext}`,
                        category: 'Game',
                        executableName,
                    },
                    async afterPack({appOutDir}) {
                        await rename(
                            join(appOutDir, executableName),
                            join(appOutDir, electronBinaryName),
                        );
                        await writeFile(
                            join(appOutDir, executableName),
                            buildLauncherScript({
                                appCliRelativePath: join('resources', appCliFileName),
                                electronBinaryName,
                            }),
                        );
                        await chmod(join(appOutDir, executableName), 0o755);
                    },
                },
            };
        },
    },
    [OperatingSystem.Mac]: {
        builderPlatform: Platform.MAC,
        archiveType: 'zip',
        /** Signing runs macOS's `codesign`. */
        buildHosts: [
            OperatingSystem.Mac,
        ],
        createBuild({config, executableName, projectDirPath}) {
            const iconPath = config.appIcons?.[OperatingSystem.Mac];

            return {
                config: {
                    mac: {
                        artifactName: `${executableName}-mac.\${ext}`,
                        category: 'public.app-category.games',
                        icon: iconPath ? resolve(projectDirPath, iconPath) : null,
                        /**
                         * Without this, electron-builder signs with whatever signing certificate it
                         * finds in the keychain, whether or not it suits the app.
                         */
                        identity: null,
                    },
                    /**
                     * Apple Silicon Macs refuse to run an app without a valid signature. Packaging
                     * leaves Electron's signature invalid, so the app is signed again without a
                     * certificate. Other Macs still warn that the developer can't be verified.
                     */
                    async afterPack({appOutDir}) {
                        const appPath = join(appOutDir, `${config.productName}.app`);
                        await runShellCommand(
                            `codesign --force --deep --sign - ${JSON.stringify(appPath)}`,
                            {
                                rejectOnError: true,
                            },
                        );
                    },
                },
            };
        },
    },
    [OperatingSystem.Windows]: {
        builderPlatform: Platform.WINDOWS,
        archiveType: 'zip',
        buildHosts: getEnumValues(OperatingSystem),
        createBuild({config, executableName, projectDirPath}) {
            const iconPath = config.appIcons?.[OperatingSystem.Windows];

            return {
                config: {
                    win: {
                        artifactName: `${executableName}-windows-\${arch}.\${ext}`,
                        icon: iconPath ? resolve(projectDirPath, iconPath) : null,
                    },
                },
            };
        },
    },
};

/**
 * Packages a built web game as a fullscreen desktop app for each given platform this machine can
 * build. The Linux build runs on the Steam Deck when added to Steam as a non-Steam game.
 *
 * @category Main
 * @returns Each platform's written artifacts, or `undefined` for a platform this machine can't
 *   build.
 */
export async function buildDesktopApp({
    config,
    platforms = getEnumValues(OperatingSystem),
    projectDirPath,
}: Readonly<{
    config: Readonly<DesktopConfig>;
    /** @default Every platform */
    platforms?: ReadonlyArray<OperatingSystem> | undefined;
    /** The game's package directory, which every path in the config is relative to. */
    projectDirPath: string;
}>) {
    const stagingDirPath = await mkdtemp(join(tmpdir(), 'antha-desktop-build-'));

    try {
        await stageDesktopApp({
            config,
            projectDirPath,
            stagingDirPath,
        });

        const buildablePlatforms = platforms.filter((platform) => {
            return platformBuilds[platform].buildHosts.includes(currentOperatingSystem);
        });

        return await awaitedBlockingMap(platforms, async (platform) => {
            if (!buildablePlatforms.includes(platform)) {
                return {
                    platform,
                    outputPaths: undefined,
                };
            }

            const platformBuild = platformBuilds[platform].createBuild({
                config,
                executableName: toExecutableName(config.productName),
                projectDirPath,
            });
            const platformResourcesDirPath = join(
                stagingDirPath,
                StagedDirName.PlatformResources,
                platform,
            );
            await stagePlatformResources({
                config,
                operatingSystem: platform,
                projectDirPath,
                resourcesDirPath: platformResourcesDirPath,
            });

            return {
                platform,
                outputPaths: (
                    await build({
                        /**
                         * The game's own directory would make electron-builder pack its whole
                         * `node_modules` into the app, even though the bundled main script needs
                         * none of it.
                         */
                        projectDir: join(stagingDirPath, StagedDirName.App),
                        targets: platformBuilds[platform].builderPlatform.createTarget(
                            platformBuilds[platform].archiveType,
                            ...desktopPlatforms[platform].architectures.map(
                                (architecture) => Arch[architecture],
                            ),
                        ),
                        config: {
                            ...platformBuild.config,
                            appId: config.appId,
                            productName: config.productName,
                            electronVersion: assertWrap.isString(
                                createRequire(import.meta.url)('electron/package.json').version,
                            ),
                            directories: {
                                output: resolve(projectDirPath, config.outputDir),
                            },
                            extraResources: [
                                {
                                    from: join(stagingDirPath, StagedDirName.Resources),
                                    to: '.',
                                },
                                {
                                    from: platformResourcesDirPath,
                                    to: '.',
                                },
                            ],
                            npmRebuild: false,
                            publish: null,
                        },
                    })
                ).filter((outputPath) => {
                    /**
                     * Blockmaps only serve electron-builder's auto-updater, which these apps don't
                     * use.
                     */
                    return extractExtension(outputPath).extension !== '.blockmap';
                }),
            };
        });
    } finally {
        await rm(stagingDirPath, {
            force: true,
            recursive: true,
        });
    }
}
