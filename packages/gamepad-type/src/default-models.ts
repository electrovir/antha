import {
    type GamepadBrandMap,
    type GamepadModelMap,
    PredefinedGamepadBrand,
    PredefinedGamepadModel,
} from './gamepad-model.js';

/**
 * Gamepad mappings of gamepad ids / names to GamepadModel defined by the
 * [gamepad-type](https://www.npmjs.com/package/gamepad-type) package.
 *
 * @category Defaults
 */
export const defaultGamepadModelMap: GamepadModelMap = [
    /** Safari detected OEM Switch Pro gamepad name. */
    {
        match: 'Pro Controller Extended Gamepad',
        gamepadModel: PredefinedGamepadModel.SwitchPro,
    },
    /** Safari detected OEM Xbox Wireless gamepad name. */
    {
        match: 'Xbox Wireless Controller Extended Gamepad',
        gamepadModel: PredefinedGamepadModel.XboxWireless,
    },
    /** Safari detected OEM DualSense gamepad name. */
    {
        match: 'DualSense Wireless Controller Extended Gamepad',
        gamepadModel: PredefinedGamepadModel.PlaystationDualSense,
    },
    /** Safari detected OEM DualSense gamepad name. (Yes, another one.) */
    {
        match: 'Wireless Controller Extended Gamepad',
        gamepadModel: PredefinedGamepadModel.PlaystationDualSense,
    },

    /** Firefox detected OEM DualSense gamepad name. */
    {
        match: '54c-ce6-Wireless Controller',
        gamepadModel: PredefinedGamepadModel.PlaystationDualSense,
    },
    /** Firefox detected OEM Xbox Wireless gamepad name. */
    {
        match: '45e-b13-Xbox Wireless Controller',
        gamepadModel: PredefinedGamepadModel.XboxWireless,
    },
    /** Firefox detected Xbox 360 gamepad name. */
    {
        match: '045e-02a1-Xbox 360 Wireless Receiver',
        gamepadModel: PredefinedGamepadModel.Xbox360,
    },
    /** Firefox detected name of every Steam Input virtual gamepad, the Steam Deck's included. */
    {
        match: /^28de-11ff-Microsoft X-Box 360 pad \d+$/i,
        gamepadModel: PredefinedGamepadModel.SteamDeck,
    },

    /** Chrome detected OEM Switch Pro gamepad name. */
    {
        match: 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)',
        gamepadModel: PredefinedGamepadModel.SwitchPro,
    },
    /** Chrome detected OEM DualSense gamepad name. */
    {
        match: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
        gamepadModel: PredefinedGamepadModel.PlaystationDualSense,
    },
    /** Chrome detected OEM Xbox Wireless gamepad name. */
    {
        match: 'Xbox Series X Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b12)',
        gamepadModel: PredefinedGamepadModel.XboxWireless,
    },
    /** Chrome detected name of every Steam Input virtual gamepad, the Steam Deck's included. */
    {
        match: /^Microsoft X-Box 360 pad \d+ \(STANDARD GAMEPAD Vendor: 28de Product: 11ff\)$/i,
        gamepadModel: PredefinedGamepadModel.SteamDeck,
    },
    /** Chrome detected Xbox 360 gamepad name. */
    {
        match: 'Xbox 360 Wireless Receiver (STANDARD GAMEPAD Vendor: 045e Product: 02a1)',
        gamepadModel: PredefinedGamepadModel.Xbox360,
    },

    /** Inputs from external users. */

    {
        match: 'DUALSHOCK 4 Wireless Controller Extended Gamepad',
        gamepadModel: PredefinedGamepadModel.PlaystationDualShock4, // e9ed532bca264299849b10d076040798
    },
    {
        match: 'DUALSHOCK 4 Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)',
        gamepadModel: PredefinedGamepadModel.PlaystationDualShock4, // 9e8343773463416683ac7501d766e682
    },
    {
        match: '54c-9cc-DUALSHOCK 4 Wireless Controller',
        gamepadModel: PredefinedGamepadModel.PlaystationDualShock4, // 25024a8747044b43b71608ffa13c18c7
    },
    {
        match: 'HID-compliant game controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
        gamepadModel: PredefinedGamepadModel.XboxWireless, // issues #6578763126
    },
];

/**
 * PredefinedGamepadBrand for each PredefinedGamepadModel.
 *
 * @category Defaults
 */
export const defaultGamepadBrandMap: GamepadBrandMap = {
    [PredefinedGamepadModel.SwitchPro]: PredefinedGamepadBrand.Nintendo,
    [PredefinedGamepadModel.Xbox360]: PredefinedGamepadBrand.Microsoft,
    [PredefinedGamepadModel.XboxWireless]: PredefinedGamepadBrand.Microsoft,
    [PredefinedGamepadModel.PlaystationDualSense]: PredefinedGamepadBrand.Sony,
    [PredefinedGamepadModel.PlaystationDualShock]: PredefinedGamepadBrand.Sony,
    [PredefinedGamepadModel.PlaystationDualShock4]: PredefinedGamepadBrand.Sony,
    [PredefinedGamepadModel.SteamDeck]: PredefinedGamepadBrand.Valve,
};
