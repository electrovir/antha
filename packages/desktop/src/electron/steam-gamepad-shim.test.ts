import {assert, assertWrap} from '@augment-vir/assert';
import {type MaybePromise, selectFrom} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {
    type SteamGamepadRumble,
    type SteamGamepadSnapshot,
    steamVirtualGamepadIdPart,
    toSteamGamepadId,
} from '../steam/steam-virtual-gamepad.js';
import {installSteamGamepadShim} from './steam-gamepad-shim.js';

const otherGamepad = {
    id: 'Other Gamepad (Vendor: 1234 Product: 5678)',
    index: 1,
};

function createSnapshot(slot: number): SteamGamepadSnapshot {
    return {
        id: toSteamGamepadId(`Microsoft X-Box 360 pad ${slot}`),
        slot,
        buttons: [],
        axes: [],
    };
}

async function withShim(
    callback: (
        shim: Readonly<{
            sendGamepads: (pads: SteamGamepadSnapshot[]) => void;
            sentRumbles: ReadonlyArray<SteamGamepadRumble>;
        }>,
    ) => MaybePromise<void>,
) {
    const nativeGamepads = [
        {
            id: toSteamGamepadId('Microsoft X-Box 360 pad 1'),
            index: 0,
        },
        otherGamepad,
        null,
        null,
    ] satisfies (Pick<Gamepad, 'id' | 'index'> | null)[] as (Gamepad | null)[];
    const originalDescriptor = Object.getOwnPropertyDescriptor(navigator, 'getGamepads');
    Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        writable: true,
        value() {
            return nativeGamepads;
        },
    });

    try {
        const listeners: ((pads: ReadonlyArray<SteamGamepadSnapshot>) => void)[] = [];
        const sentRumbles: SteamGamepadRumble[] = [];
        installSteamGamepadShim({
            replacedIdPart: steamVirtualGamepadIdPart,
            sendRumble(rumble) {
                sentRumbles.push(rumble);
            },
            subscribe(listener) {
                listeners.push(listener);
            },
        });
        await callback({
            sendGamepads(pads) {
                listeners.forEach((listener) => listener(pads));
            },
            sentRumbles,
        });
    } finally {
        if (originalDescriptor) {
            Object.defineProperty(navigator, 'getGamepads', originalDescriptor);
        } else {
            Reflect.deleteProperty(navigator, 'getGamepads');
        }
    }
}

function readGamepadIds() {
    return navigator.getGamepads().map((gamepad) => {
        return gamepad
            ? selectFrom(gamepad, {
                  id: true,
                  index: true,
              })
            : null;
    });
}

describe(installSteamGamepadShim.name, () => {
    it('replaces the gamepad Chromium merged with every Steam gamepad', async () => {
        await withShim(({sendGamepads}) => {
            sendGamepads([
                createSnapshot(1),
                createSnapshot(0),
            ]);

            assert.deepEquals(readGamepadIds(), [
                {
                    id: toSteamGamepadId('Microsoft X-Box 360 pad 0'),
                    index: 0,
                },
                otherGamepad,
                {
                    id: toSteamGamepadId('Microsoft X-Box 360 pad 1'),
                    index: 2,
                },
                null,
            ]);
        });
    });
    it("keeps Chromium's gamepads until Steam gamepads arrive", async () => {
        await withShim(() => {
            assert.deepEquals(readGamepadIds(), [
                {
                    id: toSteamGamepadId('Microsoft X-Box 360 pad 1'),
                    index: 0,
                },
                otherGamepad,
                null,
                null,
            ]);
        });
    });
    it('sends the latest dual-rumble effect and preempts the one before it', async () => {
        await withShim(async ({sendGamepads, sentRumbles}) => {
            sendGamepads([
                createSnapshot(1),
            ]);
            const actuator = assertWrap.isDefined(navigator.getGamepads()[0]?.vibrationActuator);

            const results = await Promise.all([
                actuator.playEffect('dual-rumble', {
                    duration: 1000,
                    strongMagnitude: 1,
                }),
                actuator.playEffect('dual-rumble', {
                    weakMagnitude: 0.5,
                }),
            ]);

            assert.deepEquals(
                {
                    results,
                    sentRumbles,
                },
                {
                    results: [
                        'preempted',
                        'complete',
                    ],
                    sentRumbles: [
                        {
                            slot: 1,
                            strongMagnitude: 0,
                            weakMagnitude: 0.5,
                            duration: {
                                milliseconds: 0,
                            },
                        },
                    ],
                },
            );
        });
    });
    it('stops the playing effect on reset', async () => {
        await withShim(async ({sendGamepads, sentRumbles}) => {
            sendGamepads([
                createSnapshot(1),
            ]);
            const actuator = assertWrap.isDefined(navigator.getGamepads()[0]?.vibrationActuator);
            const playing = actuator.playEffect('dual-rumble', {
                duration: 1000,
                startDelay: 1000,
                strongMagnitude: 1,
            });

            assert.deepEquals(
                {
                    resetResult: await actuator.reset(),
                    playResult: await playing,
                    sentRumbles,
                },
                {
                    resetResult: 'complete',
                    playResult: 'preempted',
                    sentRumbles: [
                        {
                            slot: 1,
                            strongMagnitude: 0,
                            weakMagnitude: 0,
                            duration: {
                                milliseconds: 0,
                            },
                        },
                    ],
                },
            );
        });
    });
    it('rejects trigger-rumble effects', async () => {
        await withShim(async ({sendGamepads}) => {
            sendGamepads([
                createSnapshot(0),
            ]);

            await assert.throws(
                () => {
                    return assertWrap
                        .isDefined(navigator.getGamepads()[0]?.vibrationActuator)
                        .playEffect('trigger-rumble');
                },
                {
                    matchMessage: "cannot play 'trigger-rumble' effects",
                },
            );
        });
    });
});
