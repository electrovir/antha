import {KnownInput} from '@antha/gamepad-type';
import {LocalPlayerPosition} from '@antha/util';
import {assert} from '@augment-vir/assert';
import {getObjectTypedKeys} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {InputDeviceType} from 'input-device-handler';
import {InputDirection} from '../raw-inputs/raw-input.js';
import {MenuNavBinding} from './antha-menu.mod.js';
import {createDefaultLocalPlayerBindings} from './local-player-bindings.js';

enum PlayerAction {
    Jump = 'jump',
    Down = 'move-down',
    Left = 'move-left',
    Right = 'move-right',
    Up = 'move-up',
}

const directionalBindingNames = {
    down: PlayerAction.Down,
    left: PlayerAction.Left,
    right: PlayerAction.Right,
    up: PlayerAction.Up,
};

describe(createDefaultLocalPlayerBindings.name, () => {
    it('gives every player equal but separate bindings', () => {
        const bindingAssignments = createDefaultLocalPlayerBindings({
            directionalBindingNames,
        });

        assert.deepEquals(
            {
                playerPositions: getObjectTypedKeys(bindingAssignments),
                playerFourBindings: bindingAssignments[LocalPlayerPosition.Four],
                isSeparate:
                    bindingAssignments[LocalPlayerPosition.Four] !==
                    bindingAssignments[LocalPlayerPosition.One],
            },
            {
                playerPositions: [
                    LocalPlayerPosition.One,
                    LocalPlayerPosition.Two,
                    LocalPlayerPosition.Three,
                    LocalPlayerPosition.Four,
                ],
                playerFourBindings: bindingAssignments[LocalPlayerPosition.One],
                isSeparate: true,
            },
        );
    });

    it('splits directional and menu bindings by device type', () => {
        const playerBindings = createDefaultLocalPlayerBindings({
            directionalBindingNames,
        })[LocalPlayerPosition.One];

        assert.deepEquals(
            {
                gamepadUp: playerBindings?.[InputDeviceType.Gamepad]?.[PlayerAction.Up],
                keyboardMenuExit:
                    playerBindings?.[InputDeviceType.Keyboard]?.[MenuNavBinding.MenuExit],
            },
            {
                gamepadUp: [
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
                keyboardMenuExit: [
                    {
                        direction: InputDirection.Positive,
                        inputName: 'button-Escape',
                    },
                ],
            },
        );
    });

    it('assigns button bindings to each device type', () => {
        const playerBindings = createDefaultLocalPlayerBindings({
            buttonBindings: {
                [PlayerAction.Jump]: {
                    gamepadInputNames: [
                        KnownInput.FaceAccept,
                    ],
                    keyboardInputNames: [
                        'button-Space',
                    ],
                },
            },
            directionalBindingNames,
        })[LocalPlayerPosition.One];

        assert.deepEquals(
            {
                gamepad: playerBindings?.[InputDeviceType.Gamepad]?.[PlayerAction.Jump],
                keyboard: playerBindings?.[InputDeviceType.Keyboard]?.[PlayerAction.Jump],
            },
            {
                gamepad: [
                    {
                        direction: InputDirection.Positive,
                        inputName: KnownInput.FaceAccept,
                    },
                ],
                keyboard: [
                    {
                        direction: InputDirection.Positive,
                        inputName: 'button-Space',
                    },
                ],
            },
        );
    });

    it('assigns no inputs to an undefined button binding', () => {
        const playerBindings = createDefaultLocalPlayerBindings({
            buttonBindings: {
                [PlayerAction.Jump]: undefined,
            },
            directionalBindingNames,
        })[LocalPlayerPosition.One];

        assert.deepEquals(
            {
                gamepad: playerBindings?.[InputDeviceType.Gamepad]?.[PlayerAction.Jump],
                keyboard: playerBindings?.[InputDeviceType.Keyboard]?.[PlayerAction.Jump],
            },
            {
                gamepad: [],
                keyboard: [],
            },
        );
    });
});
