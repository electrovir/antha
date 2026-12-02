// cspell:words ifrunning valvesoftware
import {assert} from '@augment-vir/assert';
import {OperatingSystem} from '@augment-vir/node';
import {describe, it} from '@augment-vir/test';
import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {withScratchDir} from '../test-util/with-scratch-dir.js';
import {createLinuxSteamCommand, steamClients} from './steam-client.js';

describe(createLinuxSteamCommand.name, () => {
    it('runs Flatpak Steam through flatpak and any other Steam through steam.sh', () => {
        const steamDirPath = join('home', 'deck', '.steam', 'steam');

        assert.deepEquals(
            [
                true,
                false,
            ].map((isFlatpak) => {
                return createLinuxSteamCommand({
                    args: [
                        '-ifrunning',
                    ],
                    isFlatpak,
                    steamDirPath,
                });
            }),
            [
                {
                    command: 'flatpak',
                    args: [
                        'run',
                        'com.valvesoftware.Steam',
                        '-ifrunning',
                    ],
                },
                {
                    command: join(steamDirPath, 'steam.sh'),
                    args: [
                        '-ifrunning',
                    ],
                },
            ],
        );
    });
});

describe('Linux steamClients', () => {
    it('finds SteamOS Steam', async () => {
        await withScratchDir('steam-client-', async (homeDirPath) => {
            const steamDirPath = join(homeDirPath, '.local', 'share', 'Steam');
            const withoutSteam = await steamClients[OperatingSystem.Linux].findDirPath(homeDirPath);
            await mkdir(join(steamDirPath, 'userdata'), {
                recursive: true,
            });

            assert.deepEquals(
                {
                    withoutSteam,
                    withSteam: await steamClients[OperatingSystem.Linux].findDirPath(homeDirPath),
                },
                {
                    withoutSteam: undefined,
                    withSteam: steamDirPath,
                },
            );
        });
    });
    it('finds the recorded Steam process only while it exists', async () => {
        await withScratchDir('steam-client-', async (homeDirPath) => {
            const pidFilePath = join(homeDirPath, '.steam', 'steam.pid');
            const withoutPidFile = await steamClients[OperatingSystem.Linux].findRunningProcessId({
                homeDirPath,
                steamDirPath: join(homeDirPath, '.steam', 'steam'),
            });
            await mkdir(join(homeDirPath, '.steam'));
            await writeFile(pidFilePath, '99999999\n');
            const withDeadProcess = await steamClients[OperatingSystem.Linux].findRunningProcessId({
                homeDirPath,
                steamDirPath: join(homeDirPath, '.steam', 'steam'),
            });
            /** Process 1 always exists and belongs to root. */
            await writeFile(pidFilePath, '1');
            const withOtherUsersProcess = await steamClients[
                OperatingSystem.Linux
            ].findRunningProcessId({
                homeDirPath,
                steamDirPath: join(homeDirPath, '.steam', 'steam'),
            });

            assert.deepEquals(
                {
                    withoutPidFile,
                    withDeadProcess,
                    withOtherUsersProcess,
                },
                {
                    withoutPidFile: undefined,
                    withDeadProcess: undefined,
                    withOtherUsersProcess: 1,
                },
            );
        });
    });
    it('finds Flatpak Steam only through Flatpak', async () => {
        await withScratchDir('steam-client-', async (homeDirPath) => {
            await mkdir(join(homeDirPath, '.steam'));
            /** Flatpak Steam's own pid file sits in its sandbox, so this host pid file is ignored. */
            await writeFile(join(homeDirPath, '.steam', 'steam.pid'), '1');

            assert.isUndefined(
                await steamClients[OperatingSystem.Linux].findRunningProcessId({
                    homeDirPath,
                    steamDirPath: join(
                        homeDirPath,
                        '.var',
                        'app',
                        'com.valvesoftware.Steam',
                        '.local',
                        'share',
                        'Steam',
                    ),
                }),
            );
        });
    });
});

describe('macOS steamClients', () => {
    it('finds macOS Steam', async () => {
        await withScratchDir('steam-client-', async (homeDirPath) => {
            const steamDirPath = join(homeDirPath, 'Library', 'Application Support', 'Steam');
            const withoutSteam = await steamClients[OperatingSystem.Mac].findDirPath(homeDirPath);
            await mkdir(join(steamDirPath, 'userdata'), {
                recursive: true,
            });

            assert.deepEquals(
                {
                    withoutSteam,
                    withSteam: await steamClients[OperatingSystem.Mac].findDirPath(homeDirPath),
                },
                {
                    withoutSteam: undefined,
                    withSteam: steamDirPath,
                },
            );
        });
    });
});
