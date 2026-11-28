import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {execFile} from 'node:child_process';
import {chmod, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {AppCliCommand} from '../app-cli/app-cli.js';
import {withScratchDir} from '../test-util/with-scratch-dir.js';
import {buildLauncherScript} from './build-launcher-script.js';
import {launcherPathEnvKey} from './launcher-path-env-key.js';

/** Runs the launcher next to a fake Electron binary that echoes how it was called. */
async function runLauncher(args: ReadonlyArray<string>) {
    return await withScratchDir('launcher-', async (appDirPath) => {
        await writeFile(
            join(appDirPath, 'game-electron'),
            `#!/bin/sh\necho "node mode: \${ELECTRON_RUN_AS_NODE:-off}; launcher: $${launcherPathEnvKey}; args: $*"\n`,
        );
        await writeFile(
            join(appDirPath, 'game'),
            buildLauncherScript({
                appCliRelativePath: 'resources/cli.mjs',
                electronBinaryName: 'game-electron',
            }),
        );
        await chmod(join(appDirPath, 'game-electron'), 0o755);
        await chmod(join(appDirPath, 'game'), 0o755);

        const {stdout} = await promisify(execFile)(join(appDirPath, 'game'), args);

        return stdout.trim().replaceAll(appDirPath, '<app>');
    });
}

describe(buildLauncherScript.name, () => {
    it('starts the game for normal args', async () => {
        assert.strictEquals(
            await runLauncher([
                '--no-sandbox',
            ]),
            'node mode: off; launcher: <app>/game; args: --no-sandbox',
        );
    });
    it('runs CLI commands in Node mode', async () => {
        assert.strictEquals(
            await runLauncher([
                '--no-sandbox',
                AppCliCommand.AddToSteam,
            ]),
            `node mode: 1; launcher: <app>/game; args: <app>/resources/cli.mjs --no-sandbox ${AppCliCommand.AddToSteam}`,
        );
    });
});
