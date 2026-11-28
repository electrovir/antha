import {assert} from '@augment-vir/assert';
import {OperatingSystem} from '@augment-vir/node';
import {describe, it} from '@augment-vir/test';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {steamClients} from './steam-client.js';

const notCommittedDirPath = resolve(import.meta.dirname, '..', '..', '..', '..', '.not-committed');

async function withHomeDir(callback: (homeDirPath: string) => Promise<void>) {
    await mkdir(notCommittedDirPath, {
        recursive: true,
    });
    const homeDirPath = await mkdtemp(join(notCommittedDirPath, 'steam-client-'));

    try {
        await callback(homeDirPath);
    } finally {
        await rm(homeDirPath, {
            force: true,
            recursive: true,
        });
    }
}

describe('Linux steamClients', () => {
    it('finds SteamOS Steam', async () => {
        await withHomeDir(async (homeDirPath) => {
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
        await withHomeDir(async (homeDirPath) => {
            const pidFilePath = join(homeDirPath, '.steam', 'steam.pid');
            const withoutPidFile =
                await steamClients[OperatingSystem.Linux].findRunningProcessId(homeDirPath);
            await mkdir(join(homeDirPath, '.steam'));
            await writeFile(pidFilePath, '99999999\n');
            const withDeadProcess =
                await steamClients[OperatingSystem.Linux].findRunningProcessId(homeDirPath);
            /** Process 1 always exists and belongs to root. */
            await writeFile(pidFilePath, '1');
            const withOtherUsersProcess =
                await steamClients[OperatingSystem.Linux].findRunningProcessId(homeDirPath);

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
});

describe('macOS steamClients', () => {
    it('finds macOS Steam', async () => {
        await withHomeDir(async (homeDirPath) => {
            const steamDirPath = join(homeDirPath, 'Library', 'Application Support', 'Steam');
            await mkdir(join(steamDirPath, 'userdata'), {
                recursive: true,
            });

            assert.strictEquals(
                await steamClients[OperatingSystem.Mac].findDirPath(homeDirPath),
                steamDirPath,
            );
        });
    });
});
