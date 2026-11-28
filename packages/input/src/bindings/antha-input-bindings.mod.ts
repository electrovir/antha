import {defineAnthaMod, type EngineTime} from '@antha/engine';
import {LocalPlayerPosition} from '@antha/util';
import {
    filterObject,
    getEnumValues,
    getObjectTypedEntries,
    getObjectTypedKeys,
    getObjectTypedValues,
    mapObjectValuesSync,
    type EmptyFunction,
    type SelectFrom,
} from '@augment-vir/common';
import {html} from 'element-vir';
import {
    createButtonName,
    getKeyCode,
    InputDeviceKey,
    inputDeviceKeyToInputDeviceType,
    InputDeviceType,
} from 'input-device-handler';
import {
    AnthaReadRawInputMod,
    type AnthaReadRawInputModState,
} from '../raw-inputs/antha-read-raw-input.mod.js';
import {InputDirection, type RawInput, type RawInputs} from '../raw-inputs/raw-input.js';
import {AnthaActiveBindingsDebug} from './antha-active-bindings-debug.element.js';
import {AnthaBindingAssignmentsDebug} from './antha-binding-assignments-debug.element.js';
import {
    mapAllDevicesToPlayer,
    type ActiveBinding,
    type ActiveBindings,
    type BindingAssignment,
    type BindingAssignments,
    type DevicePlayerMap,
    type DeviceTypeBindingAssignments,
    type PlayersActiveBindings,
    type PlayersBindingAssignments,
} from './player-bindings.js';

/**
 * Options for {@link createAnthaInputBindingsMod}.
 *
 * @category Internal
 */
export type AnthaInputBindingsModOptions<BindingNames extends string = string> = Partial<
    SelectFrom<
        AnthaInputBindingsModState<BindingNames>,
        {
            debugBindingAssignments: true;
            debugActiveBindings: true;
            bindingAssignments: true;
            devicePlayerMap: true;
            claimPlayerOnPress: true;
        }
    >
>;

/**
 * All state used and set by `createAnthaReadBindingsMod`.
 *
 * @category Internal
 */
export type AnthaInputBindingsModState<BindingNames extends string = string> = Pick<
    AnthaReadRawInputModState,
    'rawInputs' | 'currentInputDevices'
> & {
    /** The engine time when active bindings become available again. */
    inputDisableEndsAt: EngineTime | undefined;
    /** Bindings for all players. */
    bindingAssignments: PlayersBindingAssignments<BindingNames>;
    /**
     * Which player each device controls. A player's bindings for a device type only read the
     * devices mapped to that player. When unset and `claimPlayerOnPress` is off, every device maps
     * to `LocalPlayerPosition.One`.
     */
    devicePlayerMap: DevicePlayerMap | undefined;
    /**
     * When `true`, a device that isn't in `devicePlayerMap` joins as the lowest free player
     * position the first time one of its inputs is pressed. That press triggers none of the
     * player's bindings until it's released. A keyboard press brings the mouse along to the same
     * player. The mouse never claims a player on its own. A device that disconnects is removed from
     * `devicePlayerMap`. See `releasePlayerDevices` for players that leave.
     */
    claimPlayerOnPress: boolean;
    /** All active bindings for all players. */
    activeBindings: PlayersActiveBindings<BindingNames>;
    debugBindingAssignments: boolean;
    debugActiveBindings: boolean;
    boundKeyDefaultsCleanup: EmptyFunction | undefined;
};

/**
 * A pre-built mod that reads all current bindings (set externally) and all current raw inputs (set
 * by {@link AnthaReadRawInputMod}) and then determines and sets the currently active bindings.
 *
 * By default, this mod allows any strings as binding names. Use the generic type parameter to
 * define this mod with a specific set of allowed binding names.
 *
 * @category Pre-Built Mods
 */
export function createAnthaInputBindingsMod<const BindingNames extends string = string>(
    options: Readonly<AnthaInputBindingsModOptions> = {},
) {
    return defineAnthaMod<AnthaInputBindingsModState<BindingNames>>({
        modName: 'antha-input-bindings',
        initState: {
            inputDisableEndsAt: undefined,
            ...options,
        },
        cleanup({state}) {
            state.boundKeyDefaultsCleanup?.();
            state.boundKeyDefaultsCleanup = undefined;
        },
        execute({engine, state, msSinceLastExecute}) {
            if (!state.boundKeyDefaultsCleanup) {
                state.boundKeyDefaultsCleanup = preventBoundKeyDefaults(state);
            }

            if (
                state.inputDisableEndsAt != undefined &&
                state.inputDisableEndsAt <= engine.engineTime
            ) {
                state.inputDisableEndsAt = undefined;
            }

            if (state.claimPlayerOnPress) {
                const claimedDevicePlayerMap = claimPressedDevices({
                    currentInputDevices: state.currentInputDevices,
                    devicePlayerMap: state.devicePlayerMap || {},
                    rawInputs: state.rawInputs,
                });
                const claimedDeviceKeys = getObjectTypedKeys(claimedDevicePlayerMap).filter(
                    (deviceKey) => !state.devicePlayerMap?.[deviceKey],
                );

                if (state.rawInputs && claimedDeviceKeys.length) {
                    state.rawInputs = consumeClaimingPresses({
                        claimedDeviceKeys,
                        rawInputs: state.rawInputs,
                    });
                }
                state.devicePlayerMap = claimedDevicePlayerMap;
            } else if (!state.devicePlayerMap) {
                state.devicePlayerMap = mapAllDevicesToPlayer(LocalPlayerPosition.One);
            }

            if (
                state.inputDisableEndsAt == undefined &&
                state.bindingAssignments &&
                state.rawInputs
            ) {
                const devicePlayerEntries = getObjectTypedEntries(state.devicePlayerMap);
                const newPlayersActiveBindingsMap = mapObjectValuesSync(
                    state.bindingAssignments,
                    (playerPosition, deviceTypeBindingAssignments) => {
                        return readPlayerBindings({
                            deviceTypeBindingAssignments,
                            deviceKeys: devicePlayerEntries
                                .filter(
                                    ([
                                        ,
                                        devicePlayerPosition,
                                    ]) => devicePlayerPosition === playerPosition,
                                )
                                .map(([deviceKey]) => deviceKey),
                            activeBindingsMap: state.activeBindings?.[playerPosition],
                            rawInputs: state.rawInputs,
                            msSinceLastExecute,
                        });
                    },
                );

                state.activeBindings = newPlayersActiveBindingsMap;
            } else {
                /** Nothing to do if there are no bindings or inputs. */
                state.activeBindings = {};
            }

            const assignmentDebugElement = state.debugBindingAssignments
                ? html`
                      <${AnthaBindingAssignmentsDebug.assign({
                          bindingAssignments: state.bindingAssignments,
                      })}></${AnthaBindingAssignmentsDebug}>
                  `
                : undefined;

            const activeDebugElement = state.debugActiveBindings
                ? html`
                      <${AnthaActiveBindingsDebug.assign({
                          activeBindings: state.activeBindings,
                      })}></${AnthaActiveBindingsDebug}>
                  `
                : undefined;

            if (assignmentDebugElement || activeDebugElement) {
                return [
                    assignmentDebugElement,
                    activeDebugElement,
                ];
            } else {
                return undefined;
            }
        },
    });
}

/**
 * Removes the given players' devices from `devicePlayerMap`, so those players stop reading input
 * and, with `claimPlayerOnPress`, each device's next press claims the lowest free player position
 * again. Call it when a local player drops out.
 *
 * @category Main
 */
export function releasePlayerDevices({
    playerPositions,
    state,
}: Readonly<{
    playerPositions: ReadonlyArray<LocalPlayerPosition>;
    state: Partial<Pick<AnthaInputBindingsModState, 'devicePlayerMap'>>;
}>) {
    state.devicePlayerMap = filterObject(
        state.devicePlayerMap || {},
        (_deviceKey, playerPosition) => {
            return !playerPositions.includes(playerPosition);
        },
    );
}

/** The mouse can't claim a player by itself. It follows the keyboard instead. */
const claimingDeviceKeys = getEnumValues(InputDeviceKey).filter((deviceKey) => {
    return deviceKey !== InputDeviceKey.Mouse;
});

function isFreshPress(rawInput: Readonly<RawInput>) {
    return (
        rawInput.direction !== InputDirection.Flat &&
        !rawInput.isIgnoredByConsumer &&
        !rawInput.duration.milliseconds
    );
}

/**
 * The raw input consumer given to presses that claim a player. The raw input reader keeps an
 * input's consumer for as long as it's held, so the claiming press triggers none of that player's
 * bindings until it's released.
 */
const playerClaimInputConsumer = 'antha-player-claim';

function consumeClaimingPresses({
    claimedDeviceKeys,
    rawInputs,
}: Readonly<{
    claimedDeviceKeys: ReadonlyArray<InputDeviceKey>;
    rawInputs: Readonly<RawInputs>;
}>) {
    return mapObjectValuesSync(rawInputs, (deviceKey, deviceInputs) => {
        if (!claimedDeviceKeys.includes(deviceKey)) {
            return deviceInputs;
        }

        return mapObjectValuesSync(deviceInputs, (inputName, rawInput) => {
            return isFreshPress(rawInput)
                ? {
                      ...rawInput,
                      consumedBy: playerClaimInputConsumer,
                      isIgnoredByConsumer: true,
                  }
                : rawInput;
        });
    });
}

/**
 * Only a press that starts this frame counts, so the press that drops a player out doesn't claim a
 * player again while it's still held.
 */
function claimPressedDevices({
    currentInputDevices,
    devicePlayerMap,
    rawInputs,
}: Readonly<{
    currentInputDevices: Readonly<AnthaInputBindingsModState['currentInputDevices']> | undefined;
    devicePlayerMap: Readonly<DevicePlayerMap>;
    rawInputs: Readonly<RawInputs> | undefined;
}>) {
    const connectedDevicePlayerMap: DevicePlayerMap = currentInputDevices
        ? filterObject(devicePlayerMap, (deviceKey) => !!currentInputDevices[deviceKey])
        : devicePlayerMap;

    return claimingDeviceKeys
        .filter((deviceKey) => {
            return (
                !connectedDevicePlayerMap[deviceKey] &&
                getObjectTypedValues(rawInputs?.[deviceKey] || {}).some(isFreshPress)
            );
        })
        .reduce<DevicePlayerMap>((claimedDevicePlayerMap, deviceKey) => {
            const takenPositions = getObjectTypedValues(claimedDevicePlayerMap);
            const freePosition = getEnumValues(LocalPlayerPosition).find((playerPosition) => {
                return !takenPositions.includes(playerPosition);
            });

            if (!freePosition) {
                return claimedDevicePlayerMap;
            }

            return {
                ...claimedDevicePlayerMap,
                [deviceKey]: freePosition,
                ...(deviceKey === InputDeviceKey.Keyboard &&
                !claimedDevicePlayerMap[InputDeviceKey.Mouse]
                    ? {
                          [InputDeviceKey.Mouse]: freePosition,
                      }
                    : {}),
            };
        }, connectedDevicePlayerMap);
}

/**
 * The mod created by {@link createAnthaInputBindingsMod}.
 *
 * @category Internal
 */
export type AnthaInputBindingsMod = ReturnType<typeof createAnthaInputBindingsMod>;

/** Elements whose keys belong to the page: text fields, buttons, links, and anything in a dialog. */
const pageUiTagNames = [
    'A',
    'BUTTON',
    'DIALOG',
    'INPUT',
    'SELECT',
    'TEXTAREA',
];

const modifierKeys = [
    'Alt',
    'Control',
    'Meta',
];

/**
 * Stops the browser's own action (scrolling on Space or the arrows, Tab moving focus, Firefox's
 * quick find) for keys bound to a player action. Shortcuts held with Cmd, Ctrl, or Alt, and keys
 * aimed at the page's own UI (a text field, a focused button or link, an open dialog), are left to
 * the browser. A bound modifier key pressed on its own is still stopped.
 */
function preventBoundKeyDefaults(
    state: Readonly<Pick<Partial<AnthaInputBindingsModState>, 'bindingAssignments'>>,
) {
    function preventDefault(event: KeyboardEvent) {
        if (
            ((event.metaKey || event.ctrlKey || event.altKey) &&
                !modifierKeys.includes(event.key)) ||
            event.composedPath().some((target) => {
                return (
                    target instanceof HTMLElement &&
                    (target.isContentEditable || pageUiTagNames.includes(target.tagName))
                );
            })
        ) {
            return;
        }

        const inputName = createButtonName(getKeyCode(event));
        const isBound = getObjectTypedValues(state.bindingAssignments || {}).some(
            (deviceTypeBindingAssignments) => {
                return getObjectTypedValues(
                    deviceTypeBindingAssignments[InputDeviceType.Keyboard] || {},
                ).some((bindings) => {
                    return bindings.some((binding) => binding.inputName === inputName);
                });
            },
        );

        if (isBound) {
            event.preventDefault();
        }
    }

    globalThis.addEventListener('keydown', preventDefault);

    return () => {
        globalThis.removeEventListener('keydown', preventDefault);
    };
}

function filterRawInput(
    entry: RawInput | undefined,
    binding: BindingAssignment,
): entry is RawInput {
    return (
        entry?.direction === binding.direction &&
        !entry.isIgnoredByConsumer &&
        (!binding.gamepadBrand || binding.gamepadBrand === entry.mapped.gamepadBrand)
    );
}

function readPlayerBindings<BindingNames extends string>({
    deviceTypeBindingAssignments,
    deviceKeys,
    activeBindingsMap,
    rawInputs,
    msSinceLastExecute,
}: Readonly<{
    deviceTypeBindingAssignments: Readonly<DeviceTypeBindingAssignments<BindingNames>>;
    deviceKeys: ReadonlyArray<InputDeviceKey>;
    activeBindingsMap: Readonly<ActiveBindings<BindingNames>> | undefined;
    rawInputs: Readonly<RawInputs> | undefined;
    msSinceLastExecute: DOMHighResTimeStamp;
}>): ActiveBindings<BindingNames> {
    const matchingInputsByBinding = deviceKeys.reduce<Record<string, RawInput[]>>(
        (accum, deviceKey) => {
            return getObjectTypedEntries(
                (deviceTypeBindingAssignments[inputDeviceKeyToInputDeviceType[deviceKey]] ||
                    {}) satisfies BindingAssignments<BindingNames> as BindingAssignments,
            ).reduce(
                (
                    deviceAccum,
                    [
                        bindingName,
                        bindings,
                    ],
                ) => {
                    const matchingInputs = bindings
                        .map((binding) => {
                            const entry = rawInputs?.[deviceKey]?.[binding.inputName];

                            return filterRawInput(entry, binding) ? entry : undefined;
                        })
                        .filter((entry) => !!entry);

                    return matchingInputs.length
                        ? {
                              ...deviceAccum,
                              [bindingName]: [
                                  ...(deviceAccum[bindingName] || []),
                                  ...matchingInputs,
                              ],
                          }
                        : deviceAccum;
                },
                accum,
            );
        },
        {},
    );

    return mapObjectValuesSync(matchingInputsByBinding, (bindingName, matchingInputs) => {
        const previousActiveBinding = (
            activeBindingsMap satisfies ActiveBindings | undefined as ActiveBindings | undefined
        )?.[bindingName];
        const previousBindingDuration = previousActiveBinding?.holdDuration;
        const durationMs = previousBindingDuration
            ? previousBindingDuration.milliseconds + msSinceLastExecute
            : 0;

        return {
            holdDuration: {
                milliseconds: Math.round(durationMs),
            },
            rawInputs: matchingInputs,
            value: matchingInputs.reduce((sum, matchingInput) => {
                return sum + Math.abs(matchingInput.inputValue);
            }, 0),
            actCount: previousActiveBinding?.actCount || 0,
            lastActDuration: previousActiveBinding?.lastActDuration || {
                milliseconds: 0,
            },
        } satisfies ActiveBinding;
    }) satisfies ActiveBindings as ActiveBindings<BindingNames>;
}
