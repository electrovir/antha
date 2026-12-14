/* node:coverage disable: this reads and writes the Steam Deck controller's Linux HID device. */
// cspell:words hidraw uevent
import {check} from '@augment-vir/assert';
import {type SelectFrom} from '@augment-vir/common';
import {closeSync, constants, openSync, readSync} from 'node:fs';
import {readdir, readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {type createLinuxRumble} from './linux-rumble.js';
import {
    createSteamDeckRumbleReport,
    readSteamDeckButtons,
    steamDeckInputReportByteSize,
} from './steam-deck-report.js';

const hidrawClassDirPath = '/sys/class/hidraw';
/** The Deck controller's USB ids, as the kernel writes them in `HID_ID`. */
const steamDeckHidId = '000028DE:00001205';
/** Steam talks to the Deck controller through this USB interface, and so does SDL. */
const steamDeckHidInterface = 'input2';
const reportBuffer = Buffer.alloc(steamDeckInputReportByteSize);

async function findSteamDeckHidName() {
    /** Linux has no hidraw class directory until a HID device connects. */
    const hidrawNames = await readdir(hidrawClassDirPath).catch(() => []);
    const ueventFiles = await Promise.all(
        hidrawNames.map(async (hidrawName) => {
            try {
                return await readFile(
                    join(hidrawClassDirPath, hidrawName, 'device', 'uevent'),
                    'utf8',
                );
            } catch {
                return '';
            }
        }),
    );

    return hidrawNames.find((hidrawName, index) => {
        const uevent = ueventFiles[index] || '';
        return (
            uevent.includes(`HID_ID=0003:${steamDeckHidId}`) &&
            new RegExp(`^HID_PHYS=.*/${steamDeckHidInterface}$`, 'm').test(uevent)
        );
    });
}

/**
 * Opens a Steam Deck's built-in controller through its Linux HID device. Resolves to `undefined`
 * when this is not a Steam Deck.
 *
 * Steam keeps reading the same device. Linux gives every reader its own copy of each report.
 *
 * @category Internal
 */
export async function openSteamDeckController() {
    const hidrawName = await findSteamDeckHidName();

    if (!hidrawName) {
        return undefined;
    }

    const fileDescriptor = openSync(
        join('/dev', hidrawName),
        constants.O_RDWR | constants.O_NONBLOCK,
    );
    const state = {
        buttons: 0,
    };

    function readReport() {
        try {
            return readSync(fileDescriptor, reportBuffer) === steamDeckInputReportByteSize;
        } catch (error) {
            if (check.hasKey(error, 'code') && error.code === 'EAGAIN') {
                return false;
            }
            throw error;
        }
    }

    /** Annotated because this recurses. */
    function readPressedButtons(pressed: number): number {
        if (!readReport()) {
            return pressed;
        }

        const buttons = readSteamDeckButtons(reportBuffer);

        if (buttons == undefined) {
            return readPressedButtons(pressed);
        }

        const newlyPressed = buttons & ~state.buttons;
        state.buttons = buttons;
        return readPressedButtons(pressed | newlyPressed);
    }

    return {
        hidrawName,
        /**
         * Reads every report waiting from the controller.
         *
         * @returns Whether any matched button was pressed down since the last read.
         */
        readHasNewPress() {
            return readPressedButtons(0) !== 0;
        },
        /** Sets the grip motors' speeds until the controller stops them shortly after. */
        sendRumble({
            linuxRumble,
            ...magnitudes
        }: Readonly<
            {
                linuxRumble: SelectFrom<
                    Awaited<ReturnType<typeof createLinuxRumble>>,
                    {sendFeatureReport: true}
                >;
            } & Parameters<typeof createSteamDeckRumbleReport>[0]
        >) {
            linuxRumble.sendFeatureReport({
                fileDescriptor,
                report: createSteamDeckRumbleReport(magnitudes),
            });
        },
        close() {
            closeSync(fileDescriptor);
        },
    };
}

/**
 * The Steam Deck controller returned by {@link openSteamDeckController}.
 *
 * @category Internal
 */
export type SteamDeckController = NonNullable<Awaited<ReturnType<typeof openSteamDeckController>>>;
