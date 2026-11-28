import {defineAnthaMod, type EngineTime} from '@antha/engine';
import {LocalPlayerPosition} from '@antha/util';
import {assertWrap} from '@augment-vir/assert';
import {
    filterObject,
    getEnumValues,
    getObjectTypedEntries,
    getObjectTypedValues,
    mapObjectValuesSync,
    type EmptyFunction,
    type PartialWithUndefined,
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
     * devices mapped to that player. When unset, every device maps to `LocalPlayerPosition.One`.
     * See `claimPlayerDevices` and `releasePlayerDevices` for players that join and leave.
     */
    devicePlayerMap: DevicePlayerMap | undefined;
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

            if (!state.devicePlayerMap) {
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
 * and {@link claimPlayerDevices} can claim the devices again. Call it when a local player drops
 * out.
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

/**
 * Connected devices that no player controls, which {@link claimPlayerDevices} can claim. The mouse
 * is never included because it follows the keyboard.
 *
 * @category Main
 */
export function getUnclaimedDevices({
    currentInputDevices,
    devicePlayerMap,
}: Readonly<
    PartialWithUndefined<
        Pick<AnthaInputBindingsModState, 'currentInputDevices' | 'devicePlayerMap'>
    >
>) {
    return getObjectTypedValues(currentInputDevices || {}).filter((device) => {
        return device.deviceKey !== InputDeviceKey.Mouse && !devicePlayerMap?.[device.deviceKey];
    });
}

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

/**
 * Gives each unclaimed device (see {@link getUnclaimedDevices}) that just pressed one of its device
 * type's `joinInputs` the lowest free player position in `devicePlayerMap`. A keyboard brings the
 * mouse along. Only a press that starts this frame counts, and it triggers none of the new player's
 * bindings until it's released. Devices that disconnected are first removed from `devicePlayerMap`,
 * freeing their player positions. Call it every frame, after {@link createAnthaInputBindingsMod}'s
 * mod, while players may join. Start that mod with `devicePlayerMap` set to `{}`: when it is unset,
 * the mod maps every device to `LocalPlayerPosition.One`, which leaves none to claim.
 *
 * Returns the player positions that were claimed.
 *
 * @category Main
 */
export function claimPlayerDevices({
    joinInputs,
    state,
}: Readonly<{
    joinInputs: Readonly<Partial<Record<InputDeviceType, ReadonlyArray<BindingAssignment>>>>;
    state: Partial<
        Pick<AnthaInputBindingsModState, 'currentInputDevices' | 'devicePlayerMap' | 'rawInputs'>
    >;
}>) {
    const currentInputDevices = state.currentInputDevices;
    const rawInputs = state.rawInputs;
    const assignedDevicePlayerMap: DevicePlayerMap = state.devicePlayerMap || {};
    const connectedDevicePlayerMap = currentInputDevices
        ? filterObject(assignedDevicePlayerMap, (deviceKey) => !!currentInputDevices[deviceKey])
        : assignedDevicePlayerMap;

    const joiningDeviceKeys = getUnclaimedDevices({
        currentInputDevices,
        devicePlayerMap: connectedDevicePlayerMap,
    })
        .filter((device) => {
            return (joinInputs[device.deviceType] || []).some((joinInput) => {
                const rawInput = rawInputs?.[device.deviceKey]?.[joinInput.inputName];

                return filterRawInput(rawInput, joinInput) && isFreshPress(rawInput);
            });
        })
        .map((device) => device.deviceKey);

    const claimedDevicePlayerMap = joiningDeviceKeys.reduce<DevicePlayerMap>(
        (devicePlayerMap, deviceKey) => {
            const takenPositions = getObjectTypedValues(devicePlayerMap);
            const freePosition = getEnumValues(LocalPlayerPosition).find((playerPosition) => {
                return !takenPositions.includes(playerPosition);
            });

            if (!freePosition) {
                return devicePlayerMap;
            }

            return {
                ...devicePlayerMap,
                [deviceKey]: freePosition,
                ...(deviceKey === InputDeviceKey.Keyboard
                    ? {
                          [InputDeviceKey.Mouse]: freePosition,
                      }
                    : {}),
            };
        },
        connectedDevicePlayerMap,
    );
    const claimedDeviceKeys = joiningDeviceKeys.filter(
        (deviceKey) => !!claimedDevicePlayerMap[deviceKey],
    );

    if (rawInputs && claimedDeviceKeys.length) {
        state.rawInputs = mapObjectValuesSync(rawInputs, (deviceKey, deviceInputs) => {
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
    state.devicePlayerMap = claimedDevicePlayerMap;

    return claimedDeviceKeys.map((deviceKey) => {
        return assertWrap.isDefined(claimedDevicePlayerMap[deviceKey]);
    });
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
