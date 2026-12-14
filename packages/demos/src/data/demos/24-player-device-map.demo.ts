import {AnthaEngine, defineAnthaMod} from '@antha/engine';
import {createAnthaFpsMod} from '@antha/fps';
import {getGamepadInputIcons, keyboardInputIcons, KnownInput} from '@antha/gamepad-type';
import {
    claimPlayerDevices,
    createAnthaInputBindingsMod,
    createAnthaReadRawInputMod,
    defaultMenuNavBindings,
    getUnclaimedDevices,
    InputDeviceType,
    InputDirection,
    MenuNavBinding,
    NonGamepadInputDeviceKey,
    readGamepadMatcher,
    releasePlayerDevices,
    type AnthaInputBindingsModState,
    type AnthaReadRawInputModState,
} from '@antha/input';
import {check} from '@augment-vir/assert';
import {
    getObjectTypedEntries,
    getObjectTypedValues,
    removeDuplicates,
    type SelectFrom,
} from '@augment-vir/common';
import {convertDuration, createUtcFullDate} from 'date-vir';
import {css, html} from 'element-vir';
import {ViraIcon, type ViraIconSvg} from 'vira';
import {type AnthaDemo} from '../demo.js';

/** Takes the raw object key: object keys are always strings, even for numeric gamepad keys. */
function getDeviceLabel(deviceKey: string) {
    return check.isEnumValue(deviceKey, NonGamepadInputDeviceKey)
        ? deviceKey
        : `gamepad ${Number(deviceKey) + 1}`;
}

const joinKeyboardInput = 'button-Enter';
const joinInputs = {
    [InputDeviceType.Gamepad]: [
        {
            direction: InputDirection.Positive,
            inputName: KnownInput.FaceAccept,
        },
    ],
    [InputDeviceType.Keyboard]: [
        {
            direction: InputDirection.Positive,
            inputName: joinKeyboardInput,
        },
    ],
};

/**
 * The join button's icons for each device that can still join. Identical gamepads share one icon
 * set.
 */
function getJoinIconSets(
    state: Partial<
        AnthaInputBindingsModState<MenuNavBinding> &
            SelectFrom<AnthaReadRawInputModState, {gamepadMatcher: true}>
    >,
) {
    const iconSets = getUnclaimedDevices(state)
        .map((device): ReadonlyArray<ViraIconSvg> => {
            if (device.deviceType === InputDeviceType.Keyboard) {
                return keyboardInputIcons[joinKeyboardInput] || [];
            }

            return getGamepadInputIcons({
                ...readGamepadMatcher(state).findModel(device),
                input: KnownInput.FaceAccept,
            });
        })
        .filter((iconSet) => iconSet.length);

    return removeDuplicates(iconSets, (iconSet) => iconSet.map((icon) => icon.name).join());
}

function renderJoinPrompt(iconSets: ReadonlyArray<ReadonlyArray<ViraIconSvg>>) {
    if (!iconSets.length) {
        return undefined;
    }

    return html`
        <p
            style=${css`
                align-items: center;
                display: flex;
                gap: 8px;
            `}
        >
            Join with
            ${iconSets.map((iconSet, index) => {
                return html`
                    ${index ? '/' : ''}
                    ${iconSet.map((icon) => {
                        return html`
                            <${ViraIcon.assign({
                                fitContainer: true,
                                icon,
                            })}
                                style=${css`
                                    height: 32px;
                                    width: 32px;
                                `}
                            ></${ViraIcon}>
                        `;
                    })}
                `;
            })}
        </p>
    `;
}

const playerDeviceMapDemoMod = defineAnthaMod<
    AnthaInputBindingsModState<MenuNavBinding> &
        SelectFrom<AnthaReadRawInputModState, {gamepadMatcher: true}>
>({
    modName: 'player-device-map-demo',
    execute({state}) {
        claimPlayerDevices({
            joinInputs,
            state,
        });

        const joinedPlayerPositions = removeDuplicates(
            getObjectTypedValues(state.devicePlayerMap || {}),
        ).sort((first, second) => first - second);

        const leavingPlayers = joinedPlayerPositions.filter((playerPosition) => {
            const exitHoldDuration =
                state.activeBindings?.[playerPosition]?.[MenuNavBinding.MenuExit]?.holdDuration;

            return (
                !!exitHoldDuration &&
                exitHoldDuration.milliseconds >=
                    convertDuration(
                        {
                            seconds: 1,
                        },
                        {
                            milliseconds: true,
                        },
                    ).milliseconds
            );
        });

        if (leavingPlayers.length) {
            releasePlayerDevices({
                playerPositions: leavingPlayers,
                state,
            });
        }

        const playerRows = joinedPlayerPositions.map((playerPosition) => {
            const devices = Object.entries(state.devicePlayerMap || {})
                .filter(
                    ([
                        ,
                        devicePlayerPosition,
                    ]) => devicePlayerPosition === playerPosition,
                )
                .map(([deviceKey]) => getDeviceLabel(deviceKey));
            const pressedBindings = getObjectTypedEntries(
                state.activeBindings?.[playerPosition] || {},
            ).map(([bindingName]) => bindingName);

            return html`
                <tr>
                    <th>Player ${playerPosition}</th>
                    <td>${devices.join(' + ')}</td>
                    <td>${pressedBindings.join(', ')}</td>
                </tr>
            `;
        });

        return html`
            <div
                style=${css`
                    padding: 16px;
                `}
            >
                <p>
                    Each keyboard or gamepad joins as the next free player. Hold menu-exit (Escape
                    or the cancel button) to leave.
                </p>
                ${renderJoinPrompt(getJoinIconSets(state))}
                <table>
                    <tbody>${playerRows}</tbody>
                </table>
            </div>
        `;
    },
});

export const playerDeviceMapDemo: AnthaDemo = {
    demoName: 'Player device map',
    demoPathId: 'player-device-map',
    demoSortDate: createUtcFullDate('2026-11-26'),
    engine() {
        return new AnthaEngine<AnthaInputBindingsModState<MenuNavBinding>>({
            initState: {
                devicePlayerMap: {},
            },
            mods: [
                createAnthaFpsMod({
                    hideFps: true,
                }),
                createAnthaReadRawInputMod(),
                createAnthaInputBindingsMod<MenuNavBinding>({
                    bindingAssignments: defaultMenuNavBindings,
                }),
                playerDeviceMapDemoMod,
            ],
        });
    },
};
