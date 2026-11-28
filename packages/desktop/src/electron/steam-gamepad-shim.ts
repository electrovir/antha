import {
    type SteamGamepadRumble,
    type SteamGamepadSnapshot,
} from '../steam/steam-virtual-gamepad.js';

/**
 * Replaces `navigator.getGamepads` in the game page so it returns the Steam virtual gamepads the
 * Electron main process reads, in place of the ones Chromium reports. Gamepads that are not Steam
 * virtual gamepads keep their Chromium index. Until `subscribe` delivers at least one gamepad,
 * Chromium's own list is returned unchanged.
 *
 * Each Steam virtual gamepad's `vibrationActuator` plays `dual-rumble` effects through
 * `sendRumble`, and rejects `trigger-rumble` effects with a `NotSupportedError`.
 *
 * Electron serializes this function into the page, so its body must not reference anything outside
 * itself.
 *
 * @category Internal
 */
export function installSteamGamepadShim({
    replacedIdPart,
    sendRumble,
    subscribe,
}: Readonly<{
    /** Part of the id of every gamepad Chromium reports that this replaces. */
    replacedIdPart: string;
    sendRumble: (rumble: SteamGamepadRumble) => void;
    subscribe: (listener: (pads: ReadonlyArray<SteamGamepadSnapshot>) => void) => void;
}>) {
    const nativeGetGamepads = navigator.getGamepads.bind(navigator);
    const latest: {
        pads: ReadonlyArray<SteamGamepadSnapshot>;
        timestamp: number;
    } = {
        pads: [],
        timestamp: 0,
    };
    const actuators = new Map<number, GamepadHapticActuator>();

    function createActuator(slot: number): GamepadHapticActuator {
        const current: {
            finish: ((result: GamepadHapticsResult) => void) | undefined;
        } = {
            finish: undefined,
        };

        return {
            async playEffect(
                type,
                {duration = 0, startDelay = 0, strongMagnitude = 0, weakMagnitude = 0} = {},
            ) {
                if (type !== 'dual-rumble') {
                    throw new DOMException(
                        `Steam virtual gamepads cannot play '${type}' effects.`,
                        'NotSupportedError',
                    );
                }

                current.finish?.('preempted');

                return await new Promise<GamepadHapticsResult>((resolve) => {
                    const startTimeout = setTimeout(() => {
                        sendRumble({
                            slot,
                            strongMagnitude,
                            weakMagnitude,
                            duration: {
                                milliseconds: duration,
                            },
                        });
                    }, startDelay);
                    const endTimeout = setTimeout(() => {
                        finish('complete');
                    }, startDelay + duration);

                    function finish(result: GamepadHapticsResult) {
                        clearTimeout(startTimeout);
                        clearTimeout(endTimeout);
                        current.finish = undefined;
                        resolve(result);
                    }

                    current.finish = finish;
                });
            },
            reset() {
                current.finish?.('preempted');
                sendRumble({
                    slot,
                    strongMagnitude: 0,
                    weakMagnitude: 0,
                    duration: {
                        milliseconds: 0,
                    },
                });
                return Promise.resolve('complete');
            },
        };
    }

    function readActuator(slot: number) {
        const actuator = actuators.get(slot) ?? createActuator(slot);
        actuators.set(slot, actuator);
        return actuator;
    }

    subscribe((pads) => {
        latest.pads = pads;
        latest.timestamp = performance.now();
    });

    navigator.getGamepads = () => {
        const nativePads = nativeGetGamepads();

        if (!latest.pads.length) {
            return nativePads;
        }

        /**
         * Chromium merges every Steam virtual gamepad into one, which usually reads a gamepad
         * nobody is using.
         */
        const keptPads = nativePads.filter(
            (pad): pad is Gamepad => !!pad && !pad.id.includes(replacedIdPart),
        );
        const slotCount = nativePads.length + latest.pads.length;
        const freeIndexes = [...new Array<undefined>(slotCount).keys()].filter(
            (index) => !keptPads.some((pad) => pad.index === index),
        );
        const sortedSteamPads = latest.pads.toSorted((a, b) => a.slot - b.slot);
        const steamPads = freeIndexes.flatMap((index, order): Gamepad[] => {
            const steamPad = sortedSteamPads[order];

            return steamPad
                ? [
                      {
                          axes: steamPad.axes,
                          buttons: steamPad.buttons,
                          id: steamPad.id,
                          index,
                          connected: true,
                          mapping: 'standard',
                          timestamp: latest.timestamp,
                          vibrationActuator: readActuator(steamPad.slot),
                      },
                  ]
                : [];
        });
        const allPads = [
            ...keptPads,
            ...steamPads,
        ];
        const padCount = Math.max(nativePads.length, ...allPads.map((pad) => pad.index + 1));

        return [...new Array<undefined>(padCount).keys()].map((index) => {
            return allPads.find((pad) => pad.index === index) ?? null;
        });
    };
}
