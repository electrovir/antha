import {InputDeviceHandler} from 'input-device-handler';
import {GamepadMatcher} from '../index.js';

const gamepadMatcher = new GamepadMatcher();

// using window.navigator directly
{
    const {gamepadBrand, gamepadModel, gamepadModelDescription} = gamepadMatcher.findModel(
        window.navigator.getGamepads()[0]?.id,
    );
}

// using InputDeviceHandler
{
    const deviceHandler = new InputDeviceHandler();

    const {gamepadBrand, gamepadModel, gamepadModelDescription} = gamepadMatcher.findModel(
        deviceHandler.readAllDevices()[0],
    );
}
