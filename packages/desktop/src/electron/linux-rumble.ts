/* node:coverage disable: this calls libc on Linux through koffi. */
// cspell:words hidiocsfeature hidraw ioctl eviocsff koffi libc
import {type AnyDuration, convertDuration} from 'date-vir';
import {writeSync} from 'node:fs';

/**
 * `EVIOCSFF`, the ioctl that uploads a force feedback effect, for the 48-byte `struct ff_effect`
 * that 64-bit Linux uses.
 */
const uploadEffectRequest = 0x40_30_45_80;
const effectByteSize = 48;
/** `FF_RUMBLE` from `linux/input.h`. */
const rumbleEffectType = 0x50;
/** `EV_FF` from `linux/input.h`. */
const forceFeedbackEventType = 0x15;
/** A 64-bit `struct input_event`. */
const inputEventByteSize = 24;
const maxMagnitude = 0xff_ff;
const maxReplayDuration = {
    milliseconds: 0xff_ff,
} as const satisfies AnyDuration;

/** `HIDIOCSFEATURE(length)` from `linux/hidraw.h`. */
function toSendFeatureReportRequest(reportByteSize: number) {
    return (0xc0_00_48_06 | (reportByteSize << 16)) >>> 0;
}

function writeEffectEvent({
    effectId,
    fileDescriptor,
    playCount,
}: Readonly<{
    effectId: number;
    fileDescriptor: number;
    /** Zero stops the effect. */
    playCount: number;
}>) {
    /** After the 16-byte timestamp come `type`, `code`, and `value`. */
    const event = Buffer.alloc(inputEventByteSize);
    event.writeUInt16LE(forceFeedbackEventType, 16);
    event.writeUInt16LE(effectId, 18);
    event.writeInt32LE(playCount, 20);
    writeSync(fileDescriptor, event);
}

function toMagnitude(value: number) {
    return Math.round(Math.min(Math.max(value, 0), 1) * maxMagnitude);
}

/**
 * Loads libc through koffi and returns functions that play rumble on a Linux input event device
 * (`/dev/input/eventN`) or send HID reports to one (`/dev/hidrawN`), opened for writing. Rejects
 * when koffi's native module or libc cannot be loaded.
 *
 * @category Internal
 */
export async function createLinuxRumble() {
    const koffi = await import('koffi');
    const ioctl = koffi
        .load('libc.so.6')
        .func('int ioctl(int fileDescriptor, unsigned long request, ...)');

    return {
        /**
         * Uploads a rumble effect into the device's `effectId` slot, or a new slot when `effectId`
         * is `undefined`, and starts it. Each upload to the same slot replaces the effect playing
         * there.
         *
         * @returns The slot's effect id, for later calls.
         */
        playRumble({
            duration,
            effectId,
            fileDescriptor,
            strongMagnitude,
            weakMagnitude,
        }: Readonly<{
            duration: Readonly<AnyDuration>;
            effectId: number | undefined;
            fileDescriptor: number;
            strongMagnitude: number;
            weakMagnitude: number;
        }>) {
            /**
             * `struct ff_effect` fields: `type`, `id`, `replay.length`, then the rumble union's
             * `strong_magnitude` and `weak_magnitude`. An `id` of -1 asks the kernel for a new
             * slot.
             */
            const effect = Buffer.alloc(effectByteSize);
            effect.writeUInt16LE(rumbleEffectType, 0);
            effect.writeInt16LE(effectId ?? -1, 2);
            effect.writeUInt16LE(
                Math.min(
                    Math.round(
                        convertDuration(duration, {
                            milliseconds: true,
                        }).milliseconds,
                    ),
                    maxReplayDuration.milliseconds,
                ),
                10,
            );
            effect.writeUInt16LE(toMagnitude(strongMagnitude), 16);
            effect.writeUInt16LE(toMagnitude(weakMagnitude), 18);

            if (Number(ioctl(fileDescriptor, uploadEffectRequest, 'void *', effect)) < 0) {
                throw new Error(`Failed to upload a rumble effect (errno ${koffi.errno()}).`);
            }

            /** The kernel writes the effect's id back into the struct. */
            const uploadedEffectId = effect.readInt16LE(2);
            writeEffectEvent({
                effectId: uploadedEffectId,
                fileDescriptor,
                playCount: 1,
            });

            return uploadedEffectId;
        },
        /**
         * Sends a feature report to a Linux HID device (`/dev/hidrawN`) opened for writing. The
         * report's first byte is its report id.
         */
        sendFeatureReport({
            fileDescriptor,
            report,
        }: Readonly<{
            fileDescriptor: number;
            report: Buffer;
        }>) {
            if (
                Number(
                    ioctl(
                        fileDescriptor,
                        toSendFeatureReportRequest(report.byteLength),
                        'void *',
                        report,
                    ),
                ) < 0
            ) {
                throw new Error(`Failed to send a HID feature report (errno ${koffi.errno()}).`);
            }
        },
        /** Stops the effect in the `effectId` slot. The effect stays uploaded. */
        stopRumble({
            effectId,
            fileDescriptor,
        }: Readonly<{
            effectId: number;
            fileDescriptor: number;
        }>) {
            writeEffectEvent({
                effectId,
                fileDescriptor,
                playCount: 0,
            });
        },
    };
}
