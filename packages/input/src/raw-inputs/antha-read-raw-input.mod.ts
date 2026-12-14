import {defineAnthaMod} from '@antha/engine';
import {GamepadMatcher, modelInputNameOverrides} from '@antha/gamepad-type';
import {assertWrap, check} from '@augment-vir/assert';
import {
    mapObject,
    type PartialWithUndefined,
    type SelectFrom,
    type SetRequired,
    type Values,
} from '@augment-vir/common';
import {html} from 'element-vir';
import {
    createAxeName,
    InputDeviceHandler,
    InputDeviceKey,
    InputDeviceType,
    type InputDeviceHandlerOptions,
} from 'input-device-handler';
import {AnthaRawInputDebug} from './antha-raw-input-debug.element.js';
import {
    calculateInputDirection,
    mapToSimpleDevicesMap,
    type RawInput,
    type RawInputs,
    type SimpleInputDevicesMap,
} from './raw-input.js';

/**
 * Options for {@link createAnthaReadRawInputMod}.
 *
 * @category Internal
 */
export type AnthaReadRawInputModOptions = PartialWithUndefined<{
    /**
     * A device handler to insert into the game state. If not provided, the mod will create a device
     * handler on its own.
     */
    deviceHandler: AnthaReadRawInputModState['deviceHandler'];
    /**
     * Used only when constructing an internal deviceHandler, which only happens if `deviceHandler`
     * is not provided in these options.
     */
    deviceHandlerOptions: Omit<InputDeviceHandlerOptions, 'startLoopImmediately'>;
    debugRawInputs: AnthaReadRawInputModState['debugRawInputs'];
    startRawInputConsumer: AnthaReadRawInputModState['rawInputConsumer'];
}>;

/**
 * All state used by and set by `createAnthaReadRawInputMod`.
 *
 * @category Internal
 */
export type AnthaReadRawInputModState = {
    deviceHandler: InputDeviceHandler;
    rawInputs: RawInputs;
    /** Identifies the part of the game that owns newly started raw inputs. */
    rawInputConsumer: string | undefined;
    currentInputDevices: SimpleInputDevicesMap;
    /**
     * Maps each gamepad to its model, brand, and layout. Read it with {@link readGamepadMatcher},
     * and change its model map through its `updateModelMap` method.
     */
    gamepadMatcher: GamepadMatcher;
    /** If set to true, raw inputs are printed on the screen. */
    debugRawInputs: boolean;
};

/**
 * A pre-built mod that reads all current devices and device inputs and sets both on the state.
 *
 * @category Pre-Built Mods
 */
export function createAnthaReadRawInputMod(options: Readonly<AnthaReadRawInputModOptions> = {}) {
    return defineAnthaMod<AnthaReadRawInputModState>({
        modName: 'antha-read-raw-input',
        initState: {
            debugRawInputs: !!options.debugRawInputs,
            rawInputConsumer: options.startRawInputConsumer,
        },
        execute({state, msSinceLastExecute}) {
            if (!state.deviceHandler) {
                state.deviceHandler =
                    options.deviceHandler ||
                    new InputDeviceHandler({
                        ...options.deviceHandlerOptions,
                        startLoopImmediately: false,
                    });
            }

            const {currentDevices, rawInputs} = readRawInputs(
                {
                    ...state,
                    deviceHandler: assertWrap.isDefined(state.deviceHandler),
                    gamepadMatcher: readGamepadMatcher(state),
                },
                {
                    msSinceLastExecute,
                },
            );
            state.rawInputs = rawInputs;
            state.currentInputDevices = currentDevices;

            if (state.debugRawInputs) {
                return html`
                    <${AnthaRawInputDebug.assign({
                        rawInputs: state.rawInputs,
                    })}></${AnthaRawInputDebug}>
                `;
            } else {
                return undefined;
            }
        },
    });
}

/**
 * Reads the game state's `GamepadMatcher`, first adding one with gamepad-type's predefined models
 * and layouts when the state has none. Any mod can call this, in any order.
 *
 * @category Util
 */
export function readGamepadMatcher(
    state: Partial<SelectFrom<AnthaReadRawInputModState, {gamepadMatcher: true}>>,
) {
    if (!state.gamepadMatcher) {
        state.gamepadMatcher = new GamepadMatcher();
    }
    return state.gamepadMatcher;
}

/**
 * The mod returned by {@link createAnthaReadRawInputMod}.
 *
 * @category Internal
 */
export type AnthaReadRawInputMod = ReturnType<typeof createAnthaReadRawInputMod>;

const mouseAxeNames = [
    createAxeName('x'),
    createAxeName('y'),
];

/**
 * Reads raw inputs from a `InputDeviceHandler`. This is the core internals of
 * {@link createAnthaReadRawInputMod}.
 *
 * @category Internal
 */
export function readRawInputs(
    state: SetRequired<
        SelectFrom<
            Partial<AnthaReadRawInputModState>,
            {
                rawInputs: true;
                rawInputConsumer: true;
                deviceHandler: true;
                gamepadMatcher: true;
            }
        >,
        'deviceHandler' | 'gamepadMatcher'
    >,
    {
        msSinceLastExecute,
    }: Readonly<{
        msSinceLastExecute: number;
    }>,
) {
    const currentDevices = state.deviceHandler.readAllDevices();

    const rawInputs: RawInputs = mapObject(currentDevices, (deviceKey, device) => {
        const isGamepad = device.deviceType === InputDeviceType.Gamepad;
        const deviceInputs: Values<RawInputs> = {};

        Object.values(device.currentInputs).forEach((currentInput) => {
            const direction = calculateInputDirection(currentInput.inputValue);

            const potentialPreviousRawInput =
                state.rawInputs?.[deviceKey]?.[currentInput.inputName];
            /**
             * Mouse axes are never removed by `input-device-handler`, and their screen coordinates
             * rarely change direction, so any movement starts a new input.
             */
            const isMovedMouseAxe =
                deviceKey === InputDeviceKey.Mouse &&
                check.hasValue(mouseAxeNames, currentInput.inputName) &&
                potentialPreviousRawInput?.inputValue !== currentInput.inputValue;
            const previousRawInput =
                potentialPreviousRawInput?.direction === direction && !isMovedMouseAxe
                    ? potentialPreviousRawInput
                    : undefined;
            const consumedBy = previousRawInput
                ? previousRawInput.consumedBy
                : state.rawInputConsumer;

            const duration = {
                milliseconds: previousRawInput
                    ? Math.round(previousRawInput.duration.milliseconds + msSinceLastExecute)
                    : 0,
            };

            const layout = isGamepad ? state.gamepadMatcher.findLayout(device) : undefined;
            const model = isGamepad ? state.gamepadMatcher.findModel(device) : undefined;

            const mappedInputName: string | undefined =
                layout?.inputMappings[currentInput.inputName];
            const modelInputName = getModelInputNameOverride({
                mappedInputName,
                gamepadModel: model?.gamepadModel,
            });

            const rawInput: RawInput = {
                consumedBy,
                mapped: {
                    deviceName: model?.gamepadModel || device.deviceName,
                    gamepadBrand: model?.gamepadBrand,
                    inputName: mappedInputName || currentInput.inputName,
                },
                deviceKey: device.deviceKey,
                deviceName: device.deviceName,
                deviceType: device.deviceType,
                direction,
                duration,
                inputName: currentInput.inputName,
                inputValue: currentInput.inputValue,
                isIgnoredByConsumer: consumedBy !== state.rawInputConsumer,
            };

            if (mappedInputName) {
                deviceInputs[mappedInputName] = rawInput;
            }
            if (modelInputName) {
                deviceInputs[modelInputName] = rawInput;
            }

            deviceInputs[currentInput.inputName] = rawInput;
        });

        return {
            key: deviceKey,
            value: deviceInputs,
        };
    });

    return {
        rawInputs,
        currentDevices: mapToSimpleDevicesMap(currentDevices),
    };
}

function getModelInputNameOverride({
    mappedInputName,
    gamepadModel,
}: Readonly<{
    mappedInputName: string | undefined;
    gamepadModel: string | undefined;
}>): string | undefined {
    if (
        !mappedInputName ||
        !gamepadModel ||
        !check.isKeyOf(gamepadModel, modelInputNameOverrides)
    ) {
        return undefined;
    }

    const inputNameOverrides = modelInputNameOverrides[gamepadModel];

    return check.isKeyOf(mappedInputName, inputNameOverrides)
        ? inputNameOverrides[mappedInputName]
        : undefined;
}
