/* node:coverage disable: this calls libc on Linux through koffi. */
// cspell:words ioctl eviocsff koffi libc
import {writeSync} from 'node:fs';

/**
 * `EVIOCSFF`, the ioctl that uploads a force feedback effect, for the 48-byte `struct ff_effect`
 * that 64-bit Linux uses.
 */
const uploadEffectRequest = 0x40_30_45_80;
const effectByteSize = 48;
const rumbleEffectType = 0x50;
const forceFeedbackEventType = 0x15;
/** A 64-bit `struct input_event`. */
const inputEventByteSize = 24;
const maxMagnitude = 0xff_ff;
const maxReplayMilliseconds = 0xff_ff;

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
 * (`/dev/input/eventN`) opened for writing. Rejects when koffi's native module or libc cannot be
 * loaded.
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
         * is `-1`, and starts it. Each upload to the same slot replaces the effect playing there.
         *
         * @returns The slot's effect id, for later calls.
         */
        playRumble({
            durationMilliseconds,
            effectId,
            fileDescriptor,
            strongMagnitude,
            weakMagnitude,
        }: Readonly<{
            durationMilliseconds: number;
            effectId: number;
            fileDescriptor: number;
            strongMagnitude: number;
            weakMagnitude: number;
        }>) {
            const effect = Buffer.alloc(effectByteSize);
            effect.writeUInt16LE(rumbleEffectType, 0);
            effect.writeInt16LE(effectId, 2);
            effect.writeUInt16LE(
                Math.min(Math.round(durationMilliseconds), maxReplayMilliseconds),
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
