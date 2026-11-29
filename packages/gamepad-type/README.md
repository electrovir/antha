# @antha/gamepad-type

Determine gamepad models, brands, and layouts based on the user operating system.

Detects the following per gamepad:

-   gamepad model
-   gamepad brand
-   gamepad input names

based on hardcoded, pre-collected data. You are also able to define new values for each in case any data is missing.

If you notice incorrect mappings, please enter updated information [on the demo page](https://antha-engine.github.io/gamepad/). Every browser, browser version, operating system, and operating system version combination produces different values so it's impossible for me to single-handedly account for them all.

It is encouraged that you use the package [`input-device-handler`](https://www.npmjs.com/package/input-device-handler) in conjunction with this one, but it is not required.

-   [demo page](https://antha-engine.github.io/gamepad/) (allows submitting gamepad mapping fixes)
-   [full API docs](https://electrovir.github.io/antha/docs)

# install

```sh
npm i @antha/gamepad-type
```

# usage

The primary export of this package is [`GamepadMatcher`](https://electrovir.github.io/antha/docs). Construct it once and reuse it: it caches each gamepad name's model. Its constructor accepts custom model maps, brand maps, and layouts to handle edge cases that this package doesn't cover. (If you find those edge cases, please either [open a ticket in the GitHub repo](https://github.com/electrovir/gamepad-type/issues/new) or submit your fixed data on [the demo page](https://antha-engine.github.io/gamepad/).) Change the model map later with `updateModelMap`, which clears the cache.

-   `findModel`: given the system-level gamepad id, determines the gamepad's model and brand. Also includes a model description string.
-   `findLayout`: given the system-level gamepad id, determines the gamepad's button and axe names (based on gamepad model and user operating system).

## examples

-   `findModel`

    <!-- example-link: src/readme-examples/getting-model.example.ts -->

    ```TypeScript
    import {InputDeviceHandler} from 'input-device-handler';
    import {GamepadMatcher} from '@antha/gamepad-type';

    const gamepadMatcher = new GamepadMatcher();

    // using window.navigator directly
    {
        const {gamepadBrand, gamepadModel, gamepadModelDescription} = gamepadMatcher.findModel(
            window.navigator.getGamepads()[0]?.id,
        );
    }

    // using InputDeviceHandler
    {
        const deviceHandler = new InputDeviceHandler();

        const {gamepadBrand, gamepadModel, gamepadModelDescription} = gamepadMatcher.findModel(
            deviceHandler.readAllDevices()[0],
        );
    }
    ```

-   `findLayout`

    <!-- example-link: src/readme-examples/getting-layout.example.ts -->

    ```TypeScript
    import {InputDeviceHandler} from 'input-device-handler';
    import {GamepadMatcher} from '@antha/gamepad-type';

    const gamepadMatcher = new GamepadMatcher();

    // using window.navigator directly
    {
        const maybeLayout = gamepadMatcher.findLayout(window.navigator.getGamepads()[0]?.id);

        maybeLayout?.inputMappings;
    }

    // using InputDeviceHandler
    {
        const deviceHandler = new InputDeviceHandler();

        const maybeLayout = gamepadMatcher.findLayout(deviceHandler.readAllDevices()[0]);

        maybeLayout?.inputMappings;
    }
    ```

-   `getGamepadInputIcons`

    <!-- example-link: src/readme-examples/getting-icons.example.ts -->

    ```TypeScript
    import {html} from 'element-vir';
    import {ViraIcon} from 'vira';
    import {GamepadMatcher, getGamepadInputIcons, KnownInput} from '@antha/gamepad-type';

    const {gamepadBrand, gamepadModel} = new GamepadMatcher().findModel(
        window.navigator.getGamepads()[0]?.id,
    );

    /** The first icon is the default. Empty when the gamepad lacks this input. */
    const [acceptIcon] = getGamepadInputIcons({
        gamepadBrand,
        gamepadModel,
        input: KnownInput.FaceAccept,
    });

    const template = html`
        <${ViraIcon.assign({
            icon: acceptIcon,
        })}></${ViraIcon}>
    `;
    ```

## icons

Every gamepad input in `KnownInput` has [Vira](https://www.npmjs.com/package/vira) icons for each supported gamepad, so you can show players the button they actually need to press. (This makes `element-vir` and `vira` peer dependencies.) The icons come from [Kenney Input Prompts](https://kenney.nl/assets/input-prompts) (CC0), restyled to stay readable on any background.

-   `getGamepadInputIcons`: given the gamepad model and brand from `GamepadMatcher.findModel`, returns the icons for an input. Unknown models fall back to their brand's newest model, and unknown brands fall back to Xbox icons. Steam gamepads with plain black and white face buttons (Steam Deck, Steam Frame) get the colored Xbox face button icons unless `usePlainSteamFaceIcons` is set.
-   `getGamepadStickIcon`: same as `getGamepadInputIcons` but returns the single icon for one `InputDirection` of a stick axis, like left stick up.
-   `gamepadIconSetInputIcons`: every icon for each `GamepadIconSet` (Xbox, PlayStation, Nintendo Switch, Steam Deck, etc.), if you want to pick the icon set yourself.
-   `keyboardInputIcons` and `mouseInputIcons`: icons for the keyboard and mouse input names that `input-device-handler` creates.

## predefined mappings

You can access all predefined mappings and values with the following exported values:

-   `PredefinedGamepadModel`: an enum of known gamepad models.
-   `PredefinedGamepadBrand`: an enum of known gamepad brands.
-   `predefinedGamepadModelDescriptions`: a map of `PredefinedGamepadModel` to description strings.
-   `defaultGamepadModelMap`: a list of known gamepad ids / names (strings or regular expressions) and their known gamepad models.
-   `defaultGamepadBrandMap`: a map of known gamepad models to their known gamepad brands.
-   `defaultGamepadLayouts`: an array of all known gamepad layouts.
