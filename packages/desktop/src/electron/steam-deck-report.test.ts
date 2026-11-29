import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {
    createSteamDeckRumbleReport,
    readSteamDeckButtons,
    steamDeckInputReportByteSize,
} from './steam-deck-report.js';

function createInputReport({
    reportType,
    buttons,
}: Readonly<{
    reportType: number;
    buttons: number;
}>) {
    const report = Buffer.alloc(steamDeckInputReportByteSize);
    report.writeUInt8(reportType, 2);
    report.writeUInt32LE(buttons, 8);
    return report;
}

describe(readSteamDeckButtons.name, () => {
    it('keeps only the buttons Steam relays to its virtual gamepad', () => {
        assert.strictEquals(
            readSteamDeckButtons(
                createInputReport({
                    reportType: 0x09,
                    buttons: 0xff_ff_ff_ff,
                }),
            ),
            0x5f_fc,
        );
    });
    it('ignores reports that are not controller state', () => {
        assert.isUndefined(
            readSteamDeckButtons(
                createInputReport({
                    reportType: 0x01,
                    buttons: 0x5f_fc,
                }),
            ),
        );
    });
});

describe(createSteamDeckRumbleReport.name, () => {
    function readRumbleFields(report: Readonly<Buffer>) {
        return {
            byteLength: report.byteLength,
            command: report.readUInt8(1),
            commandLength: report.readUInt8(2),
            strongSpeed: report.readUInt16LE(6),
            weakSpeed: report.readUInt16LE(8),
            strongGain: report.readInt8(10),
            weakGain: report.readInt8(11),
        };
    }

    it('clamps magnitudes and only applies gain to running motors', () => {
        assert.deepEquals(
            readRumbleFields(
                createSteamDeckRumbleReport({
                    strongMagnitude: 2,
                    weakMagnitude: 0,
                }),
            ),
            {
                byteLength: 65,
                command: 0xeb,
                commandLength: 9,
                strongSpeed: 0xff_ff,
                weakSpeed: 0,
                strongGain: 8,
                weakGain: 0,
            },
        );
    });
    it('scales the weak motor on its own', () => {
        assert.deepEquals(
            readRumbleFields(
                createSteamDeckRumbleReport({
                    strongMagnitude: 0,
                    weakMagnitude: 0.5,
                }),
            ),
            {
                byteLength: 65,
                command: 0xeb,
                commandLength: 9,
                strongSpeed: 0,
                weakSpeed: 0x80_00,
                strongGain: 0,
                weakGain: 8,
            },
        );
    });
    it('stops both motors at zero magnitude', () => {
        assert.deepEquals(
            readRumbleFields(
                createSteamDeckRumbleReport({
                    strongMagnitude: -1,
                    weakMagnitude: 0,
                }),
            ),
            {
                byteLength: 65,
                command: 0xeb,
                commandLength: 9,
                strongSpeed: 0,
                weakSpeed: 0,
                strongGain: 0,
                weakGain: 0,
            },
        );
    });
});
