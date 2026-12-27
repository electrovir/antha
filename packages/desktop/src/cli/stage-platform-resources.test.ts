// cspell:words koffi
import {assert} from '@augment-vir/assert';
import {type SelectFrom} from '@augment-vir/common';
import {OperatingSystem} from '@augment-vir/node';
import {describe, it} from '@augment-vir/test';
import {mkdir, readdir, writeFile} from 'node:fs/promises';
import {dirname, join, sep} from 'node:path';
import {withScratchDir} from '../test-util/with-scratch-dir.js';
import {stagePlatformResources} from './stage-platform-resources.js';

async function listStagedFiles({
    operatingSystem,
    projectDirPath,
    steamworks,
}: Readonly<
    SelectFrom<
        Parameters<typeof stagePlatformResources>[0],
        {operatingSystem: true; projectDirPath: true}
    > &
        Parameters<typeof stagePlatformResources>[0]['config']
>) {
    const resourcesDirPath = join(projectDirPath, 'staged');
    await stagePlatformResources({
        config: {
            steamworks,
        },
        operatingSystem,
        projectDirPath,
        resourcesDirPath,
    });

    return (
        await readdir(resourcesDirPath, {
            recursive: true,
        })
    )
        .filter((path) => path.includes('.'))
        .map((path) => path.replaceAll(sep, '/'))
        .toSorted();
}

describe(stagePlatformResources.name, () => {
    it('stages a koffi module for each Linux architecture', async () => {
        await withScratchDir('platform-resources-', async (projectDirPath) => {
            assert.deepEquals(
                await listStagedFiles({
                    operatingSystem: OperatingSystem.Linux,
                    projectDirPath,
                }),
                [
                    'koffi/linux_arm64/koffi.node',
                    'koffi/linux_x64/koffi.node',
                ],
            );
        });
    });
    it('stages nothing for a platform that needs nothing', async () => {
        await withScratchDir('platform-resources-', async (projectDirPath) => {
            assert.deepEquals(
                await listStagedFiles({
                    operatingSystem: OperatingSystem.Mac,
                    projectDirPath,
                }),
                [],
            );
        });
    });
    it("stages Valve's library only where Valve ships one", async () => {
        await withScratchDir('platform-resources-', async (projectDirPath) => {
            const libraryPath = join(
                projectDirPath,
                'sdk',
                'redistributable_bin',
                'win64',
                'steam_api64.dll',
            );
            await mkdir(dirname(libraryPath), {
                recursive: true,
            });
            await writeFile(libraryPath, '');

            assert.deepEquals(
                await listStagedFiles({
                    operatingSystem: OperatingSystem.Windows,
                    projectDirPath,
                    steamworks: {
                        appId: 480,
                        sdkDirPath: 'sdk',
                    },
                }),
                [
                    'koffi/win32_x64/koffi.node',
                    'steamworks/win64/steam_api64.dll',
                ],
            );
        });
    });
    it('rejects a missing Steamworks SDK', async () => {
        await withScratchDir('platform-resources-', async (projectDirPath) => {
            await assert.throws(
                listStagedFiles({
                    operatingSystem: OperatingSystem.Mac,
                    projectDirPath,
                    steamworks: {
                        appId: 480,
                        sdkDirPath: 'sdk',
                    },
                }),
                {
                    matchMessage: 'No Steam library found at',
                },
            );
        });
    });
});
