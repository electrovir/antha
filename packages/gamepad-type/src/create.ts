import {type SelectFrom} from '@augment-vir/common';
import {type GamepadDevice} from 'input-device-handler';
import {type GamepadLayout} from './gamepad-layout.js';
import {GamepadMatcher} from './gamepad-matcher.js';
import {getSystemVersions} from './system-versions.js';

/**
 * Creates an empty layout as a starting point for building a new one. Includes the correct system
 * versions already.
 *
 * @category Util
 */
export function createEmptyGamepadLayout(
    gamepad: Readonly<SelectFrom<GamepadDevice, {deviceName: true}>>,
    gamepadMatcher: GamepadMatcher = new GamepadMatcher(),
): GamepadLayout {
    const {gamepadModel} = gamepadMatcher.findModel(gamepad);

    return {
        inputMappings: {},
        gamepadModels: gamepadModel ? [gamepadModel] : [],
        systemVersions: [getSystemVersions()],
        notes: undefined,
    };
}
