// cspell:words gameprocess loginusers webhelper
import {assert} from '@augment-vir/assert';
import {OperatingSystem} from '@augment-vir/node';
import {describe, it} from '@augment-vir/test';
import {mkdir, readdir, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {type SteamClient, steamClients} from '../steam/steam-client.js';
import {SteamImage} from '../steam/steam-image.js';
import {withScratchDir} from '../test-util/with-scratch-dir.js';
import {AppCliCommand, runAppCli} from './app-cli.js';

const packageDirPath = resolve(import.meta.dirname, '..', '..');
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
        launchGame() {
            throw new Error('No Steam is running in these tests.');
        },
    } satisfies SteamClient,
};

async function withSteamHome(callback: (homeDirPath: string) => Promise<void>) {
    await withScratchDir('app-cli-home-', async (homeDirPath) => {
        await mkdir(join(homeDirPath, '.local', 'share', 'Steam', 'userdata', '12345'), {
            recursive: true,
        });
        await callback(homeDirPath);
    });
}

describe(runAppCli.name, () => {
    it('adds the game to Steam', async () => {
        await withSteamHome(async (homeDirPath) => {
            await mkdir(join(homeDirPath, '.local', 'share', 'Steam', 'config'));
            await writeFile(
                join(homeDirPath, '.local', 'share', 'Steam', 'config', 'loginusers.vdf'),
                [
                    '"users"',
                    '{',
                    '\t"76561197960278073"',
                    '\t{',
                    '\t\t"AccountName"\t\t"racer"',
                    '\t\t"PersonaName"\t\t"The \\"Racer\\""',
                    '\t}',
                    '\t"76561197960265729"',
                    '\t{',
                    '\t\t"AccountName"\t\t"unnamed"',
                    '\t}',
                    '}',
                ].join('\n'),
            );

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
                    message: [
                        "Added 'My Game' to Steam account 'The \"Racer\"' with 1 image.",
                        "'My Game' shows in Steam's Recently played after its first launch from Steam.",
                    ].join('\n'),
                    gridFileCount: 2,
                },
            );
        });
    });
    it('reports launching the game through a restarted Steam', async () => {
        await withSteamHome(async (homeDirPath) => {
            const steamLogsDirPath = join(homeDirPath, '.local', 'share', 'Steam', 'logs');

            assert.strictEquals(
                await runAppCli({
                    ...cliInput,
                    homeDirPath,
                    steamImagePaths: undefined,
                    steamClient: {
                        ...cliInput.steamClient,
                        findRunningProcessId() {
                            return Promise.resolve(process.pid);
                        },
                        close() {
                            return Promise.resolve(async () => {
                                await mkdir(steamLogsDirPath);
                                await writeFile(
                                    join(steamLogsDirPath, 'webhelper_js.txt'),
                                    'SteamApp Init - After Login total time: 992.6 ms\n',
                                );
                            });
                        },
                        async launchGame({gameId}) {
                            await writeFile(
                                join(steamLogsDirPath, 'gameprocess_log.txt'),
                                `AppID ${gameId} adding PID 1234 as a tracked process\n`,
                            );
                        },
                    },
                }),
                [
                    "Added 'My Game' to Steam account 12345 with 0 images.",
                    "Launched 'My Game' through Steam so it shows in Recently played.",
                ].join('\n'),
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
                "'My Game' was already in Steam account 12345 with 0 images.",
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
