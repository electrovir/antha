#!/usr/bin/env node

import {assertWrap} from '@augment-vir/assert';
import {getObjectTypedKeys} from '@augment-vir/common';
import {OperatingSystem, readPackageJson} from '@augment-vir/node';
import {parseArgs} from 'cli-vir';
import {join, resolve} from 'node:path';
import {DesktopCliCommand, runDesktopCli} from './desktop-cli.js';

const packageDirPath = resolve(import.meta.dirname, '..', '..');
const binName = assertWrap.isTruthy(
    getObjectTypedKeys(
        assertWrap.isObject(
            (await readPackageJson(packageDirPath)).bin,
            'Bin definition is not an object.',
        ),
    )[0],
    'Failed to find bin name.',
);

const args = parseArgs(
    process.argv,
    {
        command: {
            position: 0,
            required: true,
            type: DesktopCliCommand,
            description: `'${DesktopCliCommand.Dev}' opens the game in a desktop window. '${DesktopCliCommand.Build}' packages it.`,
        },
        configPath: {
            position: 1,
            required: true,
            description:
                'Path to a config file (can be JS, TS, JSON, YAML, or TOML) whose default export matches desktopConfigShape.',
        },
        platform: {
            flag: {
                valueRequirement: 'required',
            },
            type: OperatingSystem,
            description: `The one platform '${DesktopCliCommand.Build}' packages for. Without it, '${DesktopCliCommand.Build}' packages for every platform this machine can build.`,
        },
    },
    {
        binName,
        importMeta: import.meta,
        packageJsonPath: join(packageDirPath, 'package.json'),
    },
);

await runDesktopCli({
    command: args.command,
    configPath: args.configPath,
    platform: args.platform || undefined,
    projectDirPath: process.cwd(),
});
