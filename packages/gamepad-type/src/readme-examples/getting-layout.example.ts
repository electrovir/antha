import {InputDeviceHandler} from 'input-device-handler';
import {GamepadMatcher} from '../index.js';

const gamepadMatcher = new GamepadMatcher();

// using window.navigator directly
{
    const maybeLayout = gamepadMatcher.findLayout(window.navigator.getGamepads()[0]?.id);

    maybeLayout?.inputMappings;
}

// using InputDeviceHandler
{
    const deviceHandler = new InputDeviceHandler();

    const maybeLayout = gamepadMatcher.findLayout(deviceHandler.readAllDevices()[0]);

    maybeLayout?.inputMappings;
}
