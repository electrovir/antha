import {log, logColors} from '@augment-vir/common';
import {currentOperatingSystem, OperatingSystem} from '@augment-vir/node';
import {loadConfig} from 'config-vir';
import {resolve} from 'node:path';
import {type DesktopConfig, desktopConfigShape} from '../desktop-config.js';
import {buildDesktopApp} from './build-desktop-app.js';
import {startDesktopDev} from './start-desktop-dev.js';

/**
 * Commands accepted by the `antha-desktop` CLI.
 *
 * @category Internal
 */
export enum DesktopCliCommand {
    /** Package the game. See {@link buildDesktopApp}. */
    Build = 'build',
    /** Open the game in a desktop window without packaging. See {@link startDesktopDev}. */
    Dev = 'dev',
}

const operatingSystemNames: Record<OperatingSystem, string> = {
    [OperatingSystem.Linux]: 'Linux',
    [OperatingSystem.Mac]: 'macOS',
    [OperatingSystem.Windows]: 'Windows',
};

/**
 * Lists where each platform's build went, or that this machine can't build it.
 *
 * @category Internal
 */
export function formatBuildResults({
    buildResults,
    hostOperatingSystem,
}: Readonly<{
    buildResults: Readonly<Awaited<ReturnType<typeof buildDesktopApp>>>;
    hostOperatingSystem: OperatingSystem;
}>) {
    return buildResults
        .map(({outputPaths, platform}) => {
            return [
                outputPaths ? logColors.success : logColors.error,
                operatingSystemNames[platform],
                logColors.reset,
                ': ',
                outputPaths
                    ? outputPaths.join(', ')
                    : `not supported on ${operatingSystemNames[hostOperatingSystem]}`,
            ].join('');
        })
        .join('\n');
}

/**
 * Logs {@link formatBuildResults}, then throws when this machine could build none of the requested
 * platforms.
 *
 * @category Internal
 */
export function reportBuildResults(
    buildResults: Readonly<Awaited<ReturnType<typeof buildDesktopApp>>>,
) {
    log.plain(
        formatBuildResults({
            buildResults,
            hostOperatingSystem: currentOperatingSystem,
        }),
    );

    if (buildResults.every(({outputPaths}) => !outputPaths)) {
        throw new Error('This machine cannot build any of the requested platforms.');
    }
}

function buildAndListDesktopApps({
    config,
    platform,
    projectDirPath,
}: Readonly<{
    config: Readonly<DesktopConfig>;
    platform: OperatingSystem | undefined;
    projectDirPath: string;
}>) {
    /**
     * Not `await`: tests can't run a real build, and coverage counts the code after an `await` that
     * always throws as an untested branch.
     */
    return buildDesktopApp({
        config,
        platforms: platform && [
            platform,
        ],
        projectDirPath,
    }).then(reportBuildResults);
}

const desktopCliCommands: Record<
    DesktopCliCommand,
    (
        params: Readonly<{
            config: Readonly<DesktopConfig>;
            platform: OperatingSystem | undefined;
            projectDirPath: string;
        }>,
    ) => Promise<unknown>
> = {
    [DesktopCliCommand.Build]: buildAndListDesktopApps,
    [DesktopCliCommand.Dev]: startDesktopDev,
};

/**
 * Loads a {@link DesktopConfig} file and runs a CLI command with it.
 *
 * @category Internal
 */
export async function runDesktopCli({
    command,
    configPath,
    platform,
    projectDirPath,
}: Readonly<{
    command: DesktopCliCommand;
    /** Relative to `projectDirPath`. */
    configPath: string;
    /**
     * The one platform to package for, instead of every platform this machine can build. Only used
     * by {@link DesktopCliCommand.Build}.
     */
    platform: OperatingSystem | undefined;
    /** The game's package directory, which every path in the config is relative to. */
    projectDirPath: string;
}>) {
    await desktopCliCommands[command]({
        config: await loadConfig({
            configPath: resolve(projectDirPath, configPath),
            configShape: desktopConfigShape,
        }),
        platform,
        projectDirPath,
    });
}
