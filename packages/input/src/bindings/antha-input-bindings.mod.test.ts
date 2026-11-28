import {AnthaEngine, createEngineTime} from '@antha/engine';
import {LocalPlayerPosition} from '@antha/util';
import {assert, assertWrap} from '@augment-vir/assert';
import {arrayToObject, selectFrom, type PartialWithUndefined} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {
    createButtonName,
    GamepadInputDeviceKey,
    InputDeviceKey,
    inputDeviceKeyToInputDeviceType,
    InputDeviceType,
} from 'input-device-handler';
import {InputDirection, type RawInput, type RawInputs} from '../raw-inputs/raw-input.js';
import {
    createAnthaInputBindingsMod,
    releasePlayerDevices,
    type AnthaInputBindingsModState,
} from './antha-input-bindings.mod.js';
import {mapAllDevicesToPlayer} from './player-bindings.js';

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
            [LocalPlayerPosition.One]: {
                [InputDeviceType.Keyboard]: {
                    moveUp: [
                        {
                            inputName: 'button-keyW',
                            direction: InputDirection.Positive,
                        },
                    ],
                },
            },
        };
        engine.state.devicePlayerMap = {
            [InputDeviceKey.Keyboard]: LocalPlayerPosition.One,
        };

        await engine.runSingleTick();

        const activeBinding = assertWrap.isDefined(
            engine.state.activeBindings?.[LocalPlayerPosition.One]?.moveUp,
        );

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
            [LocalPlayerPosition.One]: {
                [InputDeviceType.Keyboard]: {
                    moveUp: [
                        {
                            inputName: 'button-keyW',
                            direction: InputDirection.Positive,
                        },
                    ],
                },
            },
        };
        engine.state.devicePlayerMap = {
            [InputDeviceKey.Keyboard]: LocalPlayerPosition.One,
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
        assert.isDefined(engine.state.activeBindings[LocalPlayerPosition.One]?.moveUp);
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
            [LocalPlayerPosition.One]: {
                [InputDeviceType.Keyboard]: {
                    moveUp: [
                        {
                            inputName: 'button-keyW',
                            direction: InputDirection.Positive,
                        },
                    ],
                },
            },
        };
        engine.state.devicePlayerMap = {
            [InputDeviceKey.Keyboard]: LocalPlayerPosition.One,
        };

        await engine.runSingleTick();

        assert.isUndefined(engine.state.activeBindings?.[LocalPlayerPosition.One]?.moveUp);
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
            [LocalPlayerPosition.One]: {
                [InputDeviceType.Keyboard]: {
                    moveUp: [
                        {
                            inputName: 'button-keyW',
                            direction: InputDirection.Positive,
                        },
                    ],
                },
            },
        };
        engine.state.devicePlayerMap = {
            [InputDeviceKey.Keyboard]: LocalPlayerPosition.One,
        };

        await engine.runSingleTick();
        await engine.runSingleTick();

        assert.isDefined(engine.state.activeBindings?.[LocalPlayerPosition.One]?.moveUp);
        assert.isAbove(
            engine.state.activeBindings[LocalPlayerPosition.One].moveUp.holdDuration.milliseconds,
            -1,
        );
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
            [LocalPlayerPosition.One]: {
                [InputDeviceType.Keyboard]: {
                    moveUp: [
                        {
                            inputName: 'button-keyW',
                            direction: InputDirection.Positive,
                        },
                    ],
                },
            },
        };
        engine.state.devicePlayerMap = {
            [InputDeviceKey.Keyboard]: LocalPlayerPosition.One,
        };

        await engine.runSingleTick();

        assert.isUndefined(engine.state.activeBindings?.[LocalPlayerPosition.One]?.moveUp);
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
        engine.state.bindingAssignments = {
            [LocalPlayerPosition.One]: {},
        };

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
            [GamepadInputDeviceKey.Gamepad1]: {
                'button-0': {
                    consumedBy: undefined,
                    isIgnoredByConsumer: false,
                    inputName: 'button-0',
                    inputValue: 1,
                    direction: InputDirection.Positive,
                    duration: {
                        milliseconds: 0,
                    },
                    deviceKey: GamepadInputDeviceKey.Gamepad1,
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
            [LocalPlayerPosition.One]: {
                [InputDeviceType.Gamepad]: {
                    fire: [
                        {
                            inputName: 'button-0',
                            direction: InputDirection.Positive,
                        },
                    ],
                },
            },
        };
        engine.state.devicePlayerMap = {
            [GamepadInputDeviceKey.Gamepad1]: LocalPlayerPosition.One,
        };

        await engine.runSingleTick();

        assert.isDefined(engine.state.activeBindings?.[LocalPlayerPosition.One]?.fire);
        assert.strictEquals(engine.state.activeBindings[LocalPlayerPosition.One].fire.value, 1);
    });

    it('normalizes negative input values before combining matching bindings', async () => {
        const mod = createAnthaInputBindingsMod<'moveLeft'>();

        const engine = new AnthaEngine<AnthaInputBindingsModState<'moveLeft'>>({
            mods: [
                mod,
            ],
        });

        engine.state.rawInputs = {
            [GamepadInputDeviceKey.Gamepad1]: {
                'd-pad-left': {
                    consumedBy: undefined,
                    isIgnoredByConsumer: false,
                    inputName: 'd-pad-left',
                    inputValue: 1,
                    direction: InputDirection.Positive,
                    duration: {
                        milliseconds: 0,
                    },
                    deviceKey: GamepadInputDeviceKey.Gamepad1,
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
                    deviceKey: GamepadInputDeviceKey.Gamepad1,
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
            [LocalPlayerPosition.One]: {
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
            },
        };
        engine.state.devicePlayerMap = {
            [GamepadInputDeviceKey.Gamepad1]: LocalPlayerPosition.One,
        };

        await engine.runSingleTick();

        assert.strictEquals(
            engine.state.activeBindings?.[LocalPlayerPosition.One]?.moveLeft?.value,
            2,
        );
    });

    it('filters by gamepadBrand when specified', async () => {
        const mod = createAnthaInputBindingsMod<'fire'>();

        const engine = new AnthaEngine<AnthaInputBindingsModState<'fire'>>({
            mods: [
                mod,
            ],
        });

        engine.state.rawInputs = {
            [GamepadInputDeviceKey.Gamepad1]: {
                'button-0': {
                    consumedBy: undefined,
                    isIgnoredByConsumer: false,
                    inputName: 'button-0',
                    inputValue: 1,
                    direction: InputDirection.Positive,
                    duration: {
                        milliseconds: 0,
                    },
                    deviceKey: GamepadInputDeviceKey.Gamepad1,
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
            [LocalPlayerPosition.One]: {
                [InputDeviceType.Gamepad]: {
                    fire: [
                        {
                            inputName: 'button-0',
                            direction: InputDirection.Positive,
                            gamepadBrand: 'playstation',
                        },
                    ],
                },
            },
        };
        engine.state.devicePlayerMap = {
            [GamepadInputDeviceKey.Gamepad1]: LocalPlayerPosition.One,
        };

        await engine.runSingleTick();

        assert.isUndefined(engine.state.activeBindings?.[LocalPlayerPosition.One]?.fire);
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
        engine.state.bindingAssignments = {
            [LocalPlayerPosition.One]: {},
        };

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
            [LocalPlayerPosition.One]: {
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
            },
        };
        engine.state.devicePlayerMap = {
            [InputDeviceKey.Keyboard]: LocalPlayerPosition.One,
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
                Pick<KeyboardEventInit, 'key' | 'metaKey' | 'ctrlKey' | 'altKey'> & {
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
        deviceName: deviceKey,
        deviceType: inputDeviceKeyToInputDeviceType[deviceKey],
        mapped: {
            deviceName: deviceKey,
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
    return arrayToObject(deviceKeys, (deviceKey) => {
        return {
            key: deviceKey,
            value: {
                deviceKey,
                deviceName: deviceKey,
                deviceType: inputDeviceKeyToInputDeviceType[deviceKey],
            },
        };
    });
}

describe('claimPlayerOnPress', () => {
    const allDevices = [
        InputDeviceKey.Keyboard,
        InputDeviceKey.Mouse,
        GamepadInputDeviceKey.Gamepad1,
        GamepadInputDeviceKey.Gamepad2,
    ];

    async function runClaimTick(initState: Partial<AnthaInputBindingsModState>) {
        const engine = new AnthaEngine<AnthaInputBindingsModState>({
            initState: {
                claimPlayerOnPress: true,
                currentInputDevices: createConnectedDevices(allDevices),
                ...initState,
            },
            mods: [
                createAnthaInputBindingsMod(),
            ],
        });

        await engine.runSingleTick();

        return engine.state.devicePlayerMap;
    }

    it('assigns the lowest free player to a freshly pressed device', async () => {
        assert.deepEquals(
            await runClaimTick({
                devicePlayerMap: {
                    [GamepadInputDeviceKey.Gamepad1]: LocalPlayerPosition.One,
                },
                rawInputs: createPressedRawInputs({
                    deviceKey: GamepadInputDeviceKey.Gamepad2,
                    milliseconds: 0,
                }),
            }),
            {
                [GamepadInputDeviceKey.Gamepad1]: LocalPlayerPosition.One,
                [GamepadInputDeviceKey.Gamepad2]: LocalPlayerPosition.Two,
            },
        );
    });

    it('ignores held presses', async () => {
        assert.deepEquals(
            await runClaimTick({
                rawInputs: createPressedRawInputs({
                    deviceKey: GamepadInputDeviceKey.Gamepad2,
                    milliseconds: 100,
                }),
            }),
            {},
        );
    });

    it('brings the mouse along with the keyboard', async () => {
        assert.deepEquals(
            await runClaimTick({
                rawInputs: createPressedRawInputs({
                    deviceKey: InputDeviceKey.Keyboard,
                    milliseconds: 0,
                }),
            }),
            {
                [InputDeviceKey.Keyboard]: LocalPlayerPosition.One,
                [InputDeviceKey.Mouse]: LocalPlayerPosition.One,
            },
        );
    });

    it('does not let the mouse claim a player alone', async () => {
        assert.deepEquals(
            await runClaimTick({
                rawInputs: createPressedRawInputs({
                    deviceKey: InputDeviceKey.Mouse,
                    milliseconds: 0,
                }),
            }),
            {},
        );
    });

    it('frees disconnected devices', async () => {
        assert.deepEquals(
            await runClaimTick({
                currentInputDevices: createConnectedDevices([
                    InputDeviceKey.Keyboard,
                    InputDeviceKey.Mouse,
                ]),
                devicePlayerMap: {
                    [GamepadInputDeviceKey.Gamepad1]: LocalPlayerPosition.One,
                },
            }),
            {},
        );
    });

    it('leaves the map alone when claiming is disabled', async () => {
        assert.deepEquals(
            await runClaimTick({
                claimPlayerOnPress: false,
                devicePlayerMap: {},
                rawInputs: createPressedRawInputs({
                    deviceKey: GamepadInputDeviceKey.Gamepad1,
                    milliseconds: 0,
                }),
            }),
            {},
        );
    });

    it('maps every device to player one when the map is unset and claiming is disabled', async () => {
        assert.deepEquals(
            await runClaimTick({
                claimPlayerOnPress: false,
            }),
            mapAllDevicesToPlayer(LocalPlayerPosition.One),
        );
    });

    it('ignores presses owned by another raw input consumer', async () => {
        assert.deepEquals(
            await runClaimTick({
                rawInputs: createPressedRawInputs({
                    deviceKey: InputDeviceKey.Keyboard,
                    isIgnoredByConsumer: true,
                    milliseconds: 0,
                }),
            }),
            {},
        );
    });

    it('claims without connected device tracking', async () => {
        const engine = new AnthaEngine<AnthaInputBindingsModState>({
            initState: {
                claimPlayerOnPress: true,
                rawInputs: createPressedRawInputs({
                    deviceKey: GamepadInputDeviceKey.Gamepad1,
                    milliseconds: 0,
                }),
            },
            mods: [
                createAnthaInputBindingsMod(),
            ],
        });

        await engine.runSingleTick();

        assert.deepEquals(engine.state.devicePlayerMap, {
            [GamepadInputDeviceKey.Gamepad1]: LocalPlayerPosition.One,
        });
    });

    it('leaves a device unclaimed when every player is taken', async () => {
        const takenDevicePlayerMap = {
            [InputDeviceKey.Keyboard]: LocalPlayerPosition.One,
            [GamepadInputDeviceKey.Gamepad1]: LocalPlayerPosition.Two,
            [GamepadInputDeviceKey.Gamepad2]: LocalPlayerPosition.Three,
            [GamepadInputDeviceKey.Gamepad3]: LocalPlayerPosition.Four,
        };

        assert.deepEquals(
            await runClaimTick({
                currentInputDevices: createConnectedDevices([
                    InputDeviceKey.Keyboard,
                    GamepadInputDeviceKey.Gamepad1,
                    GamepadInputDeviceKey.Gamepad2,
                    GamepadInputDeviceKey.Gamepad3,
                    GamepadInputDeviceKey.Gamepad4,
                ]),
                devicePlayerMap: takenDevicePlayerMap,
                rawInputs: createPressedRawInputs({
                    deviceKey: GamepadInputDeviceKey.Gamepad4,
                    milliseconds: 0,
                }),
            }),
            takenDevicePlayerMap,
        );
    });

    it('consumes only fresh presses on the claiming device', async () => {
        const engine = new AnthaEngine<AnthaInputBindingsModState>({
            initState: {
                claimPlayerOnPress: true,
                currentInputDevices: createConnectedDevices(allDevices),
                rawInputs: {
                    ...createPressedRawInputs({
                        deviceKey: GamepadInputDeviceKey.Gamepad2,
                        milliseconds: 100,
                    }),
                    [GamepadInputDeviceKey.Gamepad1]: {
                        ...createPressedRawInputs({
                            deviceKey: GamepadInputDeviceKey.Gamepad1,
                            milliseconds: 0,
                        })[GamepadInputDeviceKey.Gamepad1],
                        'button-1': assertWrap.isDefined(
                            createPressedRawInputs({
                                deviceKey: GamepadInputDeviceKey.Gamepad1,
                                milliseconds: 100,
                            })[GamepadInputDeviceKey.Gamepad1]?.['button-0'],
                        ),
                    },
                },
            },
            mods: [
                createAnthaInputBindingsMod(),
            ],
        });

        await engine.runSingleTick();

        assert.deepEquals(
            {
                claimedButton:
                    engine.state.rawInputs?.[GamepadInputDeviceKey.Gamepad1]?.['button-0']
                        ?.isIgnoredByConsumer,
                heldButton:
                    engine.state.rawInputs?.[GamepadInputDeviceKey.Gamepad1]?.['button-1']
                        ?.isIgnoredByConsumer,
                otherDeviceButton:
                    engine.state.rawInputs?.[GamepadInputDeviceKey.Gamepad2]?.['button-0']
                        ?.isIgnoredByConsumer,
            },
            {
                claimedButton: true,
                heldButton: false,
                otherDeviceButton: false,
            },
        );
    });

    it('consumes the press that claims a player', async () => {
        const engine = new AnthaEngine<AnthaInputBindingsModState<'pause'>>({
            initState: {
                claimPlayerOnPress: true,
                currentInputDevices: createConnectedDevices(allDevices),
                rawInputs: createPressedRawInputs({
                    deviceKey: GamepadInputDeviceKey.Gamepad1,
                    milliseconds: 0,
                }),
                bindingAssignments: {
                    [LocalPlayerPosition.One]: {
                        [InputDeviceType.Gamepad]: {
                            pause: [
                                {
                                    inputName: 'button-0',
                                    direction: InputDirection.Positive,
                                },
                            ],
                        },
                    },
                },
            },
            mods: [
                createAnthaInputBindingsMod<'pause'>(),
            ],
        });

        await engine.runSingleTick();

        assert.deepEquals(
            {
                devicePlayerMap: engine.state.devicePlayerMap,
                activeBindings: engine.state.activeBindings,
                claimingPress: selectFrom(
                    assertWrap.isDefined(
                        engine.state.rawInputs?.[GamepadInputDeviceKey.Gamepad1]?.['button-0'],
                    ),
                    {
                        isIgnoredByConsumer: true,
                    },
                ),
            },
            {
                devicePlayerMap: {
                    [GamepadInputDeviceKey.Gamepad1]: LocalPlayerPosition.One,
                },
                activeBindings: {
                    [LocalPlayerPosition.One]: {},
                },
                claimingPress: {
                    isIgnoredByConsumer: true,
                },
            },
        );
    });
});

describe(releasePlayerDevices.name, () => {
    it('removes every device of the released players', () => {
        const state: Partial<Pick<AnthaInputBindingsModState, 'devicePlayerMap'>> = {
            devicePlayerMap: {
                [InputDeviceKey.Keyboard]: LocalPlayerPosition.One,
                [InputDeviceKey.Mouse]: LocalPlayerPosition.One,
                [GamepadInputDeviceKey.Gamepad1]: LocalPlayerPosition.Two,
            },
        };

        releasePlayerDevices({
            playerPositions: [
                LocalPlayerPosition.One,
            ],
            state,
        });

        assert.deepEquals(state.devicePlayerMap, {
            [GamepadInputDeviceKey.Gamepad1]: LocalPlayerPosition.Two,
        });
    });

    it('leaves an empty map when none was set', () => {
        const state: Partial<Pick<AnthaInputBindingsModState, 'devicePlayerMap'>> = {};

        releasePlayerDevices({
            playerPositions: [
                LocalPlayerPosition.One,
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
                    [LocalPlayerPosition.One]: {
                        [InputDeviceType.Gamepad]: {
                            fire: [
                                {
                                    inputName: 'button-0',
                                    direction: InputDirection.Positive,
                                },
                            ],
                        },
                    },
                },
                devicePlayerMap: {
                    [GamepadInputDeviceKey.Gamepad1]: LocalPlayerPosition.One,
                    [GamepadInputDeviceKey.Gamepad2]: LocalPlayerPosition.One,
                },
                rawInputs: {
                    ...createPressedRawInputs({
                        deviceKey: GamepadInputDeviceKey.Gamepad1,
                        milliseconds: 0,
                    }),
                    ...createPressedRawInputs({
                        deviceKey: GamepadInputDeviceKey.Gamepad2,
                        milliseconds: 0,
                    }),
                    ...createPressedRawInputs({
                        deviceKey: GamepadInputDeviceKey.Gamepad3,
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
            assertWrap.isDefined(engine.state.activeBindings?.[LocalPlayerPosition.One]?.fire)
                .rawInputs,
            2,
        );
    });
});
