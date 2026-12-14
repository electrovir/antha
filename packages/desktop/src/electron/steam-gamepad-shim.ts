import {
    type SteamGamepadRumble,
    type SteamGamepadSnapshot,
} from '../steam/steam-virtual-gamepad.js';

/**
 * Replaces `navigator.getGamepads` in the game page so it returns the Steam virtual gamepads the
 * Electron main process reads, in place of every gamepad Chromium reports, each at the index of its
 * Steam slot. Until `subscribe` delivers at least one gamepad, Chromium's own list is returned
 * unchanged.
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
    sendRumble,
    subscribe,
}: Readonly<{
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
        const actuator = actuators.get(slot) || createActuator(slot);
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
         * nobody is using. Every other gamepad it reports is a physical controller, and Chromium's
         * ids can't tell which of them Steam already wraps in a virtual gamepad, so keeping them
         * would report wrapped controllers twice. Chromium also only reports a gamepad after its
         * first button press, so letting them take indexes would move Steam gamepads between
         * indexes mid-game.
         */
        const padCount = Math.max(...latest.pads.map((steamPad) => steamPad.slot)) + 1;

        return [...new Array<undefined>(padCount).keys()].map((slot): Gamepad | null => {
            const steamPad = latest.pads.find((pad) => pad.slot === slot);

            return steamPad
                ? {
                      axes: steamPad.axes,
                      buttons: steamPad.buttons,
                      id: steamPad.id,
                      index: slot,
                      connected: true,
                      mapping: 'standard',
                      timestamp: latest.timestamp,
                      vibrationActuator: readActuator(slot),
                  }
                : null;
        });
    };
}
