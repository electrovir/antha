import {LocalPlayerPosition} from '@antha/util';
import {
    arrayToObject,
    getEnumValues,
    getObjectTypedEntries,
    mapObjectValues,
    pickObjectKeys,
} from '@augment-vir/common';
import {type AnyDuration, convertDuration} from 'date-vir';
import {InputDeviceKey, InputDeviceType} from 'input-device-handler';
import {
    defineShape,
    enumShape,
    nonEmptyStringShape,
    optionalShape,
    recordShape,
} from 'object-shape-tester';
import {InputDirection, type RawInput} from '../raw-inputs/raw-input.js';

/**
 * Which local player each device controls. Several devices can control the same player, like a
 * keyboard and a mouse. Devices missing from the map control no one.
 *
 * @category Internal
 */
export type DevicePlayerMap = Partial<Record<InputDeviceKey, LocalPlayerPosition>>;

/**
 * Creates a {@link DevicePlayerMap} where every device, including gamepads that aren't connected
 * yet, controls the given player. Use it for single player games.
 *
 * @category Util
 */
export function mapAllDevicesToPlayer(playerPosition: LocalPlayerPosition) {
    return arrayToObject(getEnumValues(InputDeviceKey), (deviceKey) => {
        return {
            key: deviceKey,
            value: playerPosition,
        };
    });
}

/**
 * An individual binding assignment. It applies to every device of the `InputDeviceType` it's listed
 * under in {@link DeviceTypeBindingAssignments}.
 *
 * @category Internal
 */
export type BindingAssignment = {
    /**
     * The input key, button, or gamepad input name (like `'button-keyW'` for keyboard buttons or
     * `'button-12'` or `'X'` for gamepads).
     */
    inputName: string;
    /** Required gamepad brand. */
    gamepadBrand?: string | undefined;
    direction: InputDirection;
};

/**
 * Shape definition for {@link BindingAssignment}.
 *
 * @category Internal
 */
export const bindingAssignmentShape = defineShape({
    direction: enumShape(InputDirection),
    gamepadBrand: optionalShape(nonEmptyStringShape()),
    inputName: nonEmptyStringShape(),
});

/**
 * Shape definition for {@link PlayersBindingAssignments}.
 *
 * @category Internal
 */
export const playersBindingAssignmentsShape = recordShape({
    keys: enumShape(LocalPlayerPosition),
    partial: true,
    values: recordShape({
        keys: enumShape(InputDeviceType),
        partial: true,
        values: recordShape({
            keys: '',
            partial: true,
            values: [bindingAssignmentShape],
        }),
    }),
});

/**
 * Each binding name's assignments for a single device type.
 *
 * @category Internal
 */
export type BindingAssignments<BindingNames extends string = string> = Partial<
    Record<BindingNames, BindingAssignment[]>
>;

/**
 * A single player's bindings on each device type.
 *
 * @category Internal
 */
export type DeviceTypeBindingAssignments<BindingNames extends string = string> = Partial<
    Record<InputDeviceType, BindingAssignments<BindingNames>>
>;

/**
 * Each player's bindings. Used in `AnthaInputBindingsModState`.
 *
 * @category Internal
 */
export type PlayersBindingAssignments<BindingNames extends string = string> = Partial<
    Record<LocalPlayerPosition, DeviceTypeBindingAssignments<BindingNames>>
>;

/**
 * Returns assignments limited to the binding names supported by the consuming game.
 *
 * @category Internal
 */
export function filterToAllowedActions<BindingNames extends string>({
    allowedBindingNames,
    bindingAssignments,
}: Readonly<{
    allowedBindingNames: ReadonlyArray<BindingNames>;
    bindingAssignments: Readonly<PlayersBindingAssignments>;
}>) {
    return getObjectTypedEntries(bindingAssignments).reduce<
        PlayersBindingAssignments<BindingNames>
    >(
        (
            filteredBindingAssignments,
            [
                playerPosition,
                deviceTypeBindingAssignments,
            ],
        ) => {
            return {
                ...filteredBindingAssignments,
                [playerPosition]: mapObjectValues(
                    deviceTypeBindingAssignments,
                    (_deviceType, playerBindingAssignments) => {
                        return pickObjectKeys(playerBindingAssignments, allowedBindingNames);
                    },
                ),
            };
        },
        {},
    );
}

/**
 * An individual active binding. Used in `createAnthaReadBindingsMod` and {@link ActiveBindings}.
 *
 * @category Internal
 */
export type ActiveBinding = {
    /** The currently active raw inputs that contribute to this binding. */
    rawInputs: RawInput[];
    /**
     * The full duration for which the current binding has been active in its current direction.
     * When an active is first pressed, this will be 0 milliseconds.
     *
     * @default {milliseconds: 0}
     */
    holdDuration: {milliseconds: number};
    value: number;
    /**
     * The hold duration at which the last time this binding was acted upon. When the binding hasn't
     * been acted on yet, this contain 0 milliseconds.
     *
     * This must be set by whatever process is acting on this binding, whenever it does so.
     *
     * @default {milliseconds: 0}
     */
    lastActDuration: {milliseconds: number};
    /**
     * The number of times which this binding has been acted upon for the current hold. When a
     * binding is first activated, this will be `0`.
     *
     * This must be incremented by whatever process is acting on this binding, whenever it does so.
     *
     * @default 0
     */
    actCount: number;
};

/**
 * Marks `activeBinding`'s current press as acted upon so later consumers in the same hold ignore
 * it. Does nothing when `activeBinding` is `undefined` or has already been acted upon.
 *
 * @category Util
 */
export function markBindingActed(activeBinding: ActiveBinding | undefined) {
    if (!activeBinding || activeBinding.actCount) {
        return;
    }

    activeBinding.actCount = 1;
    activeBinding.lastActDuration = activeBinding.holdDuration;
}

/**
 * Same as {@link markBindingActed} but returns `true` whenever the caller should act on
 * `activeBinding`. Without `repeat`, that's only once per press. With `repeat`, it also repeats
 * while held, like a keyboard's key repeat.
 *
 * @category Util
 */
export function actOnBinding({
    activeBinding,
    repeat,
}: Readonly<{
    activeBinding: ActiveBinding | undefined;
    repeat?:
        | Readonly<{
              /** How long the binding must be held before it starts repeating. */
              threshold: Readonly<AnyDuration>;
              /** The minimum time between each repeat. */
              interval: Readonly<AnyDuration>;
          }>
        | undefined;
}>) {
    if (!activeBinding) {
        return false;
    }

    const holdMs = activeBinding.holdDuration.milliseconds;
    const shouldAct =
        !activeBinding.actCount ||
        (!!repeat &&
            holdMs >=
                convertDuration(repeat.threshold, {
                    milliseconds: true,
                }).milliseconds &&
            holdMs - activeBinding.lastActDuration.milliseconds >
                convertDuration(repeat.interval, {
                    milliseconds: true,
                }).milliseconds);

    if (shouldAct) {
        activeBinding.actCount++;
        activeBinding.lastActDuration = activeBinding.holdDuration;
    }

    return shouldAct;
}

/**
 * A collection of all active bindings for an individual player. Used in
 * `createAnthaReadBindingsMod` and {@link PlayersActiveBindings}.
 *
 * @category Internal
 */
export type ActiveBindings<BindingNames extends string = string> = Partial<
    Record<BindingNames, ActiveBinding>
>;

/**
 * A collection of all active bindings for all players. Used in `createAnthaReadBindingsMod` and
 * `AnthaInputBindingsState`.
 *
 * @category Internal
 */
export type PlayersActiveBindings<BindingNames extends string = string> = Partial<
    Record<LocalPlayerPosition, ActiveBindings<BindingNames>>
>;
