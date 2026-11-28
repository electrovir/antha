import {AnthaEngine, defineAnthaMod} from '@antha/engine';
import {createAnthaFpsMod} from '@antha/fps';
import {
    findMatchingGamepadModel,
    getGamepadInputIcons,
    keyboardInputIcons,
    KnownInput,
} from '@antha/gamepad-type';
import {
    claimPlayerDevices,
    createAnthaInputBindingsMod,
    createAnthaReadRawInputMod,
    defaultMenuNavBindings,
    getUnclaimedDevices,
    InputDeviceKey,
    InputDeviceType,
    InputDirection,
    MenuNavBinding,
    releasePlayerDevices,
    type AnthaInputBindingsModState,
} from '@antha/input';
import {LocalPlayerPosition} from '@antha/util';
import {
    arrayToObject,
    getEnumValues,
    getObjectTypedEntries,
    getObjectTypedValues,
    removeDuplicates,
} from '@augment-vir/common';
import {convertDuration, createUtcFullDate} from 'date-vir';
import {css, html} from 'element-vir';
import {ViraIcon, type ViraIconSvg} from 'vira';
import {type AnthaDemo} from '../demo.js';

const deviceLabels: Record<InputDeviceKey, string> = {
    [InputDeviceKey.Gamepad1]: 'gamepad 1',
    [InputDeviceKey.Gamepad2]: 'gamepad 2',
    [InputDeviceKey.Gamepad3]: 'gamepad 3',
    [InputDeviceKey.Gamepad4]: 'gamepad 4',
    [InputDeviceKey.Keyboard]: 'keyboard',
    [InputDeviceKey.Mouse]: 'mouse',
};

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
 * set. Empty when every player position is taken.
 */
function getJoinIconSets(state: Readonly<Partial<AnthaInputBindingsModState<MenuNavBinding>>>) {
    const joinedPlayerPositions = getObjectTypedValues(state.devicePlayerMap || {});

    if (
        getEnumValues(LocalPlayerPosition).every((playerPosition) => {
            return joinedPlayerPositions.includes(playerPosition);
        })
    ) {
        return [];
    }

    const iconSets = getUnclaimedDevices(state)
        .map((device): ReadonlyArray<ViraIconSvg> => {
            if (device.deviceType === InputDeviceType.Keyboard) {
                return keyboardInputIcons[joinKeyboardInput] || [];
            }

            return getGamepadInputIcons({
                ...findMatchingGamepadModel({
                    gamepad: device,
                }),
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

const playerDeviceMapDemoMod = defineAnthaMod<AnthaInputBindingsModState<MenuNavBinding>>({
    modName: 'player-device-map-demo',
    execute({state}) {
        claimPlayerDevices({
            joinInputs,
            state,
        });

        const leavingPlayers = getEnumValues(LocalPlayerPosition).filter((playerPosition) => {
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

        const playerRows = getEnumValues(LocalPlayerPosition).map((playerPosition) => {
            const devices = getObjectTypedEntries(state.devicePlayerMap || {})
                .filter(
                    ([
                        ,
                        devicePlayerPosition,
                    ]) => devicePlayerPosition === playerPosition,
                )
                .map(([deviceKey]) => deviceLabels[deviceKey]);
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
                    bindingAssignments: arrayToObject(
                        getEnumValues(LocalPlayerPosition),
                        (playerPosition) => {
                            return {
                                key: playerPosition,
                                value: defaultMenuNavBindings,
                            };
                        },
                    ),
                }),
                playerDeviceMapDemoMod,
            ],
        });
    },
};
