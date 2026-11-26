import {AnthaEngine} from '@antha/engine';
import {createAnthaFpsMod} from '@antha/fps';
import {KnownInput} from '@antha/gamepad-type';
import {
    createAnthaInputBindingsMod,
    createAnthaReadRawInputMod,
    InputDeviceType,
    InputDirection,
    mapAllDevicesToPlayer,
    type PlayersBindingAssignments,
} from '@antha/input';
import {LocalPlayerPosition} from '@antha/util';
import {createUtcFullDate} from 'date-vir';
import {type AnthaDemo} from '../demo.js';

export const inputBindingsDemo: AnthaDemo = {
    demoName: 'Input bindings',
    demoPathId: 'input-bindings',
    demoSortDate: createUtcFullDate('2026-04-03T11:00:00'),
    engine() {
        return new AnthaEngine({
            mods: [
                createAnthaFpsMod({
                    hideFps: true,
                }),
                createAnthaReadRawInputMod(),
                createAnthaInputBindingsMod({
                    bindingAssignments: defaultBindings,
                    devicePlayerMap: mapAllDevicesToPlayer(LocalPlayerPosition.One),
                    debugActiveBindings: true,
                    debugBindingAssignments: true,
                }),
            ],
        });
    },
};

const defaultBindings: Readonly<PlayersBindingAssignments> = {
    [LocalPlayerPosition.One]: {
        [InputDeviceType.Keyboard]: {
            jump: [
                {
                    direction: InputDirection.Positive,
                    inputName: 'button-Space',
                },
            ],
            left: [
                {
                    direction: InputDirection.Positive,
                    inputName: 'button-KeyA',
                },
                {
                    direction: InputDirection.Positive,
                    inputName: 'button-KeyJ',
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
                    inputName: 'button-KeyL',
                },
                {
                    direction: InputDirection.Positive,
                    inputName: 'button-ArrowRight',
                },
            ],
        },
        [InputDeviceType.Gamepad]: {
            jump: [
                {
                    direction: InputDirection.Positive,
                    inputName: KnownInput.FaceAccept,
                },
            ],
            left: [
                {
                    direction: InputDirection.Positive,
                    inputName: KnownInput.DPadLeft,
                },
            ],
            right: [
                {
                    direction: InputDirection.Positive,
                    inputName: KnownInput.DPadRight,
                },
            ],
        },
    },
};
