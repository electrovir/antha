import {assert} from '@augment-vir/assert';
import {OperatingSystem} from '@augment-vir/node';
import {describe, it} from '@augment-vir/test';
import {mkdir, mkdtemp, readdir, rm} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {type SteamClient, steamClients} from '../steam/steam-client.js';
import {SteamImage} from '../steam/steam-image.js';
import {AppCliCommand, runAppCli} from './app-cli.js';

const packageDirPath = resolve(import.meta.dirname, '..', '..');
const notCommittedDirPath = resolve(packageDirPath, '..', '..', '.not-committed');
const scriptFilePath = join(packageDirPath, 'test-files', 'cli.mjs');

const cliInput = {
    args: [
        '/tmp/electron',
        scriptFilePath,
        '--no-sandbox',
        AppCliCommand.AddToSteam,
    ],
    importMeta: {
        filename: scriptFilePath,
    },
    launcherPath: '/home/deck/Games/My Game/my-game',
    productName: 'My Game',
    scriptDirPath: join(packageDirPath, 'test-files'),
    steamImagePaths: {
        [SteamImage.Cover]: 'web/sprites/player.png',
    },
    /** Never touch a Steam client running on the machine the tests run on. */
    steamClient: {
        findDirPath: steamClients[OperatingSystem.Linux].findDirPath,
        findRunningProcessId() {
            return Promise.resolve(undefined);
        },
        close() {
            throw new Error('No Steam is running in these tests.');
        },
    } satisfies SteamClient,
};

async function withSteamHome(callback: (homeDirPath: string) => Promise<void>) {
    await mkdir(notCommittedDirPath, {
        recursive: true,
    });
    const homeDirPath = await mkdtemp(join(notCommittedDirPath, 'app-cli-home-'));

    try {
        await mkdir(join(homeDirPath, '.local', 'share', 'Steam', 'userdata', '12345'), {
            recursive: true,
        });
        await callback(homeDirPath);
    } finally {
        await rm(homeDirPath, {
            force: true,
            recursive: true,
        });
    }
}

describe(runAppCli.name, () => {
    it('adds the game to Steam', async () => {
        await withSteamHome(async (homeDirPath) => {
            const message = await runAppCli({
                ...cliInput,
                homeDirPath,
            });

            assert.deepEquals(
                {
                    message,
                    gridFileCount: (
                        await readdir(
                            join(
                                homeDirPath,
                                '.local',
                                'share',
                                'Steam',
                                'userdata',
                                '12345',
                                'config',
                                'grid',
                            ),
                        )
                    ).length,
                },
                {
                    message: "Added 'My Game' to Steam with 1 image.",
                    gridFileCount: 2,
                },
            );
        });
    });
    it('reports a game already in Steam', async () => {
        await withSteamHome(async (homeDirPath) => {
            await runAppCli({
                ...cliInput,
                homeDirPath,
            });

            assert.strictEquals(
                await runAppCli({
                    ...cliInput,
                    steamImagePaths: undefined,
                    homeDirPath,
                }),
                "'My Game' was already in Steam with 0 images.",
            );
        });
    });
    it('requires the launcher', async () => {
        await withSteamHome(async (homeDirPath) => {
            await assert.throws(
                runAppCli({
                    ...cliInput,
                    launcherPath: undefined,
                    homeDirPath,
                }),
                {
                    matchMessage: "only works through the packaged app's launcher",
                },
            );
        });
    });
});
