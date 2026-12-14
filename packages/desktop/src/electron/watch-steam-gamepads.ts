/* node:coverage disable: this reads Linux input devices in the Electron main process. */
// cspell:word hidraw joydev trackpad
import {type AnyDuration, convertDuration} from 'date-vir';
import {closeSync, constants, openSync, readdirSync, readSync} from 'node:fs';
import {readdir, readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {
    applyJoydevEvents,
    chooseSteamGamepadSlot,
    createRawJoydevState,
    joydevEventByteSize,
    type RawJoydevState,
    type SteamGamepadRumble,
    type SteamGamepadSnapshot,
    steamVirtualGamepadUsbId,
    toStandardGamepad,
    toSteamGamepadId,
} from '../steam/steam-virtual-gamepad.js';
import {type AppLog, AppLogLevel, AppLogSource} from './app-log.js';
import {createLinuxRumble} from './linux-rumble.js';
import {openSteamDeckController, type SteamDeckController} from './steam-deck-controller.js';
import {matchSteamDeckPress} from './steam-deck-pairing.js';

const inputClassDirPath = '/sys/class/input';
const pollInterval = {
    milliseconds: 8,
} as const satisfies AnyDuration;
const scanInterval = {
    milliseconds: 1000,
} as const satisfies AnyDuration;
/**
 * Steam's virtual gamepads only pass a rumble on when its strength changes, and then rumble for
 * about half a second. To hold a rumble, it is resent faster than that, alternating between the
 * requested strength and a slightly weaker one. Measured on a Steam Deck.
 */
const rumbleResendInterval = {
    milliseconds: 250,
} as const satisfies AnyDuration;
/** The Deck controller stops its grip motors about 50ms after the last rumble report. */
const steamDeckRumbleResendInterval = {
    milliseconds: 40,
} as const satisfies AnyDuration;
const rumbleAlternateOffset = 0.02;

/** Nudges a non-zero motor strength so it differs from the last one sent. */
function alternateMagnitude(magnitude: number) {
    if (magnitude <= 0) {
        return magnitude;
    }
    return magnitude >= rumbleAlternateOffset
        ? magnitude - rumbleAlternateOffset
        : magnitude + rumbleAlternateOffset;
}
/** Joydev buffers this many events per reader. Reading fewer only delays the rest. */
const readBuffer = Buffer.alloc(64 * joydevEventByteSize);

type OpenGamepad = {
    fileDescriptor: number;
    id: string;
    slot: number;
    raw: RawJoydevState;
    /** When a button on this gamepad was last pressed down, from `Date.now()`. */
    lastPressTime: number | undefined;
    forceFeedback:
        | {
              fileDescriptor: number;
              /** `undefined` until the first rumble effect is uploaded. */
              effectId: number | undefined;
          }
        | undefined;
};

async function readSysFile(...pathParts: ReadonlyArray<string>) {
    try {
        return (await readFile(join(inputClassDirPath, ...pathParts), 'utf8')).trim();
    } catch {
        return undefined;
    }
}

async function isSteamVirtualGamepad(joydevName: string) {
    const [
        vendorId,
        productId,
    ] = await Promise.all([
        readSysFile(joydevName, 'device', 'id', 'vendor'),
        readSysFile(joydevName, 'device', 'id', 'product'),
    ]);

    return (
        vendorId === steamVirtualGamepadUsbId.vendorId &&
        productId === steamVirtualGamepadUsbId.productId
    );
}

/** Reads whatever events are waiting without blocking. */
function readWaitingBytes(fileDescriptor: number) {
    try {
        return readBuffer.subarray(0, readSync(fileDescriptor, readBuffer));
    } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'EAGAIN') {
            return readBuffer.subarray(0, 0);
        }
        throw error;
    }
}

/** Opens the event device beside a joydev device, since Linux only takes rumble through that. */
function openForceFeedbackDevice(joydevName: string, appLog: AppLog) {
    try {
        const eventName = readdirSync(join(inputClassDirPath, joydevName, 'device')).find(
            (name) => {
                return /^event\d+$/.test(name);
            },
        );

        if (!eventName) {
            throw new Error('It has no event device.');
        }

        return openSync(join('/dev', 'input', eventName), constants.O_RDWR | constants.O_NONBLOCK);
    } catch (error) {
        appLog.write({
            level: AppLogLevel.Warning,
            source: AppLogSource.Desktop,
            message: `Gamepad '${joydevName}' cannot rumble`,
            error,
        });
        return undefined;
    }
}

/**
 * Reads every Steam Input virtual gamepad on Linux straight from its joydev device and reports
 * their state whenever it changes, picking up gamepads as they connect and disconnect.
 *
 * Chromium cannot be relied on for these: it treats every virtual input device as the same gamepad,
 * so with more than one Steam virtual gamepad the game usually gets one nobody is using.
 *
 * @category Internal
 * @returns Functions that read the current state, rumble a gamepad, and stop reading and close
 *   every device.
 */
export function watchSteamGamepads({
    appLog,
    onChange,
}: Readonly<{
    appLog: AppLog;
    onChange: (gamepads: SteamGamepadSnapshot[]) => void;
}>) {
    const gamepads = new Map<string, OpenGamepad>();
    const lastSlots = new Map<string, number>();
    const failedJoydevNames = new Set<string>();
    const rumbleResendTimers = new Map<string, ReturnType<typeof setInterval>>();
    const state: {
        hasLoggedRumbleFailure: boolean;
        hasLoggedSteamDeckFailure: boolean;
        isStopped: boolean;
        linuxRumble: ReturnType<typeof createLinuxRumble> | undefined;
        scanTimeout: ReturnType<typeof setTimeout> | undefined;
        steamDeck:
            | {
                  controller: SteamDeckController;
                  /** When a button on the Deck controller was last pressed down. */
                  lastPressTime: number | undefined;
                  /**
                   * The virtual gamepad Steam made for the Deck controller. Nothing in either
                   * device names the other, so this is learned from a press that shows up on both.
                   */
                  joydevName: string | undefined;
              }
            | undefined;
    } = {
        hasLoggedRumbleFailure: false,
        hasLoggedSteamDeckFailure: false,
        isStopped: false,
        linuxRumble: undefined,
        scanTimeout: undefined,
        steamDeck: undefined,
    };

    function readSnapshot() {
        return [...gamepads.values()].map((gamepad) => {
            return {
                ...toStandardGamepad(gamepad.raw),
                id: gamepad.id,
                slot: gamepad.slot,
            };
        });
    }

    function stopResendingRumble(joydevName: string) {
        clearInterval(rumbleResendTimers.get(joydevName));
        rumbleResendTimers.delete(joydevName);
    }

    function closeGamepad(joydevName: string, gamepad: Readonly<OpenGamepad>) {
        stopResendingRumble(joydevName);
        closeSync(gamepad.fileDescriptor);
        if (gamepad.forceFeedback) {
            closeSync(gamepad.forceFeedback.fileDescriptor);
        }
        gamepads.delete(joydevName);
        lastSlots.set(gamepad.id, gamepad.slot);
        if (state.steamDeck?.joydevName === joydevName) {
            state.steamDeck.joydevName = undefined;
        }
        appLog.write({
            level: AppLogLevel.Info,
            source: AppLogSource.Desktop,
            message: `Gamepad disconnected: ${gamepad.id}`,
        });
    }

    async function openGamepad(joydevName: string) {
        const [
            isSteamGamepad,
            deviceName,
        ] = await Promise.all([
            isSteamVirtualGamepad(joydevName),
            readSysFile(joydevName, 'device', 'name'),
        ]);

        if (!isSteamGamepad || state.isStopped) {
            return;
        }

        try {
            const fileDescriptor = openSync(
                join('/dev', 'input', joydevName),
                constants.O_RDONLY | constants.O_NONBLOCK,
            );
            const id = toSteamGamepadId(deviceName || '');
            const forceFeedbackFileDescriptor = openForceFeedbackDevice(joydevName, appLog);

            gamepads.set(joydevName, {
                fileDescriptor,
                id,
                slot: chooseSteamGamepadSlot({
                    id,
                    lastSlots,
                    takenSlots: [...gamepads.values()].map((gamepad) => gamepad.slot),
                }),
                /**
                 * Joydev answers the first read with every button and axis's current state. All
                 * zeros would show both triggers half pressed until the next poll.
                 */
                raw: applyJoydevEvents(createRawJoydevState(), readWaitingBytes(fileDescriptor)),
                lastPressTime: undefined,
                forceFeedback:
                    forceFeedbackFileDescriptor == undefined
                        ? undefined
                        : {
                              fileDescriptor: forceFeedbackFileDescriptor,
                              effectId: undefined,
                          },
            });
            failedJoydevNames.delete(joydevName);
            appLog.write({
                level: AppLogLevel.Info,
                source: AppLogSource.Desktop,
                message: `Gamepad connected: ${id}`,
            });
        } catch (error) {
            /** Udev grants access shortly after the device appears, so later scans retry. */
            if (!failedJoydevNames.has(joydevName)) {
                failedJoydevNames.add(joydevName);
                appLog.write({
                    level: AppLogLevel.Warning,
                    source: AppLogSource.Desktop,
                    message: `Failed to open gamepad '${joydevName}'`,
                    error,
                });
            }
        }
    }

    function logRumbleFailure(error: unknown) {
        if (!state.hasLoggedRumbleFailure) {
            state.hasLoggedRumbleFailure = true;
            appLog.write({
                level: AppLogLevel.Warning,
                source: AppLogSource.Desktop,
                message: 'Failed to rumble a gamepad',
                error,
            });
        }
    }

    async function rumble({
        duration,
        slot,
        strongMagnitude,
        weakMagnitude,
    }: Readonly<SteamGamepadRumble>) {
        try {
            /** Loaded on first use, so a game that never rumbles never loads koffi. */
            state.linuxRumble ||= createLinuxRumble();
            const linuxRumble = await state.linuxRumble;
            const joydevName = [...gamepads.entries()].find(
                ([
                    ,
                    gamepad,
                ]) => gamepad.slot === slot,
            )?.[0];

            if (!joydevName) {
                return;
            }

            stopResendingRumble(joydevName);

            const endTime =
                Date.now() +
                convertDuration(duration, {
                    milliseconds: true,
                }).milliseconds;
            const sendCount = {
                value: 0,
            };

            /**
             * Each sender returns whether the rumble is still playing.
             *
             * Steam plays a Deck controller rumble on its trackpad haptics. The grip motors are far
             * stronger, and only reachable through the Deck controller itself.
             */
            function sendSteamDeckRumble() {
                const steamDeck = state.steamDeck;

                if (!steamDeck || steamDeck.joydevName !== joydevName) {
                    return false;
                }

                const isStopping =
                    Date.now() >= endTime || (strongMagnitude <= 0 && weakMagnitude <= 0);

                steamDeck.controller.sendRumble({
                    linuxRumble,
                    strongMagnitude: isStopping ? 0 : strongMagnitude,
                    weakMagnitude: isStopping ? 0 : weakMagnitude,
                });
                return !isStopping;
            }

            function sendVirtualGamepadRumble() {
                const gamepad = joydevName ? gamepads.get(joydevName) : undefined;
                const forceFeedback = gamepad?.forceFeedback;

                if (!joydevName || !gamepad || !forceFeedback) {
                    return false;
                }

                const remainingMilliseconds = endTime - Date.now();
                const isStopping =
                    remainingMilliseconds <= 0 || (strongMagnitude <= 0 && weakMagnitude <= 0);

                if (isStopping && forceFeedback.effectId == undefined) {
                    return false;
                }

                const isAlternate = sendCount.value % 2 === 1;
                sendCount.value++;

                function toSentMagnitude(magnitude: number) {
                    if (isStopping) {
                        return 0;
                    }
                    return isAlternate ? alternateMagnitude(magnitude) : magnitude;
                }

                /**
                 * Stopping also uploads zero strength, since Steam's virtual gamepads ignore the
                 * stop itself while a pulse is playing.
                 */
                const effectId = linuxRumble.playRumble({
                    ...forceFeedback,
                    duration: {
                        milliseconds: isStopping ? 1 : remainingMilliseconds,
                    },
                    strongMagnitude: toSentMagnitude(strongMagnitude),
                    weakMagnitude: toSentMagnitude(weakMagnitude),
                });
                gamepads.set(joydevName, {
                    ...gamepad,
                    forceFeedback: {
                        ...forceFeedback,
                        effectId,
                    },
                });

                if (isStopping) {
                    linuxRumble.stopRumble({
                        ...forceFeedback,
                        effectId,
                    });
                }
                return !isStopping;
            }

            const isSteamDeck = state.steamDeck?.joydevName === joydevName;
            const sendRumble = isSteamDeck ? sendSteamDeckRumble : sendVirtualGamepadRumble;

            if (sendRumble()) {
                rumbleResendTimers.set(
                    joydevName,
                    setInterval(
                        () => {
                            try {
                                if (!sendRumble()) {
                                    stopResendingRumble(joydevName);
                                }
                            } catch (error) {
                                stopResendingRumble(joydevName);
                                logRumbleFailure(error);
                            }
                        },
                        isSteamDeck
                            ? steamDeckRumbleResendInterval.milliseconds
                            : rumbleResendInterval.milliseconds,
                    ),
                );
            }
        } catch (error) {
            logRumbleFailure(error);
        }
    }

    async function openSteamDeck() {
        try {
            const controller = await openSteamDeckController();

            if (!controller || state.isStopped) {
                controller?.close();
                return;
            }

            state.steamDeck = {
                controller,
                lastPressTime: undefined,
                joydevName: undefined,
            };
            appLog.write({
                level: AppLogLevel.Info,
                source: AppLogSource.Desktop,
                message: `Steam Deck controller opened: ${controller.hidrawName}`,
            });
        } catch (error) {
            /** Udev grants access shortly after the device appears, so later scans retry. */
            if (!state.hasLoggedSteamDeckFailure) {
                state.hasLoggedSteamDeckFailure = true;
                appLog.write({
                    level: AppLogLevel.Warning,
                    source: AppLogSource.Desktop,
                    message: 'Failed to open the Steam Deck controller',
                    error,
                });
            }
        }
    }

    async function scan() {
        if (!state.steamDeck) {
            await openSteamDeck();
        }

        try {
            const joydevNames = (await readdir(inputClassDirPath)).filter((name) => {
                return /^js\d+$/.test(name);
            });
            const sizeBefore = gamepads.size;

            [...gamepads.entries()]
                .filter(([joydevName]) => !joydevNames.includes(joydevName))
                .forEach(
                    ([
                        joydevName,
                        gamepad,
                    ]) => {
                        closeGamepad(joydevName, gamepad);
                    },
                );
            await Promise.all(
                joydevNames
                    .filter((joydevName) => !gamepads.has(joydevName))
                    .map((joydevName) => openGamepad(joydevName)),
            );

            if (gamepads.size !== sizeBefore) {
                onChange(readSnapshot());
            }
        } catch (error) {
            appLog.write({
                level: AppLogLevel.Warning,
                source: AppLogSource.Desktop,
                message: 'Failed to look for gamepads',
                error,
            });
        }

        if (!state.isStopped) {
            state.scanTimeout = setTimeout(() => void scan(), scanInterval.milliseconds);
        }
    }

    function closeSteamDeck() {
        if (state.steamDeck?.joydevName) {
            stopResendingRumble(state.steamDeck.joydevName);
        }
        state.steamDeck?.controller.close();
        state.steamDeck = undefined;
    }

    /** Links the Deck controller to the one virtual gamepad pressed at about the same time. */
    function matchSteamDeckGamepad(now: number) {
        const steamDeck = state.steamDeck;

        if (!steamDeck) {
            return;
        }

        try {
            if (steamDeck.controller.readHasNewPress()) {
                steamDeck.lastPressTime = now;
            }
        } catch {
            closeSteamDeck();
            return;
        }

        if (steamDeck.lastPressTime == undefined) {
            return;
        }

        const match = matchSteamDeckPress({
            deckPressTime: steamDeck.lastPressTime,
            now,
            gamepads: [...gamepads.entries()].map(
                ([
                    joydevName,
                    gamepad,
                ]) => {
                    return {
                        joydevName,
                        lastPressTime: gamepad.lastPressTime,
                    };
                },
            ),
        });

        if (!match.isSettled) {
            return;
        }

        steamDeck.lastPressTime = undefined;

        if (match.joydevName && match.joydevName !== steamDeck.joydevName) {
            steamDeck.joydevName = match.joydevName;
            appLog.write({
                level: AppLogLevel.Info,
                source: AppLogSource.Desktop,
                message: `Steam Deck controller is gamepad ${gamepads.get(match.joydevName)?.id || ''}`,
            });
        }
    }

    function poll() {
        const now = Date.now();
        const changes = [...gamepads.entries()].map(
            ([
                joydevName,
                gamepad,
            ]) => {
                try {
                    const bytes = readWaitingBytes(gamepad.fileDescriptor);

                    if (bytes.byteLength) {
                        const raw = applyJoydevEvents(gamepad.raw, bytes);
                        const hasNewPress = raw.buttons.some((value, index) => {
                            return value && !gamepad.raw.buttons[index];
                        });

                        gamepads.set(joydevName, {
                            ...gamepad,
                            raw,
                            lastPressTime: hasNewPress ? now : gamepad.lastPressTime,
                        });
                        return true;
                    }
                    return false;
                } catch {
                    /** The device was unplugged between scans. */
                    closeGamepad(joydevName, gamepad);
                    return true;
                }
            },
        );

        matchSteamDeckGamepad(now);

        if (changes.includes(true)) {
            onChange(readSnapshot());
        }
    }

    void scan();
    const pollIntervalId = setInterval(poll, pollInterval.milliseconds);

    return {
        /** Every connected gamepad's current state. */
        readSnapshot,
        /** Does nothing when no connected gamepad is in the given slot. */
        rumble,
        /** Stops reading and closes every device. */
        stop() {
            state.isStopped = true;
            clearTimeout(state.scanTimeout);
            clearInterval(pollIntervalId);
            closeSteamDeck();
            [...gamepads.entries()].forEach(
                ([
                    joydevName,
                    gamepad,
                ]) => {
                    closeGamepad(joydevName, gamepad);
                },
            );
        },
    };
}
