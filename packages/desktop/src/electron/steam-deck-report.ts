// cspell:words resends trackpads
/** The size of each input report the Deck controller sends. */
export const steamDeckInputReportByteSize = 64;
/** `ID_CONTROLLER_DECK_STATE`, the report the controller sends a few hundred times a second. */
const stateReportType = 0x09;
const stateReportTypeOffset = 2;
const stateReportButtonsOffset = 8;
/**
 * A, B, X, Y, both bumpers, the D-pad, View, and Menu, from SDL's `controller_constants.h`. These
 * all reach Steam's virtual gamepad as button presses. Triggers, trackpads, and touch sensing are
 * left out, since they change without a matching virtual gamepad button.
 */
const matchedButtonMask = 0x5f_fc;
/** `ID_TRIGGER_RUMBLE_CMD`. */
const rumbleCommand = 0xeb;
/** The feature report id byte, then 64 bytes of data. */
const rumbleReportByteSize = 65;
/**
 * Byte offsets in the rumble report, from SDL's `SDL_hidapi_steamdeck.c`. The report id comes
 * first, then `ID_TRIGGER_RUMBLE_CMD`, the command's length, `type`, `intensity`, each motor's
 * speed, and each motor's gain.
 */
const rumbleReportOffsets = {
    command: 1,
    commandLength: 2,
    strongSpeed: 6,
    weakSpeed: 8,
    strongGain: 10,
    weakGain: 11,
} as const;
/** The rumble command's byte count, from `type` through the weak motor's gain. */
const rumbleCommandLength = 9;
/** Each grip motor's gain. Higher gains felt no stronger on a Steam Deck. */
const motorGain = 8;
const maxMotorSpeed = 0xff_ff;

function toMotorSpeed(magnitude: number) {
    return Math.round(Math.min(Math.max(magnitude, 0), 1) * maxMotorSpeed);
}

/**
 * Reads the held buttons from one Deck controller input report, limited to the buttons that also
 * show up on Steam's virtual gamepad.
 *
 * @category Internal
 * @returns `undefined` when the report is not a controller state report.
 */
export function readSteamDeckButtons(report: Readonly<Buffer>) {
    if (report[stateReportTypeOffset] !== stateReportType) {
        return undefined;
    }

    return report.readUInt32LE(stateReportButtonsOffset) & matchedButtonMask;
}

/**
 * Builds the feature report that sets the Deck controller's grip motor speeds. Magnitudes are
 * clamped to 0 through 1. The controller stops the motors on its own shortly after the last report,
 * so a held rumble resends this.
 *
 * @category Internal
 */
export function createSteamDeckRumbleReport({
    strongMagnitude,
    weakMagnitude,
}: Readonly<{
    strongMagnitude: number;
    weakMagnitude: number;
}>) {
    const report = Buffer.alloc(rumbleReportByteSize);
    report.writeUInt8(rumbleCommand, rumbleReportOffsets.command);
    report.writeUInt8(rumbleCommandLength, rumbleReportOffsets.commandLength);
    report.writeUInt16LE(toMotorSpeed(strongMagnitude), rumbleReportOffsets.strongSpeed);
    report.writeUInt16LE(toMotorSpeed(weakMagnitude), rumbleReportOffsets.weakSpeed);
    report.writeInt8(strongMagnitude > 0 ? motorGain : 0, rumbleReportOffsets.strongGain);
    report.writeInt8(weakMagnitude > 0 ? motorGain : 0, rumbleReportOffsets.weakGain);
    return report;
}
