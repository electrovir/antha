import {KnownInput} from '@antha/gamepad-type';
import {LocalPlayerPosition} from '@antha/util';
import {arrayToObject, getEnumValues, mapObjectValues} from '@augment-vir/common';
import {InputDeviceType} from 'input-device-handler';
import {InputDirection} from '../raw-inputs/raw-input.js';
import {defaultMenuNavBindings, type MenuNavBinding} from './antha-menu.mod.js';
import {type DirectionalBindingNames} from './directional-input.js';
import {
    type BindingAssignment,
    type BindingAssignments,
    type DeviceTypeBindingAssignments,
    type PlayersBindingAssignments,
} from './player-bindings.js';

const keyboardDirectionalBindings: Record<
    keyof DirectionalBindingNames<string>,
    BindingAssignment[]
> = {
    down: [
        {
            direction: InputDirection.Positive,
            inputName: 'button-KeyS',
        },
        {
            direction: InputDirection.Positive,
            inputName: 'button-ArrowDown',
        },
    ],
    left: [
        {
            direction: InputDirection.Positive,
            inputName: 'button-KeyA',
        },
        {
            direction: InputDirection.Positive,
            inputName: 'button-ArrowLeft',
        },
    ],
    right: [
        {
            direction: InputDirection.Positive,
            inputName: 'button-KeyD',
        },
        {
            direction: InputDirection.Positive,
            inputName: 'button-ArrowRight',
        },
    ],
    up: [
        {
            direction: InputDirection.Positive,
            inputName: 'button-KeyW',
        },
        {
            direction: InputDirection.Positive,
            inputName: 'button-ArrowUp',
        },
    ],
};

function createDirectionalBindings<BindingName extends string>(
    directionalBindingNames: Readonly<DirectionalBindingNames<BindingName>>,
): Record<InputDeviceType.Gamepad | InputDeviceType.Keyboard, BindingAssignments> {
    const directions = [
        {
            bindingName: directionalBindingNames.down,
            gamepadBindings: [
                {
                    direction: InputDirection.Positive,
                    inputName: KnownInput.DPadDown,
                },
                {
                    direction: InputDirection.Positive,
                    inputName: KnownInput.LeftStickY,
                },
                {
                    direction: InputDirection.Positive,
                    inputName: KnownInput.RightStickY,
                },
            ],
            keyboardBindings: keyboardDirectionalBindings.down,
        },
        {
            bindingName: directionalBindingNames.left,
            gamepadBindings: [
                {
                    direction: InputDirection.Positive,
                    inputName: KnownInput.DPadLeft,
                },
                {
                    direction: InputDirection.Negative,
                    inputName: KnownInput.LeftStickX,
                },
                {
                    direction: InputDirection.Negative,
                    inputName: KnownInput.RightStickX,
                },
            ],
            keyboardBindings: keyboardDirectionalBindings.left,
        },
        {
            bindingName: directionalBindingNames.right,
            gamepadBindings: [
                {
                    direction: InputDirection.Positive,
                    inputName: KnownInput.DPadRight,
                },
                {
                    direction: InputDirection.Positive,
                    inputName: KnownInput.LeftStickX,
                },
                {
                    direction: InputDirection.Positive,
                    inputName: KnownInput.RightStickX,
                },
            ],
            keyboardBindings: keyboardDirectionalBindings.right,
        },
        {
            bindingName: directionalBindingNames.up,
            gamepadBindings: [
                {
                    direction: InputDirection.Positive,
                    inputName: KnownInput.DPadUp,
                },
                {
                    direction: InputDirection.Negative,
                    inputName: KnownInput.LeftStickY,
                },
                {
                    direction: InputDirection.Negative,
                    inputName: KnownInput.RightStickY,
                },
            ],
            keyboardBindings: keyboardDirectionalBindings.up,
        },
    ];

    return {
        [InputDeviceType.Gamepad]: arrayToObject(directions, ({bindingName, gamepadBindings}) => {
            return {
                key: bindingName,
                value: gamepadBindings,
            };
        }),
        [InputDeviceType.Keyboard]: arrayToObject(directions, ({bindingName, keyboardBindings}) => {
            return {
                key: bindingName,
                value: keyboardBindings,
            };
        }),
    };
}

/**
 * Inputs for one button binding in {@link createDefaultLocalPlayerBindings}.
 *
 * @category Internal
 */
export type DefaultButtonBindingInputs = {
    gamepadInputNames: ReadonlyArray<KnownInput>;
    /** Keyboard input names, like `'button-Space'`. */
    keyboardInputNames: ReadonlyArray<string>;
};

const buttonInputNamesKeys = {
    [InputDeviceType.Gamepad]: 'gamepadInputNames',
    [InputDeviceType.Keyboard]: 'keyboardInputNames',
} as const satisfies Record<
    InputDeviceType.Gamepad | InputDeviceType.Keyboard,
    keyof DefaultButtonBindingInputs
>;

function createButtonBindings(
    buttonBindings:
        | Readonly<Record<string, Readonly<DefaultButtonBindingInputs> | undefined>>
        | undefined,
): Record<InputDeviceType.Gamepad | InputDeviceType.Keyboard, BindingAssignments> {
    return mapObjectValues(buttonInputNamesKeys, (_deviceType, inputNamesKey) => {
        return mapObjectValues(buttonBindings || {}, (_bindingName, buttonBindingInputs) => {
            return (buttonBindingInputs?.[inputNamesKey] || []).map((inputName) => {
                return {
                    direction: InputDirection.Positive,
                    inputName,
                } satisfies BindingAssignment;
            });
        });
    });
}

/**
 * Builds the same gamepad and keyboard movement, button, and menu bindings for all four players.
 * Which gamepad or keyboard each player actually reads comes from `devicePlayerMap`.
 *
 * @category Util
 */
export function createDefaultLocalPlayerBindings<BindingName extends string>({
    buttonBindings,
    directionalBindingNames,
}: Readonly<{
    /** Extra button bindings, each assigned to every player's gamepad and keyboard. */
    buttonBindings?:
        | Readonly<Partial<Record<BindingName, Readonly<DefaultButtonBindingInputs> | undefined>>>
        | undefined;
    directionalBindingNames: Readonly<DirectionalBindingNames<BindingName>>;
}>) {
    const directionalBindings = createDirectionalBindings(directionalBindingNames);
    const buttonBindingAssignments = createButtonBindings(buttonBindings);

    return arrayToObject(getEnumValues(LocalPlayerPosition), (playerPosition) => {
        return {
            key: playerPosition,
            /** A fresh object per player, so rebinding one player leaves the others alone. */
            value: mapObjectValues(buttonInputNamesKeys, (deviceType) => {
                return {
                    ...directionalBindings[deviceType],
                    ...buttonBindingAssignments[deviceType],
                    ...defaultMenuNavBindings[deviceType],
                };
            }) satisfies DeviceTypeBindingAssignments as DeviceTypeBindingAssignments<
                BindingName | MenuNavBinding
            >,
        };
    }) satisfies PlayersBindingAssignments<BindingName | MenuNavBinding>;
}
