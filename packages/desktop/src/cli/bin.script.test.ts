import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DesktopCliCommand} from './desktop-cli.js';

const packageDirPath = resolve(import.meta.dirname, '..', '..');

describe('antha-desktop CLI', () => {
    it('runs a command from its args', async () => {
        const cliProcess = spawn(
            process.execPath,
            [
                fileURLToPath(import.meta.resolve('tsx/cli')),
                resolve(packageDirPath, 'src/cli/bin.script.ts'),
                DesktopCliCommand.Build,
                'test-files/missing-build.config.ts',
            ],
            {
                cwd: packageDirPath,
            },
        );
        const outputChunks: string[] = [];
        cliProcess.stderr.on('data', (chunk) => outputChunks.push(String(chunk)));
        const [exitCode] = await once(cliProcess, 'exit');

        assert.deepEquals(
            {
                exitCode,
                hasError: outputChunks.join('').includes('Build the game before packaging it.'),
            },
            {
                exitCode: 1,
                hasError: true,
            },
        );
    });
});
