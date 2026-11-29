import {AnthaEngine} from '@antha/engine';
import {GamepadMatcher, KnownInput, PredefinedGamepadModel} from '@antha/gamepad-type';
import {assert, assertWrap} from '@augment-vir/assert';
import {selectFrom} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {
    DeviceInputType,
    InputDeviceHandler,
    InputDeviceKey,
    InputDeviceType,
    keyboardBaseDevice,
    mouseBaseDevice,
    type AllDevices,
    type SerializedGamepad,
} from 'input-device-handler';
import {
    createAnthaReadRawInputMod,
    readGamepadMatcher,
    readRawInputs,
    type AnthaReadRawInputModState,
} from './antha-read-raw-input.mod.js';
import {InputDirection, type RawInputs} from './raw-input.js';

class MockInputDeviceHandler extends InputDeviceHandler {
    constructor(protected readonly mockDevices: Partial<AllDevices> = {}) {
        super({
            startLoopImmediately: false,
        });
    }

    public override readAllDevices(): AllDevices {
        return {
            [InputDeviceKey.Keyboard]: {
                ...keyboardBaseDevice,
                currentInputs: {},
            },
            [InputDeviceKey.Mouse]: {
                ...mouseBaseDevice,
                currentInputs: {},
            },
            ...this.mockDevices,
        };
    }
}

function createMockDeviceHandler(mockDevices: Partial<AllDevices> = {}) {
    return new MockInputDeviceHandler(mockDevices);
}

function createMockKeyboardDevices(): Partial<AllDevices> {
    return {
        keyboard: {
            deviceKey: InputDeviceKey.Keyboard,
            deviceName: 'keyboard',
            deviceType: InputDeviceType.Keyboard,
            deviceDetails: undefined,
            currentInputs: {
                'button-keyW': {
                    inputName: 'button-keyW',
                    inputValue: 1,
                    details: {
                        keyboardEvent: mockKeyboardEvent,
                    },
                    deviceKey: InputDeviceKey.Keyboard,
                    deviceName: 'keyboard',
                    deviceType: InputDeviceType.Keyboard,
                },
            },
        },
    };
}

const mockKeyboardEvent = {} as KeyboardEvent;
const mockMouseEvent = {} as MouseEvent;
const mockSerializedGamepad = {} as SerializedGamepad;

describe(createAnthaReadRawInputMod.name, () => {
    it('initializes deviceHandler from options', async () => {
        const mockHandler = createMockDeviceHandler();

        const mod = createAnthaReadRawInputMod({
            deviceHandler: mockHandler,
        });

        const engine = new AnthaEngine<AnthaReadRawInputModState>({
            mods: [
                mod,
            ],
        });

        await engine.runSingleTick();

        assert.isDefined(engine.state.deviceHandler);
        assert.isDefined(engine.state.rawInputs);
        assert.isDefined(engine.state.currentInputDevices);
    });

    it('does not overwrite an existing deviceHandler', async () => {
        const mockHandler = createMockDeviceHandler();

        const mod = createAnthaReadRawInputMod({
            deviceHandler: mockHandler,
        });

        const engine = new AnthaEngine<AnthaReadRawInputModState>({
            mods: [
                mod,
            ],
        });

        await engine.runSingleTick();
        await engine.runSingleTick();

        assert.strictEquals(engine.state.deviceHandler, mockHandler);
    });

    it('returns undefined template when debugRawInputs is false', async () => {
        const mod = createAnthaReadRawInputMod({
            deviceHandler: createMockDeviceHandler(),
            debugRawInputs: false,
        });

        const engine = new AnthaEngine({
            mods: [
                mod,
            ],
        });

        await engine.runSingleTick();

        assert.isUndefined(engine.currentTemplateMap.get(mod));
    });

    it('returns a debug template when debugRawInputs is true', async () => {
        const mod = createAnthaReadRawInputMod({
            deviceHandler: createMockDeviceHandler(),
            debugRawInputs: true,
        });

        const engine = new AnthaEngine({
            mods: [
                mod,
            ],
        });

        await engine.runSingleTick();

        assert.isDefined(engine.currentTemplateMap.get(mod));
    });

    it('creates a device handler automatically when none is provided', async () => {
        const mod = createAnthaReadRawInputMod();

        const engine = new AnthaEngine<AnthaReadRawInputModState>({
            mods: [
                mod,
            ],
        });

        await engine.runSingleTick();

        assert.isDefined(engine.state.deviceHandler);
    });

    it('renders debug element', async () => {
        const mod = createAnthaReadRawInputMod({
            deviceHandler: createMockDeviceHandler(),
            debugRawInputs: true,
        });

        const engine = new AnthaEngine({
            mods: [
                mod,
            ],
        });

        await engine.runSingleTick();

        const template = engine.currentTemplateMap.get(mod);

        assert.isDefined(template);
    });
});

const defaultGamepadMatcher = new GamepadMatcher();

describe(readGamepadMatcher.name, () => {
    it('adds a matcher to state that has none', () => {
        const state: Parameters<typeof readGamepadMatcher>[0] = {};
        const gamepadMatcher = readGamepadMatcher(state);

        assert.strictEquals(state.gamepadMatcher, gamepadMatcher);
    });
    it('keeps an existing matcher', () => {
        assert.strictEquals(
            readGamepadMatcher({
                gamepadMatcher: defaultGamepadMatcher,
            }),
            defaultGamepadMatcher,
        );
    });
});

describe(readRawInputs.name, () => {
    it('reads inputs from a mock device handler', () => {
        const mockDevices: Partial<AllDevices> = {
            keyboard: {
                deviceKey: InputDeviceKey.Keyboard,
                deviceName: 'keyboard',
                deviceType: InputDeviceType.Keyboard,
                deviceDetails: undefined,
                currentInputs: {
                    'button-keyW': {
                        inputName: 'button-keyW',
                        inputValue: 1,
                        details: {
                            keyboardEvent: mockKeyboardEvent,
                        },
                        deviceKey: InputDeviceKey.Keyboard,
                        deviceName: 'keyboard',
                        deviceType: InputDeviceType.Keyboard,
                    },
                },
            },
        };

        const result = readRawInputs(
            {
                gamepadMatcher: defaultGamepadMatcher,
                deviceHandler: createMockDeviceHandler(mockDevices),
            },
            {
                msSinceLastExecute: 16,
            },
        );

        assert.isDefined(result.rawInputs);
        assert.isDefined(result.rawInputs.keyboard);
        assert.isDefined(result.currentDevices);
        assert.isDefined(result.currentDevices.keyboard);
    });

    it('calculates input direction and duration', () => {
        const mockDevices: Partial<AllDevices> = {
            keyboard: {
                deviceKey: InputDeviceKey.Keyboard,
                deviceName: 'keyboard',
                deviceType: InputDeviceType.Keyboard,
                deviceDetails: undefined,
                currentInputs: {
                    'button-keyW': {
                        inputName: 'button-keyW',
                        inputValue: 1,
                        details: {
                            keyboardEvent: mockKeyboardEvent,
                        },
                        deviceKey: InputDeviceKey.Keyboard,
                        deviceName: 'keyboard',
                        deviceType: InputDeviceType.Keyboard,
                    },
                    'button-keyS': {
                        inputName: 'button-keyS',
                        inputValue: -0.5,
                        details: {
                            keyboardEvent: mockKeyboardEvent,
                        },
                        deviceKey: InputDeviceKey.Keyboard,
                        deviceName: 'keyboard',
                        deviceType: InputDeviceType.Keyboard,
                    },
                    'button-keyA': {
                        inputName: 'button-keyA',
                        inputValue: 0,
                        details: {
                            keyboardEvent: mockKeyboardEvent,
                        },
                        deviceKey: InputDeviceKey.Keyboard,
                        deviceName: 'keyboard',
                        deviceType: InputDeviceType.Keyboard,
                    },
                },
            },
        };

        const result = readRawInputs(
            {
                gamepadMatcher: defaultGamepadMatcher,
                deviceHandler: createMockDeviceHandler(mockDevices),
            },
            {
                msSinceLastExecute: 16,
            },
        );

        const keyboard = result.rawInputs.keyboard;

        assert.isDefined(keyboard);
        assert.strictEquals(keyboard['button-keyW']?.direction, InputDirection.Positive);
        assert.strictEquals(keyboard['button-keyS']?.direction, InputDirection.Negative);
        assert.strictEquals(keyboard['button-keyA']?.direction, InputDirection.Flat);
    });

    it('claims a raw input only when it starts with a consumer', () => {
        const mockDevices = createMockKeyboardDevices();
        const initialResult = readRawInputs(
            {
                gamepadMatcher: defaultGamepadMatcher,
                deviceHandler: createMockDeviceHandler(mockDevices),
                rawInputConsumer: 'menu',
            },
            {
                msSinceLastExecute: 16,
            },
        );

        assert.deepEquals(
            selectFrom(assertWrap.isDefined(initialResult.rawInputs.keyboard?.['button-keyW']), {
                consumedBy: true,
                isIgnoredByConsumer: true,
            }),
            {
                consumedBy: 'menu',
                isIgnoredByConsumer: false,
            },
        );

        const changedConsumerResult = readRawInputs(
            {
                gamepadMatcher: defaultGamepadMatcher,
                deviceHandler: createMockDeviceHandler(mockDevices),
                rawInputConsumer: 'game',
                rawInputs: initialResult.rawInputs,
            },
            {
                msSinceLastExecute: 16,
            },
        );

        assert.deepEquals(
            selectFrom(
                assertWrap.isDefined(changedConsumerResult.rawInputs.keyboard?.['button-keyW']),
                {
                    consumedBy: true,
                    isIgnoredByConsumer: true,
                },
            ),
            {
                consumedBy: 'menu',
                isIgnoredByConsumer: true,
            },
        );
    });

    it('treats inputs started without a consumer as their own consumer', () => {
        const mockDevices = createMockKeyboardDevices();
        const initialResult = readRawInputs(
            {
                gamepadMatcher: defaultGamepadMatcher,
                deviceHandler: createMockDeviceHandler(mockDevices),
            },
            {
                msSinceLastExecute: 16,
            },
        );
        const changedConsumerResult = readRawInputs(
            {
                gamepadMatcher: defaultGamepadMatcher,
                deviceHandler: createMockDeviceHandler(mockDevices),
                rawInputConsumer: 'game',
                rawInputs: initialResult.rawInputs,
            },
            {
                msSinceLastExecute: 16,
            },
        );

        assert.deepEquals(
            selectFrom(
                assertWrap.isDefined(changedConsumerResult.rawInputs.keyboard?.['button-keyW']),
                {
                    consumedBy: true,
                    isIgnoredByConsumer: true,
                },
            ),
            {
                consumedBy: undefined,
                isIgnoredByConsumer: true,
            },
        );
    });

    it('accumulates duration when direction is maintained', () => {
        const mockDevices: Partial<AllDevices> = {
            keyboard: {
                deviceKey: InputDeviceKey.Keyboard,
                deviceName: 'keyboard',
                deviceType: InputDeviceType.Keyboard,
                deviceDetails: undefined,
                currentInputs: {
                    'button-keyW': {
                        inputName: 'button-keyW',
                        inputValue: 1,
                        details: {
                            keyboardEvent: mockKeyboardEvent,
                        },
                        deviceKey: InputDeviceKey.Keyboard,
                        deviceName: 'keyboard',
                        deviceType: InputDeviceType.Keyboard,
                    },
                },
            },
        };

        const previousRawInputs: RawInputs = {
            keyboard: {
                'button-keyW': {
                    consumedBy: 'menu',
                    isIgnoredByConsumer: false,
                    direction: InputDirection.Positive,
                    duration: {
                        milliseconds: 100,
                    },
                    deviceKey: InputDeviceKey.Keyboard,
                    deviceName: 'keyboard',
                    deviceType: InputDeviceType.Keyboard,
                    inputName: '',
                    inputValue: 1,
                    mapped: {
                        deviceName: '',
                        inputName: '',
                        gamepadBrand: undefined,
                    },
                },
            },
        };

        const result = readRawInputs(
            {
                gamepadMatcher: defaultGamepadMatcher,
                deviceHandler: createMockDeviceHandler(mockDevices),
                rawInputs: previousRawInputs,
            },
            {
                msSinceLastExecute: 16,
            },
        );

        const keyboard = result.rawInputs.keyboard;

        assert.isDefined(keyboard);
        assert.deepEquals(
            selectFrom(assertWrap.isDefined(keyboard['button-keyW']), {
                consumedBy: true,
                duration: true,
            }),
            {
                consumedBy: 'menu',
                duration: {
                    milliseconds: 116,
                },
            },
        );
    });

    it('resets duration when direction changes', () => {
        const mockDevices: Partial<AllDevices> = {
            keyboard: {
                deviceKey: InputDeviceKey.Keyboard,
                deviceName: 'keyboard',
                deviceType: InputDeviceType.Keyboard,
                deviceDetails: undefined,
                currentInputs: {
                    'button-keyW': {
                        inputName: 'button-keyW',
                        inputValue: -1,
                        details: {
                            keyboardEvent: mockKeyboardEvent,
                        },
                        deviceKey: InputDeviceKey.Keyboard,
                        deviceName: 'keyboard',
                        deviceType: InputDeviceType.Keyboard,
                    },
                },
            },
        };

        const previousRawInputs: RawInputs = {
            keyboard: {
                'button-keyW': {
                    consumedBy: 'menu',
                    isIgnoredByConsumer: false,
                    direction: InputDirection.Positive,
                    duration: {
                        milliseconds: 100,
                    },
                    deviceKey: InputDeviceKey.Keyboard,
                    deviceName: 'keyboard',
                    deviceType: InputDeviceType.Keyboard,
                    inputName: '',
                    inputValue: 1,
                    mapped: {
                        deviceName: '',
                        inputName: '',
                        gamepadBrand: undefined,
                    },
                },
            },
        };

        const result = readRawInputs(
            {
                gamepadMatcher: defaultGamepadMatcher,
                deviceHandler: createMockDeviceHandler(mockDevices),
                rawInputs: previousRawInputs,
            },
            {
                msSinceLastExecute: 16,
            },
        );

        const keyboard = result.rawInputs.keyboard;

        assert.isDefined(keyboard);
        assert.strictEquals(keyboard['button-keyW']?.duration.milliseconds, 0);
        assert.isUndefined(keyboard['button-keyW'].consumedBy);
    });

    it('resets mouse axe duration only when the mouse moves', () => {
        function readMouseX({
            clientX,
            rawInputs,
        }: Readonly<{
            clientX: number;
            rawInputs: RawInputs;
        }>) {
            return readRawInputs(
                {
                    gamepadMatcher: defaultGamepadMatcher,
                    deviceHandler: createMockDeviceHandler({
                        mouse: {
                            deviceKey: InputDeviceKey.Mouse,
                            deviceName: 'mouse',
                            deviceType: InputDeviceType.Mouse,
                            deviceDetails: undefined,
                            currentInputs: {
                                'axe-x': {
                                    inputName: 'axe-x',
                                    inputValue: clientX,
                                    details: {
                                        mouseEvent: mockMouseEvent,
                                    },
                                    deviceKey: InputDeviceKey.Mouse,
                                    deviceName: 'mouse',
                                    deviceType: InputDeviceType.Mouse,
                                },
                            },
                        },
                    }),
                    rawInputs,
                },
                {
                    msSinceLastExecute: 16,
                },
            ).rawInputs;
        }

        const first = readMouseX({
            clientX: 100,
            rawInputs: {},
        });
        const stayed = readMouseX({
            clientX: 100,
            rawInputs: first,
        });
        const moved = readMouseX({
            clientX: 101,
            rawInputs: stayed,
        });

        assert.deepEquals(
            [
                stayed,
                moved,
            ].map((rawInputs) => rawInputs.mouse?.['axe-x']?.duration.milliseconds),
            [
                16,
                0,
            ],
        );
    });

    it('handles gamepad devices with layout mappings', () => {
        const mockDevices: Partial<AllDevices> = {
            [0]: {
                deviceKey: 0,
                deviceName: 'Xbox Wireless Controller',
                deviceType: InputDeviceType.Gamepad,
                deviceDetails: mockSerializedGamepad,
                currentInputs: {
                    'button-0': {
                        inputName: 'button-0',
                        inputValue: 1,
                        details: {
                            inputName: 'button-0',
                            inputType: DeviceInputType.Button,
                            value: 1,
                        },
                        deviceKey: 0,
                        deviceName: 'Xbox Wireless Controller',
                        deviceType: InputDeviceType.Gamepad,
                    },
                },
            },
        };

        const result = readRawInputs(
            {
                gamepadMatcher: defaultGamepadMatcher,
                deviceHandler: createMockDeviceHandler(mockDevices),
            },
            {
                msSinceLastExecute: 16,
            },
        );

        assert.isDefined(result.rawInputs['0']);
        assert.isDefined(result.currentDevices['0']);
    });

    it('handles devices with no inputs', () => {
        assert.deepEquals(
            readRawInputs(
                {
                    gamepadMatcher: defaultGamepadMatcher,
                    deviceHandler: createMockDeviceHandler({}),
                },
                {
                    msSinceLastExecute: 16,
                },
            ),
            {
                rawInputs: {
                    [InputDeviceKey.Keyboard]: {},
                    [InputDeviceKey.Mouse]: {},
                },
                currentDevices: {
                    [InputDeviceKey.Keyboard]: selectFrom(keyboardBaseDevice, {
                        deviceKey: true,
                        deviceName: true,
                        deviceType: true,
                    }),
                    [InputDeviceKey.Mouse]: selectFrom(mouseBaseDevice, {
                        deviceKey: true,
                        deviceName: true,
                        deviceType: true,
                    }),
                },
            },
        );
    });

    it('maps input names via gamepad layout', () => {
        const deviceName = 'Test Gamepad';

        const mockDevices: Partial<AllDevices> = {
            [0]: {
                deviceKey: 0,
                deviceName,
                deviceType: InputDeviceType.Gamepad,
                deviceDetails: mockSerializedGamepad,
                currentInputs: {
                    'button-0': {
                        inputName: 'button-0',
                        inputValue: 1,
                        details: {
                            inputName: 'button-0',
                            inputType: DeviceInputType.Button,
                            value: 1,
                        },
                        deviceKey: 0,
                        deviceName,
                        deviceType: InputDeviceType.Gamepad,
                    },
                },
            },
        };

        const result = readRawInputs(
            {
                deviceHandler: createMockDeviceHandler(mockDevices),
                gamepadMatcher: new GamepadMatcher({
                    layouts: [
                        {
                            gamepadModels: [
                                'test-model',
                            ],
                            inputMappings: {
                                'button-0': 'A',
                            },
                            systemVersions: [],
                        },
                    ],
                    modelMap: [
                        {
                            match: deviceName,
                            gamepadModel: 'test-model',
                        },
                    ],
                }),
            },
            {
                msSinceLastExecute: 16,
            },
        );

        const gamepad = result.rawInputs['0'];

        assert.isDefined(gamepad);

        assert.isDefined(gamepad['A']);
        assert.strictEquals(gamepad['A'].mapped.inputName, 'A');

        /** The original input name entry always exists. */
        assert.isDefined(gamepad['button-0']);
        assert.strictEquals(gamepad['button-0'].mapped.inputName, 'A');
    });

    it('maps model-specific input name overrides', () => {
        const deviceName = 'Test Xbox Wireless Controller';

        const mockDevices: Partial<AllDevices> = {
            [0]: {
                deviceKey: 0,
                deviceName,
                deviceType: InputDeviceType.Gamepad,
                deviceDetails: mockSerializedGamepad,
                currentInputs: {
                    'button-5': {
                        inputName: 'button-5',
                        inputValue: 1,
                        details: {
                            inputName: 'button-5',
                            inputType: DeviceInputType.Button,
                            value: 1,
                        },
                        deviceKey: 0,
                        deviceName,
                        deviceType: InputDeviceType.Gamepad,
                    },
                    'button-16': {
                        inputName: 'button-16',
                        inputValue: 1,
                        details: {
                            inputName: 'button-16',
                            inputType: DeviceInputType.Button,
                            value: 1,
                        },
                        deviceKey: 0,
                        deviceName,
                        deviceType: InputDeviceType.Gamepad,
                    },
                },
            },
        };

        const result = readRawInputs(
            {
                deviceHandler: createMockDeviceHandler(mockDevices),
                gamepadMatcher: new GamepadMatcher({
                    layouts: [
                        {
                            gamepadModels: [
                                PredefinedGamepadModel.XboxWireless,
                            ],
                            inputMappings: {
                                'button-5': KnownInput.R1,
                                'button-16': KnownInput.Logo,
                            },
                            systemVersions: [],
                        },
                    ],
                    modelMap: [
                        {
                            match: deviceName,
                            gamepadModel: PredefinedGamepadModel.XboxWireless,
                        },
                    ],
                }),
            },
            {
                msSinceLastExecute: 16,
            },
        );

        const gamepad = result.rawInputs['0'];

        assert.isDefined(gamepad);
        assert.deepEquals(
            {
                mappedInputName: gamepad[KnownInput.R1]?.mapped.inputName,
                modelInputName: gamepad.RB?.mapped.inputName,
                mappedInputWithoutModelOverride: gamepad[KnownInput.Logo]?.mapped.inputName,
                rawInputName: gamepad['button-5']?.mapped.inputName,
                rawInputNameWithoutModelOverride: gamepad['button-16']?.mapped.inputName,
            },
            {
                mappedInputName: KnownInput.R1,
                modelInputName: KnownInput.R1,
                mappedInputWithoutModelOverride: KnownInput.Logo,
                rawInputName: KnownInput.R1,
                rawInputNameWithoutModelOverride: KnownInput.Logo,
            },
        );
    });
});
