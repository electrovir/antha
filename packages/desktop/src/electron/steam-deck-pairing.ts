// cspell:word joydev
import {check} from '@augment-vir/assert';
import {type AnyDuration} from 'date-vir';

/**
 * How close together a press on the Deck controller and a press on one virtual gamepad must be to
 * count as the same press.
 */
const steamDeckPressMatchWindow = {
    milliseconds: 50,
} as const satisfies AnyDuration;

/**
 * Finds the virtual gamepad that a Deck controller press also showed up on. Steam relays the press
 * to its virtual gamepad after the Deck controller reports it, so this waits until that relayed
 * press has had time to arrive before deciding.
 *
 * @category Internal
 * @returns `isSettled: false` while it is too early to decide. Once settled, `joydevName` is the
 *   one gamepad pressed at about the same time, or `undefined` when none or several were.
 */
export function matchSteamDeckPress({
    deckPressTime,
    now,
    gamepads,
}: Readonly<{
    /** When the Deck controller was pressed, from `Date.now()`. */
    deckPressTime: number;
    /** The current time, from `Date.now()`. */
    now: number;
    gamepads: ReadonlyArray<
        Readonly<{
            joydevName: string;
            lastPressTime: number | undefined;
        }>
    >;
}>) {
    if (now - deckPressTime <= steamDeckPressMatchWindow.milliseconds) {
        return {
            isSettled: false,
            joydevName: undefined,
        };
    }

    const pressedGamepads = gamepads.filter((gamepad) => {
        return (
            gamepad.lastPressTime != undefined &&
            Math.abs(gamepad.lastPressTime - deckPressTime) <=
                steamDeckPressMatchWindow.milliseconds
        );
    });

    return {
        isSettled: true,
        joydevName: check.isLengthExactly(pressedGamepads, 1)
            ? pressedGamepads[0].joydevName
            : undefined,
    };
}
