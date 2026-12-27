/* node:coverage disable: this only calls Steam. */
import {type SteamApi, SteamKeyboardLayout} from '@antha/steam';
import {assert} from '@augment-vir/assert';
import {readNativeText} from '../native-buffers.js';
import {
    type SteamMethodImplementations,
    type SteamworksContext,
} from '../steam-method-implementations.js';

/** Steam's `EFloatingGamepadTextInputMode`. */
const keyboardLayoutNumbers: Readonly<Record<SteamKeyboardLayout, number>> = {
    [SteamKeyboardLayout.SingleLine]: 0,
    [SteamKeyboardLayout.MultipleLines]: 1,
    [SteamKeyboardLayout.Email]: 2,
    [SteamKeyboardLayout.Number]: 3,
};

/**
 * Implements `steam.textInput`.
 *
 * @category Internal
 */
export function createTextInputMethods({
    dispatcher,
    steamworks: {
        appId: gameAppId,
        functions: {SteamUtils},
    },
}: Readonly<SteamworksContext>): SteamMethodImplementations<SteamApi['textInput']> {
    return {
        async askForText({allowMultipleLines, description, initialText, isPassword, maxLength}) {
            assert.isTrue(
                SteamUtils.ShowGamepadTextInput(
                    isPassword ? 1 : 0,
                    allowMultipleLines ? 1 : 0,
                    description,
                    maxLength,
                    initialText || '',
                ),
                'Steam failed to open its keyboard. It only works in Big Picture.',
            );

            const dismissal = await dispatcher.waitForCallback({
                name: 'GamepadTextInputDismissed',
                isMatch({appId}) {
                    return appId === gameAppId;
                },
                /** The player can take as long as they like. */
                timeout: undefined,
            });

            if (!dismissal?.isSubmitted) {
                return undefined;
            }

            /** One extra byte so the text always ends in a null character. */
            const text = Buffer.alloc(SteamUtils.GetEnteredGamepadTextLength() + 1);
            assert.isTrue(
                SteamUtils.GetEnteredGamepadTextInput(text, text.length),
                'Steam failed to read the entered text.',
            );
            return readNativeText(text);
        },
        showFloatingKeyboard({layout, textField}) {
            return SteamUtils.ShowFloatingGamepadTextInput(
                keyboardLayoutNumbers[layout],
                Math.round(textField.x),
                Math.round(textField.y),
                Math.round(textField.width),
                Math.round(textField.height),
            );
        },
        hideFloatingKeyboard() {
            SteamUtils.DismissFloatingGamepadTextInput();
        },
    };
}
