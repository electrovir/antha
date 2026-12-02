// cspell:words joydev xpad
import {assertWrap} from '@augment-vir/assert';
import {createArray} from '@augment-vir/common';
import {defineShape} from 'object-shape-tester';

/**
 * The USB vendor and product ids Steam Input gives every virtual gamepad it creates on Linux.
 *
 * @category Internal
 */
export const steamVirtualGamepadUsbId = {
    vendorId: '28de',
    productId: '11ff',
} as const;

/**
 * The part of a Chromium gamepad id that marks it as a Steam Input virtual gamepad.
 *
 * @category Internal
 */
export const steamVirtualGamepadIdPart = `Vendor: ${steamVirtualGamepadUsbId.vendorId} Product: ${steamVirtualGamepadUsbId.productId}`;

/**
 * The IPC channel that carries {@link SteamGamepadSnapshot} lists from the Electron main process to
 * the game page.
 *
 * @category Internal
 */
export const steamGamepadsIpcChannel = 'antha-desktop:steam-gamepads';

/**
 * A Steam virtual gamepad's raw joydev values: buttons are `0` or `1`, axes range from `-32767` to
 * `32767`.
 *
 * @category Internal
 */
export type RawJoydevState = {
    buttons: number[];
    axes: number[];
};

/**
 * One gamepad button in the W3C standard gamepad layout.
 *
 * @category Internal
 */
export type StandardGamepadButton = {
    pressed: boolean;
    touched: boolean;
    value: number;
};

/**
 * A Steam virtual gamepad as the game page receives it, in the W3C standard gamepad layout.
 *
 * @category Internal
 */
export type SteamGamepadSnapshot = {
    /** Formatted like the id Chromium gives the same gamepad. */
    id: string;
    /**
     * Stays the same while the gamepad is connected. See {@link chooseSteamGamepadSlot} for a
     * gamepad that reconnects.
     */
    slot: number;
    buttons: StandardGamepadButton[];
    axes: number[];
};

/**
 * The IPC channel that carries {@link SteamGamepadRumble} requests from the game page to the
 * Electron main process.
 *
 * @category Internal
 */
export const steamGamepadRumbleIpcChannel = 'antha-desktop:steam-gamepad-rumble';

/**
 * Shape definition for {@link SteamGamepadRumble}.
 *
 * @category Internal
 */
export const steamGamepadRumbleShape = defineShape({
    /** The {@link SteamGamepadSnapshot.slot} of the gamepad to rumble. */
    slot: 0,
    /** From `0` to `1`, for the heavy, low-frequency motor. */
    strongMagnitude: 0,
    /** From `0` to `1`, for the light, high-frequency motor. */
    weakMagnitude: 0,
    duration: {
        milliseconds: 0,
    },
});

/**
 * A rumble request for one Steam virtual gamepad, matching the browser's `dual-rumble` effect. A
 * zero duration or zero for both magnitudes stops the gamepad's current rumble.
 *
 * @category Internal
 */
export type SteamGamepadRumble = typeof steamGamepadRumbleShape.runtimeType;

/**
 * The size of one Linux `js_event`.
 *
 * @category Internal
 */
export const joydevEventByteSize = 8;

/** Steam's virtual gamepads have the Linux xpad driver's Xbox 360 layout. */
const rawButtonCount = 11;
const rawAxisCount = 8;
const joydevButtonType = 0x01;
const joydevAxisType = 0x02;
/** Marks the events joydev sends on open to report every control's current value. */
const joydevInitFlag = 0x80;
const maxJoydevAxisValue = 32_767;
const buttonPressedThreshold = 30 / 255;
const buttonAxisDeadZone = 0.01;

/**
 * A Steam virtual gamepad's raw state before any joydev events arrive.
 *
 * @category Internal
 */
export function createRawJoydevState() {
    return {
        buttons: createArray(rawButtonCount, () => 0),
        axes: createArray(rawAxisCount, () => 0),
    };
}

/**
 * Applies the `js_event`s read from a joydev device (`/dev/input/jsN`). Trailing bytes that do not
 * form a whole event are ignored.
 *
 * @category Internal
 */
export function applyJoydevEvents(state: Readonly<RawJoydevState>, bytes: Readonly<Uint8Array>) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    return createArray(Math.floor(bytes.byteLength / joydevEventByteSize), (eventIndex) => {
        const offset = eventIndex * joydevEventByteSize;
        return {
            value: view.getInt16(offset + 4, true),
            type: view.getUint8(offset + 6) & ~joydevInitFlag,
            number: view.getUint8(offset + 7),
        };
    }).reduce<RawJoydevState>(
        (currentState, {number, type, value}) => {
            if (type === joydevButtonType && number < currentState.buttons.length) {
                return {
                    ...currentState,
                    buttons: currentState.buttons.with(number, value),
                };
            } else if (type === joydevAxisType && number < currentState.axes.length) {
                return {
                    ...currentState,
                    axes: currentState.axes.with(number, value),
                };
            } else {
                return currentState;
            }
        },
        {
            buttons: [...state.buttons],
            axes: [...state.axes],
        },
    );
}

function toButton(value: number) {
    return {
        pressed: value > buttonPressedThreshold,
        touched: value > 0,
        value,
    };
}

function readRawButton(raw: Readonly<RawJoydevState>, index: number) {
    return toButton(raw.buttons[index] ? 1 : 0);
}

function readAxis(raw: Readonly<RawJoydevState>, index: number) {
    return (raw.axes[index] ?? 0) / maxJoydevAxisValue;
}

function readTrigger(raw: Readonly<RawJoydevState>, index: number) {
    return toButton((readAxis(raw, index) + 1) / 2);
}

function readAxisDirection(raw: Readonly<RawJoydevState>, index: number, direction: -1 | 1) {
    const value = readAxis(raw, index) * direction;
    return toButton(value > buttonAxisDeadZone ? value : 0);
}

/** Matches Chromium's `MapperXInputStyleGamepad`, which Chromium uses for this gamepad itself. */
const standardButtonReaders: ReadonlyArray<
    (raw: Readonly<RawJoydevState>) => StandardGamepadButton
> = [
    (raw) => readRawButton(raw, 0),
    (raw) => readRawButton(raw, 1),
    (raw) => readRawButton(raw, 2),
    (raw) => readRawButton(raw, 3),
    (raw) => readRawButton(raw, 4),
    (raw) => readRawButton(raw, 5),
    (raw) => readTrigger(raw, 2),
    (raw) => readTrigger(raw, 5),
    (raw) => readRawButton(raw, 6),
    (raw) => readRawButton(raw, 7),
    (raw) => readRawButton(raw, 9),
    (raw) => readRawButton(raw, 10),
    (raw) => readAxisDirection(raw, 7, -1),
    (raw) => readAxisDirection(raw, 7, 1),
    (raw) => readAxisDirection(raw, 6, -1),
    (raw) => readAxisDirection(raw, 6, 1),
    (raw) => readRawButton(raw, 8),
];

const standardAxisRawIndexes = [
    0,
    1,
    3,
    4,
];

/**
 * Converts a Steam virtual gamepad's raw joydev state to the W3C standard gamepad layout, the same
 * way Chromium does.
 *
 * @category Internal
 */
export function toStandardGamepad(raw: Readonly<RawJoydevState>) {
    return {
        buttons: standardButtonReaders.map((readButton) => readButton(raw)),
        axes: standardAxisRawIndexes.map((rawIndex) => readAxis(raw, rawIndex)),
    };
}

/**
 * Formats a gamepad id the way Chromium does on Linux, so code that recognizes gamepads by id
 * treats both the same.
 *
 * @category Internal
 */
export function toSteamGamepadId(deviceName: string) {
    return `${deviceName} (STANDARD GAMEPAD ${steamVirtualGamepadIdPart})`;
}

/**
 * Picks the {@link SteamGamepadSnapshot.slot} for a Steam virtual gamepad that just connected: the
 * slot the last gamepad with the same id had, unless a connected gamepad took it, else the lowest
 * free slot.
 *
 * Steam names each virtual gamepad after its own slot for the controller (`... pad 2`) and keeps
 * that slot when the controller reconnects, but recreates its gamepads in any order. Taking the
 * lowest free slot alone would hand players each other's controllers.
 *
 * @category Internal
 */
export function chooseSteamGamepadSlot({
    id,
    lastSlots,
    takenSlots,
}: Readonly<{
    id: string;
    /** The slot each disconnected gamepad last had, by id. */
    lastSlots: ReadonlyMap<string, number>;
    takenSlots: ReadonlyArray<number>;
}>) {
    const lastSlot = lastSlots.get(id);

    if (lastSlot != undefined && !takenSlots.includes(lastSlot)) {
        return lastSlot;
    }

    return assertWrap.isDefined(
        createArray(takenSlots.length + 1, (slot) => slot).find(
            (slot) => !takenSlots.includes(slot),
        ),
    );
}
