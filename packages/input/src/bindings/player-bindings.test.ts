import {LocalPlayerPosition} from '@antha/util';
import {assert} from '@augment-vir/assert';
import {selectFrom} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {GamepadInputDeviceKey, InputDeviceKey, InputDeviceType} from 'input-device-handler';
import {checkValidShape} from 'object-shape-tester';
import {InputDirection} from '../raw-inputs/raw-input.js';
import {
    actOnBinding,
    filterToAllowedActions,
    mapAllDevicesToPlayer,
    markBindingActed,
    playersBindingAssignmentsShape,
    type ActiveBinding,
} from './player-bindings.js';

const testBindingAssignment = {
    direction: InputDirection.Positive,
    inputName: 'button-Space',
};

describe('playersBindingAssignmentsShape', () => {
    it('accepts valid assignments', () => {
        assert.isTrue(
            checkValidShape(
                {
                    [LocalPlayerPosition.One]: {
                        [InputDeviceType.Keyboard]: {
                            jump: [
                                {
                                    direction: InputDirection.Positive,
                                    inputName: 'button-Space',
                                },
                            ],
                        },
                    },
                },
                playersBindingAssignmentsShape,
            ),
        );
    });

    it('rejects invalid assignments', () => {
        assert.isFalse(
            checkValidShape(
                {
                    [LocalPlayerPosition.One]: {
                        [InputDeviceType.Keyboard]: {
                            customAction: [
                                {
                                    direction: InputDirection.Positive,
                                    inputName: '',
                                },
                            ],
                        },
                    },
                },
                playersBindingAssignmentsShape,
            ),
        );
    });
});

describe(mapAllDevicesToPlayer.name, () => {
    it('maps the keyboard, the mouse, and every gamepad to the player', () => {
        const devicePlayerMap = mapAllDevicesToPlayer(LocalPlayerPosition.Two);

        assert.deepEquals(
            selectFrom(devicePlayerMap, {
                [InputDeviceKey.Keyboard]: true,
                [InputDeviceKey.Mouse]: true,
                [GamepadInputDeviceKey.Gamepad1]: true,
                [GamepadInputDeviceKey.Gamepad4]: true,
            }),
            {
                [InputDeviceKey.Keyboard]: LocalPlayerPosition.Two,
                [InputDeviceKey.Mouse]: LocalPlayerPosition.Two,
                [GamepadInputDeviceKey.Gamepad1]: LocalPlayerPosition.Two,
                [GamepadInputDeviceKey.Gamepad4]: LocalPlayerPosition.Two,
            },
        );
    });
});

describe(filterToAllowedActions.name, () => {
    it('removes assignments for unsupported binding names', () => {
        assert.deepEquals(
            filterToAllowedActions({
                allowedBindingNames: [
                    'jump',
                ],
                bindingAssignments: {
                    [LocalPlayerPosition.One]: {
                        [InputDeviceType.Keyboard]: {
                            jump: [testBindingAssignment],
                            unsupportedAction: [testBindingAssignment],
                        },
                    },
                },
            }),
            {
                [LocalPlayerPosition.One]: {
                    [InputDeviceType.Keyboard]: {
                        jump: [testBindingAssignment],
                    },
                },
            },
        );
    });
});

describe(markBindingActed.name, () => {
    it('marks an unused press as acted upon at its current hold duration', () => {
        const activeBinding = {
            actCount: 0,
            holdDuration: {
                milliseconds: 40,
            },
            lastActDuration: {
                milliseconds: 0,
            },
            rawInputs: [],
            value: 1,
        };

        markBindingActed(activeBinding);

        assert.deepEquals(
            selectFrom(activeBinding, {
                actCount: true,
                lastActDuration: true,
            }),
            {
                actCount: 1,
                lastActDuration: {
                    milliseconds: 40,
                },
            },
        );
    });

    it('leaves an already acted upon press alone', () => {
        const activeBinding = {
            actCount: 3,
            holdDuration: {
                milliseconds: 400,
            },
            lastActDuration: {
                milliseconds: 300,
            },
            rawInputs: [],
            value: 1,
        };

        markBindingActed(activeBinding);

        assert.deepEquals(
            selectFrom(activeBinding, {
                actCount: true,
                lastActDuration: true,
            }),
            {
                actCount: 3,
                lastActDuration: {
                    milliseconds: 300,
                },
            },
        );
    });
});

describe(actOnBinding.name, () => {
    const repeat = {
        interval: {
            milliseconds: 50,
        },
        threshold: {
            milliseconds: 200,
        },
    };

    /** Acts on a binding at each hold duration and returns which ones acted. */
    function holdBinding({
        holdMs,
        repeat,
    }: Readonly<{
        holdMs: ReadonlyArray<number>;
        repeat?: Parameters<typeof actOnBinding>[0]['repeat'];
    }>) {
        const activeBinding: ActiveBinding = {
            actCount: 0,
            holdDuration: {
                milliseconds: 0,
            },
            lastActDuration: {
                milliseconds: 0,
            },
            rawInputs: [],
            value: 1,
        };

        return holdMs.filter((milliseconds) => {
            activeBinding.holdDuration = {
                milliseconds,
            };

            return actOnBinding({
                activeBinding,
                repeat,
            });
        });
    }

    it('acts only once per press without repeat', () => {
        assert.deepEquals(
            holdBinding({
                holdMs: [
                    0,
                    100,
                    300,
                    1000,
                ],
            }),
            [
                0,
            ],
        );
    });

    it('repeats after the threshold at each interval', () => {
        assert.deepEquals(
            holdBinding({
                holdMs: [
                    0,
                    150,
                    210,
                    240,
                    270,
                    300,
                    330,
                ],
                repeat,
            }),
            [
                0,
                210,
                270,
                330,
            ],
        );
    });

    it('does nothing without a binding', () => {
        assert.isFalse(
            actOnBinding({
                activeBinding: undefined,
                repeat,
            }),
        );
    });
});
