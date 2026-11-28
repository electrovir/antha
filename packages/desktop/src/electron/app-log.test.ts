import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {mkdir, mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {type AppLogEntry, AppLogLevel, AppLogSource, createAppLog} from './app-log.js';

const notCommittedDirPath = resolve(import.meta.dirname, '..', '..', '..', '..', '.not-committed');

async function withLogDir(callback: (logDirPath: string) => Promise<void>) {
    await mkdir(notCommittedDirPath, {
        recursive: true,
    });
    const tempDirPath = await mkdtemp(join(notCommittedDirPath, 'app-log-'));

    try {
        await callback(join(tempDirPath, 'logs'));
    } finally {
        await rm(tempDirPath, {
            force: true,
            recursive: true,
        });
    }
}

describe(createAppLog.name, () => {
    it('appends leveled, timestamped lines', async () => {
        await withLogDir(async (logDirPath) => {
            const appLog = createAppLog({
                logFilePath: join(logDirPath, 'game.log'),
                maxSize: {
                    megabytes: 1,
                },
            });
            appLog.write({
                level: AppLogLevel.Info,
                source: AppLogSource.Desktop,
                message: 'Started.',
            });
            appLog.write({
                level: AppLogLevel.Error,
                source: AppLogSource.MainProcess,
                message: 'Crashed',
                error: 'out of memory',
            });

            assert.deepEquals(
                (await readFile(appLog.logFilePath, 'utf8'))
                    .split('\n')
                    .map((line) => line.replace(/^\S+ /, '')),
                [
                    '[info] Started.',
                    '[error] Crashed: out of memory',
                    '',
                ],
            );
        });
    });
    it('moves an oversized log aside before appending', async () => {
        await withLogDir(async (logDirPath) => {
            const logFilePath = join(logDirPath, 'game.log');
            await mkdir(logDirPath);
            await writeFile(logFilePath, 'previous run\n');
            createAppLog({
                logFilePath,
                maxSize: {
                    bytes: 4,
                },
            }).write({
                level: AppLogLevel.Info,
                source: AppLogSource.Desktop,
                message: 'Started.',
            });

            assert.deepEquals(
                {
                    files: (await readdir(logDirPath)).toSorted(),
                    oldLog: await readFile(join(logDirPath, 'game.old.log'), 'utf8'),
                },
                {
                    files: [
                        'game.log',
                        'game.old.log',
                    ],
                    oldLog: 'previous run\n',
                },
            );
        });
    });
    it('passes entries to onLog and logs its failures instead of throwing', async () => {
        await withLogDir(async (logDirPath) => {
            const receivedEntries: AppLogEntry[] = [];
            const appLog = createAppLog({
                logFilePath: join(logDirPath, 'game.log'),
                maxSize: {
                    megabytes: 1,
                },
                onLog(entry) {
                    receivedEntries.push(entry);
                    throw new Error('Handler broke.');
                },
            });
            const entry: AppLogEntry = {
                level: AppLogLevel.Warning,
                source: AppLogSource.GamePage,
                message: 'The game page stopped responding.',
            };
            appLog.write(entry);

            assert.deepEquals(
                {
                    receivedEntries,
                    lines: (await readFile(appLog.logFilePath, 'utf8'))
                        .split('\n')
                        /** Drops the handler error's stack trace lines. */
                        .filter((line) => /^\S+ \[/.test(line))
                        .map((line) => line.replace(/^\S+ /, '')),
                },
                {
                    receivedEntries: [
                        entry,
                    ],
                    lines: [
                        '[warning] The game page stopped responding.',
                        '[error] The log handler failed: Error: Handler broke.',
                    ],
                },
            );
        });
    });
});
