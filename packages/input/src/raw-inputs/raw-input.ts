import {InputDirection} from '@antha/gamepad-type';
import {mapObjectValuesSync, selectFrom, type SelectFrom} from '@augment-vir/common';
import {type Duration, type DurationUnit} from 'date-vir';
import {
    type AllDevices,
    type InputDevice,
    type InputDeviceKey,
    type InputValueWrapper,
    type NonGamepadInputDeviceKey,
} from 'input-device-handler';

export {InputDirection} from '@antha/gamepad-type';

/**
 * Calculate the {@link InputDirection} value of an input value.
 *
 * @category Internal
 */
export function calculateInputDirection(inputValue: number): InputDirection {
    if (inputValue === 0) {
        return InputDirection.Flat;
    } else if (inputValue < 0) {
        return InputDirection.Negative;
    } else {
        return InputDirection.Positive;
    }
}

/**
 * An individual raw input. Used in `createAnthaReadRawInputMod` and {@link RawInputs}.
 *
 * @category Internal
 */
export type RawInput = Omit<InputValueWrapper<InputDeviceKey, any>, 'details'> & {
    /** An identifier set by a game when it claims this input. */
    consumedBy: string | undefined;
    /** True when this input belongs to a different raw input consumer. */
    isIgnoredByConsumer: boolean;
    mapped: SelectFrom<
        InputValueWrapper<InputDeviceKey, any>,
        {
            /**
             * `deviceName` is mapped by `gamepadMatcher`'s model map. If no mapping exists, this
             * will always be set to the original `deviceName`.
             */
            deviceName: true;
            /**
             * `deviceKey` is mapped by `gamepadMatcher`'s layouts. If no mapping exists, this will
             * always be set to the original `inputName`.
             */
            inputName: true;
        }
    > & {
        /** This will only be populated for gamepad devices. */
        gamepadBrand: undefined | string;
    };

    /** The raw input's direction. */
    direction: InputDirection;
    /**
     * How long this input has been held down in the current direction. For mouse position axes, how
     * long the mouse has stayed at its current position.
     */
    duration: Duration<DurationUnit.Milliseconds>;
};

/**
 * A value for any number of devices, keyed by `InputDeviceKey`. Gamepad keys are numbers in
 * TypeScript, but they come back as numeric strings from `Object.keys` and friends, so compare a
 * device's `deviceKey` property rather than an iterated key.
 *
 * @category Internal
 */
export type InputDeviceKeyMap<Value> = Partial<Record<NonGamepadInputDeviceKey, Value>> &
    Record<number, Value>;

/**
 * All raw inputs for all devices. Used in `createAnthaReadRawInputMod` and
 * `AnthaReadRawInputModState`.
 *
 * @category Internal
 */
export type RawInputs = InputDeviceKeyMap<{[InputName in string]: RawInput}>;

/**
 * The `InputDevice` fields kept in a {@link SimpleInputDevice}.
 *
 * @category Internal
 */
export type SimpleInputDeviceSelection = {
    deviceKey: true;
    deviceName: true;
    deviceType: true;
};

/**
 * An input device object. A simpler version of `InputDevice` from the [`input-device-handler`
 * package](https://www.npmjs.com/package/input-device-handler). Used in
 * `createAnthaReadRawInputMod` and {@link SimpleInputDevicesMap}.
 *
 * @category Internal
 */
export type SimpleInputDevice = SelectFrom<InputDevice, SimpleInputDeviceSelection>;

/**
 * A collection of all current simple input devices. Used in `createAnthaReadRawInputMod` and
 * `AnthaReadRawInputModState`.
 *
 * @category Internal
 */
export type SimpleInputDevicesMap = InputDeviceKeyMap<SimpleInputDevice>;

/**
 * Maps `AllDevices` to {@link SimpleInputDevicesMap}.
 *
 * @category Internal
 */
export function mapToSimpleDevicesMap(
    currentDevices: SelectFrom<
        AllDevices,
        {
            [Key in InputDeviceKey]?: SimpleInputDeviceSelection;
        }
    >,
): SimpleInputDevicesMap {
    return mapObjectValuesSync(currentDevices, (deviceKey, device): SimpleInputDevice => {
        return selectFrom<InputDevice, SimpleInputDeviceSelection>(device, {
            deviceKey: true,
            deviceName: true,
            deviceType: true,
        });
    });
}
