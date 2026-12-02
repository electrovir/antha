// cspell:word joydev
import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {
    applyJoydevEvents,
    chooseSteamGamepadSlot,
    createRawJoydevState,
    joydevEventByteSize,
    toStandardGamepad,
    toSteamGamepadId,
} from './steam-virtual-gamepad.js';

function toJoydevBytes(
    events: ReadonlyArray<{
        type: number;
        number: number;
        value: number;
    }>,
) {
    const bytes = new Uint8Array(events.length * joydevEventByteSize);
    const view = new DataView(bytes.buffer);
    events.forEach((event, index) => {
        const offset = index * joydevEventByteSize;
        view.setInt16(offset + 4, event.value, true);
        view.setUint8(offset + 6, event.type);
        view.setUint8(offset + 7, event.number);
    });
    return bytes;
}

describe(applyJoydevEvents.name, () => {
    it('applies button, axis, and startup events and ignores unknown controls', () => {
        const raw = applyJoydevEvents(
            createRawJoydevState(),
            toJoydevBytes([
                /** A startup event reporting the left trigger's resting value. */
                {
                    type: 0x82,
                    number: 2,
                    value: -32_767,
                },
                {
                    type: 0x01,
                    number: 0,
                    value: 1,
                },
                {
                    type: 0x02,
                    number: 7,
                    value: -32_767,
                },
                {
                    type: 0x01,
                    number: 40,
                    value: 1,
                },
            ]),
        );

        assert.deepEquals(raw, {
            buttons: [
                1,
                0,
                0,
                0,
                0,
                0,
                0,
                0,
                0,
                0,
                0,
            ],
            axes: [
                0,
                0,
                -32_767,
                0,
                0,
                0,
                0,
                -32_767,
            ],
        });
    });
    it('ignores a trailing partial event', () => {
        assert.deepEquals(
            applyJoydevEvents(createRawJoydevState(), new Uint8Array(joydevEventByteSize - 1)),
            createRawJoydevState(),
        );
    });
});

describe(toStandardGamepad.name, () => {
    it('maps the Xbox 360 layout to the standard layout', () => {
        const gamepad = toStandardGamepad({
            /** Start, guide, and the right stick's click. */
            buttons: [
                0,
                0,
                0,
                0,
                0,
                0,
                0,
                1,
                1,
                0,
                1,
            ],
            /** Left stick right, left trigger halfway, right trigger released, d-pad up. */
            axes: [
                32_767,
                0,
                0,
                0,
                -32_767,
                -32_767,
                0,
                -32_767,
            ],
        });

        assert.deepEquals(
            {
                pressedButtons: gamepad.buttons
                    .map((button, index) => (button.pressed ? index : -1))
                    .filter((index) => index >= 0),
                leftTriggerValue: gamepad.buttons[6]?.value,
                axes: gamepad.axes,
            },
            {
                pressedButtons: [
                    6,
                    9,
                    11,
                    12,
                    16,
                ],
                leftTriggerValue: 0.5,
                axes: [
                    1,
                    0,
                    0,
                    -1,
                ],
            },
        );
    });
    it('centers axes the device does not report', () => {
        assert.deepEquals(
            toStandardGamepad({
                buttons: [],
                axes: [],
            }).axes,
            [
                0,
                0,
                0,
                0,
            ],
        );
    });
});

describe(toSteamGamepadId.name, () => {
    it('matches the id Chromium gives the same gamepad', () => {
        assert.strictEquals(
            toSteamGamepadId('Microsoft X-Box 360 pad 0'),
            'Microsoft X-Box 360 pad 0 (STANDARD GAMEPAD Vendor: 28de Product: 11ff)',
        );
    });
});

describe(chooseSteamGamepadSlot.name, () => {
    const lastSlots = new Map([
        [
            toSteamGamepadId('Microsoft X-Box 360 pad 0'),
            0,
        ],
        [
            toSteamGamepadId('Microsoft X-Box 360 pad 1'),
            1,
        ],
        [
            toSteamGamepadId('Microsoft X-Box 360 pad 2'),
            2,
        ],
    ]);

    it('gives gamepads that reconnect in reverse order their last slots back', () => {
        const slots = [
            'Microsoft X-Box 360 pad 2',
            'Microsoft X-Box 360 pad 1',
            'Microsoft X-Box 360 pad 0',
        ].reduce<number[]>((takenSlots, deviceName) => {
            return [
                ...takenSlots,
                chooseSteamGamepadSlot({
                    id: toSteamGamepadId(deviceName),
                    lastSlots,
                    takenSlots,
                }),
            ];
        }, []);

        assert.deepEquals(
            slots,
            [
                2,
                1,
                0,
            ],
        );
    });
    it('gives the lowest free slot when the last slot was taken', () => {
        assert.strictEquals(
            chooseSteamGamepadSlot({
                id: toSteamGamepadId('Microsoft X-Box 360 pad 1'),
                lastSlots,
                takenSlots: [
                    1,
                    0,
                ],
            }),
            2,
        );
    });
    it('gives a new gamepad the lowest free slot', () => {
        assert.strictEquals(
            chooseSteamGamepadSlot({
                id: toSteamGamepadId('Microsoft X-Box 360 pad 3'),
                lastSlots,
                takenSlots: [
                    0,
                    2,
                ],
            }),
            1,
        );
    });
});
