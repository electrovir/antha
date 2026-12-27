import {enumShape, optionalShape} from 'object-shape-tester';
import {defineSteamMethod} from '../steam-method.js';

/**
 * Layouts for Steam's floating keyboard.
 *
 * @category Internal
 */
export enum SteamKeyboardLayout {
    SingleLine = 'single-line',
    MultipleLines = 'multiple-lines',
    Email = 'email',
    Number = 'number',
}

/**
 * Definitions for `steam.textInput`: Steam's on-screen keyboards, for players without a real one.
 *
 * @category Internal
 */
export const steamTextInputApi = {
    /**
     * Asks for text with a full-screen keyboard. Only works in Big Picture and on the Steam Deck.
     * Resolves to `undefined` when the player cancels, and rejects when the keyboard can't open.
     */
    askForText: defineSteamMethod<string | undefined>()({
        /** The prompt above the text field. */
        description: '',
        maxLength: 0,
        initialText: optionalShape('', {
            alsoUndefined: true,
        }),
        isPassword: optionalShape(false, {
            alsoUndefined: true,
        }),
        allowMultipleLines: optionalShape(false, {
            alsoUndefined: true,
        }),
    }),
    /**
     * Shows a keyboard over the game that types into the focused element. Resolves to `false` when
     * the keyboard can't open, such as on a desktop PC.
     */
    showFloatingKeyboard: defineSteamMethod<boolean>()({
        layout: enumShape(SteamKeyboardLayout),
        /** The text field's place in the window, in pixels, so the keyboard doesn't cover it. */
        textField: {
            x: 0,
            y: 0,
            width: 0,
            height: 0,
        },
    }),
    hideFloatingKeyboard: defineSteamMethod<void>()({}),
};
