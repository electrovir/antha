import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {readdir, readFile, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {withScratchDir} from '../test-util/with-scratch-dir.js';
import {type AppLogEntry, AppLogLevel, AppLogSource, createAppLog, toErrorText} from './app-log.js';

describe(createAppLog.name, () => {
    it('appends leveled, timestamped lines', async () => {
        await withScratchDir('app-log-', async (logDirPath) => {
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
        await withScratchDir('app-log-', async (logDirPath) => {
            const logFilePath = join(logDirPath, 'game.log');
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
        await withScratchDir('app-log-', async (logDirPath) => {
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
    it('still passes entries to onLog when the log file cannot be written', async () => {
        await withScratchDir('app-log-', async (logDirPath) => {
            const receivedEntries: AppLogEntry[] = [];
            const appLog = createAppLog({
                logFilePath: join(logDirPath, 'game.log'),
                maxSize: {
                    megabytes: 1,
                },
                onLog(entry) {
                    receivedEntries.push(entry);
                },
            });
            await rm(logDirPath, {
                force: true,
                recursive: true,
            });
            const entry: AppLogEntry = {
                level: AppLogLevel.Error,
                source: AppLogSource.MainProcess,
                message: 'Crashed',
                error: 'not an Error instance',
            };
            appLog.write(entry);

            assert.deepEquals(receivedEntries, [
                entry,
            ]);
        });
    });
});

describe(toErrorText.name, () => {
    it('falls back to the message of an error without a stack', () => {
        const error = new Error('Broken.');
        error.stack = '';

        assert.strictEquals(toErrorText(error), 'Broken.');
    });
});
