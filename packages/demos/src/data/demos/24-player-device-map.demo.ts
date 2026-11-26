import {AnthaEngine, defineAnthaMod} from '@antha/engine';
import {createAnthaFpsMod} from '@antha/fps';
import {
    createAnthaInputBindingsMod,
    createAnthaReadRawInputMod,
    defaultMenuNavBindings,
    InputDeviceKey,
    MenuNavBinding,
    releasePlayerDevices,
    type AnthaInputBindingsModState,
} from '@antha/input';
import {LocalPlayerPosition} from '@antha/util';
import {arrayToObject, getEnumValues, getObjectTypedEntries} from '@augment-vir/common';
import {convertDuration, createUtcFullDate} from 'date-vir';
import {css, html} from 'element-vir';
import {type AnthaDemo} from '../demo.js';

const deviceLabels: Record<InputDeviceKey, string> = {
    [InputDeviceKey.Gamepad1]: 'gamepad 1',
    [InputDeviceKey.Gamepad2]: 'gamepad 2',
    [InputDeviceKey.Gamepad3]: 'gamepad 3',
    [InputDeviceKey.Gamepad4]: 'gamepad 4',
    [InputDeviceKey.Keyboard]: 'keyboard',
    [InputDeviceKey.Mouse]: 'mouse',
};

const playerDeviceMapDemoMod = defineAnthaMod<AnthaInputBindingsModState<MenuNavBinding>>({
    modName: 'player-device-map-demo',
    execute({state}) {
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
                    <td>${devices.length ? devices.join(' + ') : 'press any button to join'}</td>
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
                    Press a button on any keyboard or gamepad to join as the next free player. Hold
                    menu-exit (Escape or the cancel button) to leave.
                </p>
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
                    claimPlayerOnPress: true,
                }),
                playerDeviceMapDemoMod,
            ],
        });
    },
};
