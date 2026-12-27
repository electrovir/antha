import {loadConfig} from 'config-vir';
import {atLeastOneDurationShape} from 'date-vir';
import {intersectShape, nullableShape} from 'object-shape-tester';
import {startMultiplayerServerOptionsShape} from '../start-server.js';

/**
 * Shape definition for {@link MultiplayerServerCliConfig}.
 *
 * @category Internal
 */
const multiplayerServerCliConfigShape = intersectShape(startMultiplayerServerOptionsShape, {
    /**
     * How often to reload the config file.
     *
     * @default `{minutes: 5}`
     */
    configReloadInterval: nullableShape(atLeastOneDurationShape()),
});

/**
 * Config for the CLI.
 *
 * @category CLI
 */
export type MultiplayerServerCliConfig = typeof multiplayerServerCliConfigShape.runtimeType;

/**
 * Loads and validates the CLI's config file.
 *
 * @category Internal
 */
export async function loadServerCliConfig(configFilePath: string) {
    return await loadConfig({
        configPath: configFilePath,
        configShape: multiplayerServerCliConfigShape,
    });
}
