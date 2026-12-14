import {AnthaEngine, createEngineTime} from '@antha/engine';
import {assert, assertWrap} from '@augment-vir/assert';
import {selectFrom, type PartialWithUndefined, type SelectFrom} from '@augment-vir/common';
import {describe, it, itCases} from '@augment-vir/test';
import {
    createButtonName,
    InputDeviceKey,
    inputDeviceKeyToInputDeviceType,
    InputDeviceType,
} from 'input-device-handler';
import {
    InputDirection,
    type RawInput,
    type RawInputs,
    type SimpleInputDevicesMap,
} from '../raw-inputs/raw-input.js';
import {
    claimPlayerDevices,
    createAnthaInputBindingsMod,
    getPlayerBindingAssignments,
    getUnclaimedDevices,
    releasePlayerDevices,
    type AnthaInputBindingsModState,
} from './antha-input-bindings.mod.js';

describe(createAnthaInputBindingsMod.name, () => {
    it('creates a mod with the correct name', () => {
        const mod = createAnthaInputBindingsMod();

        assert.strictEquals(mod.modName, 'antha-input-bindings');
    });

    it('sets activeBindings to empty when no bindingAssignments exist', async () => {
        const mod = createAnthaInputBindingsMod();

        const engine = new AnthaEngine<AnthaInputBindingsModState>({
            mods: [
                mod,
            ],
        });

        await engine.runSingleTick();

        assert.deepEquals(engine.state.activeBindings, {});
    });

    it('ignores devices whose device type has no assignments', async () => {
        const engine = new AnthaEngine<AnthaInputBindingsModState<'fire'>>({
            initState: {
                bindingAssignments: {
                    [InputDeviceType.Gamepad]: {
                        fire: [
                            {
                                inputName: 'button-0',
                                direction: InputDirection.Positive,
                            },
                        ],
                    },
                },
                rawInputs: createPressedRawInputs({
                    deviceKey: InputDeviceKey.Keyboard,
                    milliseconds: 0,
                }),
            },
            mods: [
                createAnthaInputBindingsMod<'fire'>(),
            ],
        });

        await engine.runSingleTick();

        assert.deepEquals(engine.state.activeBindings, {
            1: {},
        });
    });

    it('detects active bindings from raw inputs', async () => {
        const mod = createAnthaInputBindingsMod<'moveUp'>();

        const engine = new AnthaEngine<AnthaInputBindingsModState<'moveUp'>>({
            mods: [
                mod,
            ],
        });

        engine.state.rawInputs = {
            keyboard: {
                'button-keyW': {
                    consumedBy: undefined,
                    isIgnoredByConsumer: false,
                    inputName: 'button-keyW',
                    inputValue: 1,
                    direction: InputDirection.Positive,
                    duration: {
                        milliseconds: 0,
                    },
                    deviceKey: InputDeviceKey.Keyboard,
                    deviceName: 'keyboard',
                    deviceType: InputDeviceType.Keyboard,
                    mapped: {
                        deviceName: 'keyboard',
                        inputName: 'button-keyW',
                        gamepadBrand: undefined,
                    },
                },
            },
        };
        engine.state.bindingAssignments = {
            [InputDeviceType.Keyboard]: {
                moveUp: [
                    {
                        inputName: 'button-keyW',
                        direction: InputDirection.Positive,
                    },
                ],
            },
        };
        engine.state.devicePlayerMap = {
            [InputDeviceKey.Keyboard]: 1,
        };

        await engine.runSingleTick();

        const activeBinding = assertWrap.isDefined(engine.state.activeBindings?.[1]?.moveUp);

        assert.isLengthExactly(activeBinding.rawInputs, 1);
        assert.strictEquals(
            activeBinding.rawInputs[0],
            assertWrap.isDefined(
                assertWrap.isDefined(engine.state.rawInputs).keyboard?.['button-keyW'],
            ),
        );
        assert.strictEquals(activeBinding.value, 1);
        assert.strictEquals(activeBinding.holdDuration.milliseconds, 0);
    });

    it('clears active bindings while a timed input lock is active', async () => {
        const mod = createAnthaInputBindingsMod<'moveUp'>();
        const engine = new AnthaEngine<AnthaInputBindingsModState<'moveUp'>>({
            mods: [mod],
        });

        engine.state.rawInputs = {
            keyboard: {
                'button-keyW': {
                    consumedBy: undefined,
                    isIgnoredByConsumer: false,
                    inputName: 'button-keyW',
                    inputValue: 1,
                    direction: InputDirection.Positive,
                    duration: {
                        milliseconds: 0,
                    },
                    deviceKey: InputDeviceKey.Keyboard,
                    deviceName: 'keyboard',
                    deviceType: InputDeviceType.Keyboard,
                    mapped: {
                        deviceName: 'keyboard',
                        inputName: 'button-keyW',
                        gamepadBrand: undefined,
                    },
                },
            },
        };
        engine.state.bindingAssignments = {
            [InputDeviceType.Keyboard]: {
                moveUp: [
                    {
                        inputName: 'button-keyW',
                        direction: InputDirection.Positive,
                    },
                ],
            },
        };
        engine.state.devicePlayerMap = {
            [InputDeviceKey.Keyboard]: 1,
        };

        await engine.runSingleTick();

        engine.state.inputDisableEndsAt = createEngineTime({
            milliseconds: engine.engineTime + 1000,
        });

        await engine.runSingleTick();

        assert.deepEquals(engine.state.activeBindings, {});

        engine.engineStartTime =
            performance.now() - assertWrap.isDefined(engine.state.inputDisableEndsAt) - 1;

        await engine.runSingleTick();

        assert.isUndefined(engine.state.inputDisableEndsAt);
        assert.isDefined(engine.state.activeBindings[1]?.moveUp);
    });

    it('ignores raw inputs claimed by another consumer', async () => {
        const mod = createAnthaInputBindingsMod<'moveUp'>();
        const engine = new AnthaEngine<AnthaInputBindingsModState<'moveUp'>>({
            mods: [
                mod,
            ],
        });

        engine.state.rawInputs = {
            keyboard: {
                'button-keyW': {
                    consumedBy: 'menu',
                    isIgnoredByConsumer: true,
                    inputName: 'button-keyW',
                    inputValue: 1,
                    direction: InputDirection.Positive,
                    duration: {
                        milliseconds: 0,
                    },
                    deviceKey: InputDeviceKey.Keyboard,
                    deviceName: 'keyboard',
                    deviceType: InputDeviceType.Keyboard,
                    mapped: {
                        deviceName: 'keyboard',
                        inputName: 'button-keyW',
                        gamepadBrand: undefined,
                    },
                },
            },
        };
        engine.state.bindingAssignments = {
            [InputDeviceType.Keyboard]: {
                moveUp: [
                    {
                        inputName: 'button-keyW',
                        direction: InputDirection.Positive,
                    },
                ],
            },
        };
        engine.state.devicePlayerMap = {
            [InputDeviceKey.Keyboard]: 1,
        };

        await engine.runSingleTick();

        assert.isUndefined(engine.state.activeBindings?.[1]?.moveUp);
    });

    it('accumulates hold duration on subsequent ticks', async () => {
        const mod = createAnthaInputBindingsMod<'moveUp'>();

        const engine = new AnthaEngine<AnthaInputBindingsModState<'moveUp'>>({
            mods: [
                mod,
            ],
        });

        engine.state.rawInputs = {
            keyboard: {
                'button-keyW': {
                    consumedBy: undefined,
                    isIgnoredByConsumer: false,
                    inputName: 'button-keyW',
                    inputValue: 1,
                    direction: InputDirection.Positive,
                    duration: {
                        milliseconds: 0,
                    },
                    deviceKey: InputDeviceKey.Keyboard,
                    deviceName: 'keyboard',
                    deviceType: InputDeviceType.Keyboard,
                    mapped: {
                        deviceName: 'keyboard',
                        inputName: 'button-keyW',
                        gamepadBrand: undefined,
                    },
                },
            },
        };
        engine.state.bindingAssignments = {
            [InputDeviceType.Keyboard]: {
                moveUp: [
                    {
                        inputName: 'button-keyW',
                        direction: InputDirection.Positive,
                    },
                ],
            },
        };
        engine.state.devicePlayerMap = {
            [InputDeviceKey.Keyboard]: 1,
        };

        await engine.runSingleTick();
        await engine.runSingleTick();

        assert.isDefined(engine.state.activeBindings?.[1]?.moveUp);
        assert.isAbove(engine.state.activeBindings[1].moveUp.holdDuration.milliseconds, -1);
    });

    it('does not activate bindings when direction does not match', async () => {
        const mod = createAnthaInputBindingsMod<'moveUp'>();

        const engine = new AnthaEngine<AnthaInputBindingsModState<'moveUp'>>({
            mods: [
                mod,
            ],
        });

        engine.state.rawInputs = {
            keyboard: {
                'button-keyW': {
                    consumedBy: undefined,
                    isIgnoredByConsumer: false,
                    inputName: 'button-keyW',
                    inputValue: -1,
                    direction: InputDirection.Negative,
                    duration: {
                        milliseconds: 0,
                    },
                    deviceKey: InputDeviceKey.Keyboard,
                    deviceName: 'keyboard',
                    deviceType: InputDeviceType.Keyboard,
                    mapped: {
                        deviceName: 'keyboard',
                        inputName: 'button-keyW',
                        gamepadBrand: undefined,
                    },
                },
            },
        };
        engine.state.bindingAssignments = {
            [InputDeviceType.Keyboard]: {
                moveUp: [
                    {
                        inputName: 'button-keyW',
                        direction: InputDirection.Positive,
                    },
                ],
            },
        };
        engine.state.devicePlayerMap = {
            [InputDeviceKey.Keyboard]: 1,
        };

        await engine.runSingleTick();

        assert.isUndefined(engine.state.activeBindings?.[1]?.moveUp);
    });

    it('returns undefined template without debug options', async () => {
        const mod = createAnthaInputBindingsMod();

        const engine = new AnthaEngine({
            mods: [
                mod,
            ],
        });

        await engine.runSingleTick();

        assert.isUndefined(engine.currentTemplateMap.get(mod));
    });

    it('returns debug template when debugActiveBindings is true', async () => {
        const mod = createAnthaInputBindingsMod({
            debugActiveBindings: true,
        });

        const engine = new AnthaEngine<AnthaInputBindingsModState>({
            mods: [
                mod,
            ],
        });

        engine.state.rawInputs = {};
        engine.state.bindingAssignments = {};

        await engine.runSingleTick();

        assert.isDefined(engine.currentTemplateMap.get(mod));
    });

    it('reads gamepad bindings from the gamepads mapped to the player', async () => {
        const mod = createAnthaInputBindingsMod<'fire'>();

        const engine = new AnthaEngine<AnthaInputBindingsModState<'fire'>>({
            mods: [
                mod,
            ],
        });

        engine.state.rawInputs = {
            [0]: {
                'button-0': {
                    consumedBy: undefined,
                    isIgnoredByConsumer: false,
                    inputName: 'button-0',
                    inputValue: 1,
                    direction: InputDirection.Positive,
                    duration: {
                        milliseconds: 0,
                    },
                    deviceKey: 0,
                    deviceName: 'Gamepad',
                    deviceType: InputDeviceType.Gamepad,
                    mapped: {
                        deviceName: 'Gamepad',
                        inputName: 'button-0',
                        gamepadBrand: undefined,
                    },
                },
            },
        };
        engine.state.bindingAssignments = {
            [InputDeviceType.Gamepad]: {
                fire: [
                    {
                        inputName: 'button-0',
                        direction: InputDirection.Positive,
                    },
                ],
            },
        };
        engine.state.devicePlayerMap = {
            [0]: 1,
        };

        await engine.runSingleTick();

        assert.isDefined(engine.state.activeBindings?.[1]?.fire);
        assert.strictEquals(engine.state.activeBindings[1].fire.value, 1);
    });

    it('normalizes negative input values before combining matching bindings', async () => {
        const mod = createAnthaInputBindingsMod<'moveLeft'>();

        const engine = new AnthaEngine<AnthaInputBindingsModState<'moveLeft'>>({
            mods: [
                mod,
            ],
        });

        engine.state.rawInputs = {
            [0]: {
                'd-pad-left': {
                    consumedBy: undefined,
                    isIgnoredByConsumer: false,
                    inputName: 'd-pad-left',
                    inputValue: 1,
                    direction: InputDirection.Positive,
                    duration: {
                        milliseconds: 0,
                    },
                    deviceKey: 0,
                    deviceName: 'Gamepad',
                    deviceType: InputDeviceType.Gamepad,
                    mapped: {
                        deviceName: 'Gamepad',
                        inputName: 'd-pad-left',
                        gamepadBrand: undefined,
                    },
                },
                'left-stick-x': {
                    consumedBy: undefined,
                    isIgnoredByConsumer: false,
                    inputName: 'left-stick-x',
                    inputValue: -1,
                    direction: InputDirection.Negative,
                    duration: {
                        milliseconds: 0,
                    },
                    deviceKey: 0,
                    deviceName: 'Gamepad',
                    deviceType: InputDeviceType.Gamepad,
                    mapped: {
                        deviceName: 'Gamepad',
                        inputName: 'left-stick-x',
                        gamepadBrand: undefined,
                    },
                },
            },
        };
        engine.state.bindingAssignments = {
            [InputDeviceType.Gamepad]: {
                moveLeft: [
                    {
                        inputName: 'd-pad-left',
                        direction: InputDirection.Positive,
                    },
                    {
                        inputName: 'left-stick-x',
                        direction: InputDirection.Negative,
                    },
                ],
            },
        };
        engine.state.devicePlayerMap = {
            [0]: 1,
        };

        await engine.runSingleTick();

        assert.strictEquals(engine.state.activeBindings?.[1]?.moveLeft?.value, 2);
    });

    it('filters by gamepadBrand when specified', async () => {
        const mod = createAnthaInputBindingsMod<'fire'>();

        const engine = new AnthaEngine<AnthaInputBindingsModState<'fire'>>({
            mods: [
                mod,
            ],
        });

        engine.state.rawInputs = {
            [0]: {
                'button-0': {
                    consumedBy: undefined,
                    isIgnoredByConsumer: false,
                    inputName: 'button-0',
                    inputValue: 1,
                    direction: InputDirection.Positive,
                    duration: {
                        milliseconds: 0,
                    },
                    deviceKey: 0,
                    deviceName: 'Gamepad',
                    deviceType: InputDeviceType.Gamepad,
                    mapped: {
                        deviceName: 'Gamepad',
                        inputName: 'button-0',
                        gamepadBrand: 'xbox',
                    },
                },
            },
        };
        engine.state.bindingAssignments = {
            [InputDeviceType.Gamepad]: {
                fire: [
                    {
                        inputName: 'button-0',
                        direction: InputDirection.Positive,
                        gamepadBrand: 'playstation',
                    },
                ],
            },
        };
        engine.state.devicePlayerMap = {
            [0]: 1,
        };

        await engine.runSingleTick();

        assert.isUndefined(engine.state.activeBindings?.[1]?.fire);
    });

    it('returns debug template when debugBindingAssignments is true', async () => {
        const mod = createAnthaInputBindingsMod({
            debugActiveBindings: true,
            debugBindingAssignments: true,
        });

        const engine = new AnthaEngine<AnthaInputBindingsModState>({
            mods: [
                mod,
            ],
        });

        engine.state.rawInputs = {};
        engine.state.bindingAssignments = {};

        await engine.runSingleTick();

        assert.isDefined(engine.currentTemplateMap.get(mod));
    });

    it('stops browser actions for bound keys outside page UI until cleaned up', async () => {
        const engine = new AnthaEngine<AnthaInputBindingsModState<'jump'>>({
            mods: [
                createAnthaInputBindingsMod<'jump'>(),
            ],
        });
        engine.state.bindingAssignments = {
            [InputDeviceType.Keyboard]: {
                jump: [
                    {
                        inputName: createButtonName('Space'),
                        direction: InputDirection.Positive,
                    },
                    {
                        inputName: createButtonName('ControlLeft'),
                        direction: InputDirection.Positive,
                    },
                ],
            },
        };
        engine.state.devicePlayerMap = {
            [InputDeviceKey.Keyboard]: 1,
        };
        await engine.runSingleTick();

        const textField = document.createElement('input');
        const editable = document.createElement('div');
        editable.contentEditable = 'true';
        const button = document.createElement('button');
        const dialog = document.createElement('dialog');
        const dialogContent = document.createElement('span');
        dialog.append(dialogContent);
        document.body.append(textField, editable, button, dialog);

        function isPrevented({
            code,
            key,
            target,
            metaKey,
            ctrlKey,
            altKey,
        }: Readonly<
            PartialWithUndefined<
                SelectFrom<
                    KeyboardEventInit,
                    {key: true; metaKey: true; ctrlKey: true; altKey: true}
                > & {
                    target: EventTarget;
                }
            > & {
                code: string;
            }
        >) {
            const event = new KeyboardEvent('keydown', {
                code,
                key: key || '',
                metaKey: !!metaKey,
                ctrlKey: !!ctrlKey,
                altKey: !!altKey,
                bubbles: true,
                cancelable: true,
                composed: true,
            });
            (target || globalThis).dispatchEvent(event);

            return event.defaultPrevented;
        }

        const results = {
            bound: isPrevented({
                code: 'Space',
            }),
            unbound: isPrevented({
                code: 'KeyQ',
            }),
            withCmd: isPrevented({
                code: 'Space',
                metaKey: true,
            }),
            withCtrl: isPrevented({
                code: 'Space',
                ctrlKey: true,
            }),
            withAlt: isPrevented({
                code: 'Space',
                altKey: true,
            }),
            boundModifier: isPrevented({
                code: 'ControlLeft',
                key: 'Control',
                ctrlKey: true,
            }),
            inTextField: isPrevented({
                code: 'Space',
                target: textField,
            }),
            inEditable: isPrevented({
                code: 'Space',
                target: editable,
            }),
            onButton: isPrevented({
                code: 'Space',
                target: button,
            }),
            inDialog: isPrevented({
                code: 'Space',
                target: dialogContent,
            }),
            afterCleanup: false,
        };
        await engine.reset();
        results.afterCleanup = isPrevented({
            code: 'Space',
        });
        [
            textField,
            editable,
            button,
            dialog,
        ].forEach((element) => element.remove());

        assert.deepEquals(results, {
            bound: true,
            unbound: false,
            withCmd: false,
            withCtrl: false,
            withAlt: false,
            boundModifier: true,
            inTextField: false,
            inEditable: false,
            onButton: false,
            inDialog: false,
            afterCleanup: false,
        });
    });
});

function createPressedRawInputs({
    deviceKey,
    isIgnoredByConsumer,
    milliseconds,
}: Readonly<
    {
        deviceKey: InputDeviceKey;
        milliseconds: number;
    } & PartialWithUndefined<{
        isIgnoredByConsumer: boolean;
    }>
>): RawInputs {
    const rawInput: RawInput = {
        consumedBy: undefined,
        isIgnoredByConsumer: !!isIgnoredByConsumer,
        inputName: 'button-0',
        inputValue: 1,
        direction: InputDirection.Positive,
        duration: {
            milliseconds,
        },
        deviceKey,
        deviceName: String(deviceKey),
        deviceType: inputDeviceKeyToInputDeviceType(deviceKey),
        mapped: {
            deviceName: String(deviceKey),
            inputName: 'button-0',
            gamepadBrand: undefined,
        },
    };

    return {
        [deviceKey]: {
            'button-0': rawInput,
        },
    };
}

function createConnectedDevices(deviceKeys: ReadonlyArray<InputDeviceKey>) {
    return deviceKeys.reduce<SimpleInputDevicesMap>((connectedDevices, deviceKey) => {
        return {
            ...connectedDevices,
            [deviceKey]: {
                deviceKey,
                deviceName: String(deviceKey),
                deviceType: inputDeviceKeyToInputDeviceType(deviceKey),
            },
        };
    }, {});
}

describe(claimPlayerDevices.name, () => {
    const allDevices = [
        InputDeviceKey.Keyboard,
        InputDeviceKey.Mouse,
        0,
        1,
    ];
    const joinInputs = {
        [InputDeviceType.Gamepad]: [
            {
                inputName: 'button-0',
                direction: InputDirection.Positive,
            },
        ],
        [InputDeviceType.Keyboard]: [
            {
                inputName: 'button-0',
                direction: InputDirection.Positive,
            },
        ],
        [InputDeviceType.Mouse]: [
            {
                inputName: 'button-0',
                direction: InputDirection.Positive,
            },
        ],
    };

    function claim(
        state: Partial<
            SelectFrom<
                AnthaInputBindingsModState,
                {currentInputDevices: true; devicePlayerMap: true; rawInputs: true}
            >
        >,
    ) {
        const fullState = {
            currentInputDevices: createConnectedDevices(allDevices),
            ...state,
        };
        const claimedPlayers = claimPlayerDevices({
            joinInputs,
            state: fullState,
        });

        return {
            claimedPlayers,
            devicePlayerMap: fullState.devicePlayerMap,
            rawInputs: fullState.rawInputs,
        };
    }

    it('assigns the lowest free player to a freshly pressed device', () => {
        assert.deepEquals(
            selectFrom(
                claim({
                    devicePlayerMap: {
                        [0]: 1,
                    },
                    rawInputs: createPressedRawInputs({
                        deviceKey: 1,
                        milliseconds: 0,
                    }),
                }),
                {
                    claimedPlayers: true,
                    devicePlayerMap: true,
                },
            ),
            {
                claimedPlayers: [
                    2,
                ],
                devicePlayerMap: {
                    [0]: 1,
                    [1]: 2,
                },
            },
        );
    });

    it('ignores held presses', () => {
        assert.deepEquals(
            claim({
                rawInputs: createPressedRawInputs({
                    deviceKey: 1,
                    milliseconds: 100,
                }),
            }).devicePlayerMap,
            {},
        );
    });

    it('ignores inputs that are not join inputs', () => {
        assert.deepEquals(
            claimPlayerDevices({
                joinInputs: {
                    [InputDeviceType.Gamepad]: [
                        {
                            inputName: 'button-1',
                            direction: InputDirection.Positive,
                        },
                    ],
                },
                state: {
                    currentInputDevices: createConnectedDevices(allDevices),
                    rawInputs: createPressedRawInputs({
                        deviceKey: 0,
                        milliseconds: 0,
                    }),
                },
            }),
            [],
        );
    });

    it('brings the mouse along with the keyboard', () => {
        assert.deepEquals(
            claim({
                rawInputs: createPressedRawInputs({
                    deviceKey: InputDeviceKey.Keyboard,
                    milliseconds: 0,
                }),
            }).devicePlayerMap,
            {
                [InputDeviceKey.Keyboard]: 1,
                [InputDeviceKey.Mouse]: 1,
            },
        );
    });

    it('does not let the mouse claim a player alone', () => {
        assert.deepEquals(
            claim({
                rawInputs: createPressedRawInputs({
                    deviceKey: InputDeviceKey.Mouse,
                    milliseconds: 0,
                }),
            }).devicePlayerMap,
            {},
        );
    });

    it('frees disconnected devices', () => {
        assert.deepEquals(
            claim({
                currentInputDevices: createConnectedDevices([
                    InputDeviceKey.Keyboard,
                    InputDeviceKey.Mouse,
                ]),
                devicePlayerMap: {
                    [0]: 1,
                },
            }).devicePlayerMap,
            {},
        );
    });

    it('keeps every player before any devices are read', () => {
        const state = {
            devicePlayerMap: {
                [0]: 1,
            },
            rawInputs: createPressedRawInputs({
                deviceKey: 1,
                milliseconds: 0,
            }),
        };

        assert.deepEquals(
            {
                claimedPlayers: claimPlayerDevices({
                    joinInputs,
                    state,
                }),
                devicePlayerMap: state.devicePlayerMap,
            },
            {
                claimedPlayers: [],
                devicePlayerMap: {
                    [0]: 1,
                },
            },
        );
    });

    it('ignores presses owned by another raw input consumer', () => {
        assert.deepEquals(
            claim({
                rawInputs: createPressedRawInputs({
                    deviceKey: InputDeviceKey.Keyboard,
                    isIgnoredByConsumer: true,
                    milliseconds: 0,
                }),
            }).devicePlayerMap,
            {},
        );
    });

    it('claims a fifth player when four are taken', () => {
        const takenDevicePlayerMap = {
            [InputDeviceKey.Keyboard]: 1,
            [0]: 2,
            [1]: 3,
            [2]: 4,
        };

        assert.deepEquals(
            selectFrom(
                claim({
                    currentInputDevices: createConnectedDevices([
                        InputDeviceKey.Keyboard,
                        0,
                        1,
                        2,
                        3,
                    ]),
                    devicePlayerMap: takenDevicePlayerMap,
                    rawInputs: createPressedRawInputs({
                        deviceKey: 3,
                        milliseconds: 0,
                    }),
                }),
                {
                    claimedPlayers: true,
                    devicePlayerMap: true,
                },
            ),
            {
                claimedPlayers: [
                    5,
                ],
                devicePlayerMap: {
                    ...takenDevicePlayerMap,
                    [3]: 5,
                },
            },
        );
    });

    it('consumes only fresh presses on the claiming device', () => {
        const {rawInputs} = claim({
            rawInputs: {
                ...createPressedRawInputs({
                    deviceKey: 1,
                    milliseconds: 100,
                }),
                [0]: {
                    ...createPressedRawInputs({
                        deviceKey: 0,
                        milliseconds: 0,
                    })[0],
                    'button-1': assertWrap.isDefined(
                        createPressedRawInputs({
                            deviceKey: 0,
                            milliseconds: 100,
                        })[0]?.['button-0'],
                    ),
                },
            },
        });

        assert.deepEquals(
            {
                claimedButton: rawInputs?.[0]?.['button-0']?.isIgnoredByConsumer,
                heldButton: rawInputs?.[0]?.['button-1']?.isIgnoredByConsumer,
                otherDeviceButton: rawInputs?.[1]?.['button-0']?.isIgnoredByConsumer,
            },
            {
                claimedButton: true,
                heldButton: false,
                otherDeviceButton: false,
            },
        );
    });
});

describe(getUnclaimedDevices.name, () => {
    it('lists connected devices without a player, except the mouse', () => {
        assert.deepEquals(
            getUnclaimedDevices({
                currentInputDevices: createConnectedDevices([
                    InputDeviceKey.Keyboard,
                    InputDeviceKey.Mouse,
                    0,
                    1,
                ]),
                devicePlayerMap: {
                    [0]: 1,
                },
            }).map((device) => device.deviceKey),
            [
                1,
                InputDeviceKey.Keyboard,
            ],
        );
    });
});

describe('unset devicePlayerMap', () => {
    it('lets every device control player one', async () => {
        const engine = new AnthaEngine<AnthaInputBindingsModState<'fire'>>({
            initState: {
                bindingAssignments: {
                    [InputDeviceType.Gamepad]: {
                        fire: [
                            {
                                inputName: 'button-0',
                                direction: InputDirection.Positive,
                            },
                        ],
                    },
                },
                rawInputs: {
                    ...createPressedRawInputs({
                        deviceKey: 0,
                        milliseconds: 0,
                    }),
                    ...createPressedRawInputs({
                        deviceKey: 7,
                        milliseconds: 0,
                    }),
                },
            },
            mods: [
                createAnthaInputBindingsMod<'fire'>(),
            ],
        });

        await engine.runSingleTick();

        assert.deepEquals(
            {
                devicePlayerMap: engine.state.devicePlayerMap,
                playerPositions: Object.keys(engine.state.activeBindings || {}),
                pressedInputCount: engine.state.activeBindings?.[1]?.fire?.rawInputs.length,
            },
            {
                devicePlayerMap: undefined,
                playerPositions: [
                    '1',
                ],
                pressedInputCount: 2,
            },
        );
    });
});

describe('playerBindingOverrides', () => {
    it('replaces the shared assignments for only the overridden player', async () => {
        const engine = new AnthaEngine<AnthaInputBindingsModState<'fire'>>({
            initState: {
                bindingAssignments: {
                    [InputDeviceType.Gamepad]: {
                        fire: [
                            {
                                inputName: 'button-0',
                                direction: InputDirection.Positive,
                            },
                        ],
                    },
                },
                playerBindingOverrides: {
                    [6]: {
                        [InputDeviceType.Gamepad]: {
                            fire: [
                                {
                                    inputName: 'button-1',
                                    direction: InputDirection.Positive,
                                },
                            ],
                        },
                    },
                },
                devicePlayerMap: {
                    [4]: 5,
                    [5]: 6,
                },
                rawInputs: {
                    ...createPressedRawInputs({
                        deviceKey: 4,
                        milliseconds: 0,
                    }),
                    ...createPressedRawInputs({
                        deviceKey: 5,
                        milliseconds: 0,
                    }),
                },
            },
            mods: [
                createAnthaInputBindingsMod<'fire'>(),
            ],
        });

        await engine.runSingleTick();

        assert.deepEquals(
            {
                player5: engine.state.activeBindings?.[5]?.fire?.rawInputs.length,
                player6: engine.state.activeBindings?.[6]?.fire?.rawInputs.length,
            },
            {
                player5: 1,
                player6: undefined,
            },
        );
    });
});

describe(getPlayerBindingAssignments.name, () => {
    const bindingAssignments = {
        [InputDeviceType.Gamepad]: {
            fire: [
                {
                    inputName: 'button-0',
                    direction: InputDirection.Positive,
                },
            ],
            jump: [
                {
                    inputName: 'button-1',
                    direction: InputDirection.Positive,
                },
            ],
        },
    };

    itCases(getPlayerBindingAssignments<'fire' | 'jump'>, [
        {
            it: 'returns the shared assignments for a player without overrides',
            input: {
                bindingAssignments,
                playerBindingOverrides: {
                    [2]: {
                        [InputDeviceType.Gamepad]: {
                            fire: [
                                {
                                    inputName: 'button-2',
                                    direction: InputDirection.Positive,
                                },
                            ],
                        },
                    },
                },
                playerPosition: 1,
            },
            expect: bindingAssignments,
        },
        {
            it: 'replaces only overridden binding names and adds new device types',
            input: {
                bindingAssignments,
                playerBindingOverrides: {
                    [2]: {
                        [InputDeviceType.Gamepad]: {
                            fire: [
                                {
                                    inputName: 'button-2',
                                    direction: InputDirection.Positive,
                                },
                            ],
                        },
                        [InputDeviceType.Keyboard]: {
                            jump: [
                                {
                                    inputName: 'Space',
                                    direction: InputDirection.Positive,
                                },
                            ],
                        },
                    },
                },
                playerPosition: 2,
            },
            expect: {
                [InputDeviceType.Gamepad]: {
                    fire: [
                        {
                            inputName: 'button-2',
                            direction: InputDirection.Positive,
                        },
                    ],
                    jump: [
                        {
                            inputName: 'button-1',
                            direction: InputDirection.Positive,
                        },
                    ],
                },
                [InputDeviceType.Keyboard]: {
                    jump: [
                        {
                            inputName: 'Space',
                            direction: InputDirection.Positive,
                        },
                    ],
                },
            },
        },
    ]);
});

describe(releasePlayerDevices.name, () => {
    it('removes every device of the released players', () => {
        const state: Partial<SelectFrom<AnthaInputBindingsModState, {devicePlayerMap: true}>> = {
            devicePlayerMap: {
                [InputDeviceKey.Keyboard]: 1,
                [InputDeviceKey.Mouse]: 1,
                [0]: 2,
            },
        };

        releasePlayerDevices({
            playerPositions: [
                1,
            ],
            state,
        });

        assert.deepEquals(state.devicePlayerMap, {
            [0]: 2,
        });
    });

    it('leaves an empty map when none was set', () => {
        const state: Partial<SelectFrom<AnthaInputBindingsModState, {devicePlayerMap: true}>> = {};

        releasePlayerDevices({
            playerPositions: [
                1,
            ],
            state,
        });

        assert.deepEquals(state.devicePlayerMap, {});
    });
});

describe('multiple devices per player', () => {
    it('combines bindings from every device mapped to one player', async () => {
        const engine = new AnthaEngine<AnthaInputBindingsModState<'fire'>>({
            initState: {
                bindingAssignments: {
                    [InputDeviceType.Gamepad]: {
                        fire: [
                            {
                                inputName: 'button-0',
                                direction: InputDirection.Positive,
                            },
                        ],
                    },
                },
                devicePlayerMap: {
                    [0]: 1,
                    [1]: 1,
                },
                rawInputs: {
                    ...createPressedRawInputs({
                        deviceKey: 0,
                        milliseconds: 0,
                    }),
                    ...createPressedRawInputs({
                        deviceKey: 1,
                        milliseconds: 0,
                    }),
                    ...createPressedRawInputs({
                        deviceKey: 2,
                        milliseconds: 0,
                    }),
                },
            },
            mods: [
                createAnthaInputBindingsMod<'fire'>(),
            ],
        });

        await engine.runSingleTick();

        assert.isLengthExactly(
            assertWrap.isDefined(engine.state.activeBindings?.[1]?.fire).rawInputs,
            2,
        );
    });
});
