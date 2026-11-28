import {assert} from '@augment-vir/assert';
import {logColors} from '@augment-vir/common';
import {OperatingSystem} from '@augment-vir/node';
import {describe, it} from '@augment-vir/test';
import {resolve} from 'node:path';
import {
    DesktopCliCommand,
    formatBuildResults,
    reportBuildResults,
    runDesktopCli,
} from './desktop-cli.js';

describe(runDesktopCli.name, () => {
    it('runs the command with the loaded config', async () => {
        await Promise.all(
            [
                undefined,
                OperatingSystem.Linux,
            ].map(async (platform) => {
                await assert.throws(
                    runDesktopCli({
                        command: DesktopCliCommand.Build,
                        configPath: 'test-files/missing-build.config.ts',
                        platform,
                        projectDirPath: resolve(import.meta.dirname, '..', '..'),
                    }),
                    {
                        matchMessage: `No index.html found in '${resolve(import.meta.dirname, '..', '..', 'test-files', 'web', 'sprites')}'.`,
                    },
                );
            }),
        );
    });
});

describe(reportBuildResults.name, () => {
    it('throws only when no platform was built', () => {
        assert.doesNotThrow(() => {
            reportBuildResults([
                {
                    platform: OperatingSystem.Linux,
                    outputPaths: [
                        'dist-desktop/my-game.tar.gz',
                    ],
                },
                {
                    platform: OperatingSystem.Mac,
                    outputPaths: undefined,
                },
            ]);
        });
        assert.throws(
            () => {
                reportBuildResults([
                    {
                        platform: OperatingSystem.Mac,
                        outputPaths: undefined,
                    },
                ]);
            },
            {
                matchMessage: 'This machine cannot build any of the requested platforms.',
            },
        );
    });
});

describe(formatBuildResults.name, () => {
    it('lists built and unsupported platforms', () => {
        assert.strictEquals(
            formatBuildResults({
                buildResults: [
                    {
                        platform: OperatingSystem.Linux,
                        outputPaths: [
                            'dist-desktop/my-game.tar.gz',
                        ],
                    },
                    {
                        platform: OperatingSystem.Mac,
                        outputPaths: undefined,
                    },
                ],
                hostOperatingSystem: OperatingSystem.Linux,
            }),
            [
                `${logColors.success}Linux${logColors.reset}: dist-desktop/my-game.tar.gz`,
                `${logColors.error}macOS${logColors.reset}: not supported on Linux`,
            ].join('\n'),
        );
    });
});
