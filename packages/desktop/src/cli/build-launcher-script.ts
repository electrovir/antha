// cspell:word esac
import {getEnumValues} from '@augment-vir/common';
import {AppCliCommand} from '../app-cli/app-cli.js';
import {electronNodeModeEnvKey} from '../electron/electron-node-mode-env-key.js';
import {launcherPathEnvKey} from './launcher-path-env-key.js';

/**
 * Builds the shell script that replaces a packaged Linux app's executable. It runs
 * {@link AppCliCommand} args through the CLI script in Electron's Node mode, which needs no display
 * (Electron's normal startup exits without one, before any app code runs). Any other args start the
 * game.
 *
 * @category Internal
 */
export function buildLauncherScript({
    appCliRelativePath,
    electronBinaryName,
}: Readonly<{
    /** Relative to the executable's directory. */
    appCliRelativePath: string;
    /** The renamed Electron executable, in the same directory as the launcher. */
    electronBinaryName: string;
}>) {
    /** The shebang must be the file's first bytes. */
    return `#!/bin/sh
        export ${launcherPathEnvKey}="$(readlink -f "$0")"
        dir="$(dirname "$${launcherPathEnvKey}")"
        for arg in "$@"; do
            case "$arg" in
                ${getEnumValues(AppCliCommand).join('|')})
                    ${electronNodeModeEnvKey}=1 exec "$dir/${electronBinaryName}" "$dir/${appCliRelativePath}" "$@"
                    ;;
            esac
        done
        exec "$dir/${electronBinaryName}" "$@"
    `;
}
