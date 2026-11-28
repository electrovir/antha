import {assert} from '@augment-vir/assert';
import {logColors} from '@augment-vir/common';
import {OperatingSystem} from '@augment-vir/node';
import {describe, it} from '@augment-vir/test';
import {resolve} from 'node:path';
import {DesktopCliCommand, formatBuildResults, runDesktopCli} from './desktop-cli.js';

describe(runDesktopCli.name, () => {
    it('runs the command with the loaded config', async () => {
        await assert.throws(
            runDesktopCli({
                command: DesktopCliCommand.Build,
                configPath: 'test-files/missing-build.config.ts',
                platform: undefined,
                projectDirPath: resolve(import.meta.dirname, '..', '..'),
            }),
            {
                matchMessage: `No index.html found in '${resolve(import.meta.dirname, '..', '..', 'test-files', 'web', 'sprites')}'.`,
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
