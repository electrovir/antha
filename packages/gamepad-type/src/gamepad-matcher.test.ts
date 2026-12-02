/* eslint-disable @typescript-eslint/no-non-null-assertion */

import {assert, assertWrap} from '@augment-vir/assert';
import {describe, it, itCases} from '@augment-vir/test';
import {defaultGamepadLayouts, standardMappingGamepadLayout} from './default-layouts.js';
import {defaultGamepadModelMap} from './default-models.js';
import {mockGamepads} from './demo/util/gamepad.mock.js';
import {mockLayouts} from './gamepad-layout.mock.js';
import {
    GamepadMatcher,
    type GamepadMatcherOptions,
    type GamepadToMatch,
} from './gamepad-matcher.js';
import {PredefinedGamepadBrand, PredefinedGamepadModel} from './gamepad-model.js';

function findLayout({
    gamepad,
    ...options
}: Readonly<
    GamepadMatcherOptions & {
        gamepad: GamepadToMatch;
    }
>) {
    return new GamepadMatcher(options).findLayout(gamepad);
}

function findModel({
    gamepad,
    ...options
}: Readonly<
    GamepadMatcherOptions & {
        gamepad: GamepadToMatch;
    }
>) {
    return new GamepadMatcher(options).findModel(gamepad);
}

function findDefaultLayout({
    gamepadModel,
    browserName,
}: Readonly<{
    gamepadModel: PredefinedGamepadModel;
    browserName: string;
}>) {
    return assertWrap.isDefined(
        defaultGamepadLayouts.find((layout) => {
            return (
                layout.gamepadModels.includes(gamepadModel) &&
                layout.systemVersions.some((systemVersions) => {
                    return systemVersions.browserName === browserName;
                })
            );
        }),
    );
}

describe(GamepadMatcher.prototype.findLayout.name, () => {
    itCases(findLayout, [
        {
            it: 'finds nothing from an unexpected device name',
            input: {
                gamepad: {
                    deviceName: 'hi this is not real',
                },
            },
            expect: undefined,
        },
        {
            it: 'falls back to the standard layout for an unknown standard gamepad',
            input: {
                gamepad: {
                    ...mockGamepads[0]!,
                    deviceName: 'hi this is not real',
                },
            },
            expect: standardMappingGamepadLayout,
        },
        {
            it: 'finds nothing for an unknown gamepad without the standard mapping',
            input: {
                gamepad: {
                    deviceName: 'hi this is not real',
                    deviceDetails: {
                        ...mockGamepads[0]!.deviceDetails,
                        mapping: '',
                    },
                },
            },
            expect: undefined,
        },
        {
            it: 'finds nothing when the gamepad is absent',
            input: {
                gamepad: undefined,
            },
            expect: undefined,
        },
        {
            it: 'finds a default layout',
            input: {
                gamepad: {
                    deviceName: 'Pro Controller Extended Gamepad',
                },
                systemVersions: defaultGamepadLayouts[0]!.systemVersions[0]!,
            },
            expect: defaultGamepadLayouts[0],
        },
        {
            it: 'is case insensitive',
            input: {
                gamepad: {
                    deviceName: 'pro controller extended gamepad',
                },
                systemVersions: defaultGamepadLayouts[0]!.systemVersions[0]!,
            },
            expect: defaultGamepadLayouts[0],
        },
        {
            it: 'finds a layout from a string gamepad name',
            input: {
                gamepad: 'Pro Controller Extended Gamepad',
                systemVersions: defaultGamepadLayouts[0]!.systemVersions[0]!,
            },
            expect: defaultGamepadLayouts[0],
        },
        {
            it: 'finds the only layout for a model',
            input: {
                gamepad: 'Pro Controller Extended Gamepad',
                layouts: [
                    mockLayouts[0]!,
                ],
            },
            expect: mockLayouts[0],
        },
        {
            it: 'finds layout with more specific version number',
            input: {
                gamepad: {
                    deviceName: 'Wireless Controller Extended Gamepad',
                },
                layouts: mockLayouts,
                systemVersions: {
                    browserVersion: '17.3.1',
                    browserName: 'Safari',
                    osName: 'macOS',
                    osVersion: '10.15.7',
                },
            },
            expect: mockLayouts[8],
        },
        {
            it: 'finds the Steam Deck Firefox layout for Linux',
            input: {
                gamepad: '28de-11ff-Microsoft X-Box 360 pad 0',
                systemVersions: {
                    browserVersion: '154.0',
                    browserName: 'Firefox',
                    osName: 'Linux',
                    osVersion: '',
                },
            },
            expect: findDefaultLayout({
                gamepadModel: PredefinedGamepadModel.SteamDeck,
                browserName: 'Firefox',
            }),
        },
        {
            it: 'finds the Xbox 360 Firefox layout for Linux',
            input: {
                gamepad: '045e-02a1-Xbox 360 Wireless Receiver',
                systemVersions: {
                    browserVersion: '154.0',
                    browserName: 'Firefox',
                    osName: 'Linux',
                    osVersion: '',
                },
            },
            expect: findDefaultLayout({
                gamepadModel: PredefinedGamepadModel.Xbox360,
                browserName: 'Firefox',
            }),
        },
    ]);
});

describe(GamepadMatcher.prototype.findModel.name, () => {
    itCases(findModel, [
        {
            it: 'matches a gamepad object',
            input: {
                gamepad: {
                    deviceName: 'Pro Controller Extended Gamepad',
                },
            },
            expect: {
                gamepadModel: PredefinedGamepadModel.SwitchPro,
                gamepadBrand: PredefinedGamepadBrand.Nintendo,
                gamepadModelDescription:
                    'Nintendo Switch Pro gamepad for the Nintendo Switch console.',
            },
        },
        {
            it: 'matches a gamepad name string',
            input: {
                gamepad: 'Pro Controller Extended Gamepad',
            },
            expect: {
                gamepadModel: PredefinedGamepadModel.SwitchPro,
                gamepadBrand: PredefinedGamepadBrand.Nintendo,
                gamepadModelDescription:
                    'Nintendo Switch Pro gamepad for the Nintendo Switch console.',
            },
        },
        {
            it: 'matches a Steam Deck Firefox device name',
            input: {
                gamepad: '28de-11ff-Microsoft X-Box 360 pad 0',
            },
            expect: {
                gamepadModel: PredefinedGamepadModel.SteamDeck,
                gamepadBrand: PredefinedGamepadBrand.Valve,
                gamepadModelDescription: 'Gamepad for the Valve Steam Deck handheld console.',
            },
        },
        {
            it: 'matches a later Steam Input Chrome device name',
            input: {
                gamepad: 'Microsoft X-Box 360 pad 1 (STANDARD GAMEPAD Vendor: 28de Product: 11ff)',
            },
            expect: {
                gamepadModel: PredefinedGamepadModel.SteamDeck,
                gamepadBrand: PredefinedGamepadBrand.Valve,
                gamepadModelDescription: 'Gamepad for the Valve Steam Deck handheld console.',
            },
        },
        {
            it: 'matches an Xbox 360 Chrome device name',
            input: {
                gamepad: 'Xbox 360 Wireless Receiver (STANDARD GAMEPAD Vendor: 045e Product: 02a1)',
            },
            expect: {
                gamepadModel: PredefinedGamepadModel.Xbox360,
                gamepadBrand: PredefinedGamepadBrand.Microsoft,
                gamepadModelDescription:
                    'Microsoft Xbox 360 gamepad for the Microsoft Xbox 360 console. Can be wired or wireless.',
            },
        },
        {
            it: 'matches an Xbox 360 Firefox device name',
            input: {
                gamepad: '045e-02a1-Xbox 360 Wireless Receiver',
            },
            expect: {
                gamepadModel: PredefinedGamepadModel.Xbox360,
                gamepadBrand: PredefinedGamepadBrand.Microsoft,
                gamepadModelDescription:
                    'Microsoft Xbox 360 gamepad for the Microsoft Xbox 360 console. Can be wired or wireless.',
            },
        },
        {
            it: 'handles an absent gamepad',
            input: {
                gamepad: undefined,
            },
            expect: {
                gamepadModel: undefined,
                gamepadBrand: undefined,
                gamepadModelDescription: undefined,
            },
        },
    ]);

    it('returns the expected result for a custom model map', () => {
        assert.deepEquals(
            findModel({
                gamepad: 'custom gamepad',
                modelMap: [
                    {
                        match: 'Custom Gamepad',
                        gamepadModel: 'custom-model',
                    },
                ],
                brandMap: {
                    'custom-model': 'custom-brand',
                },
            }),
            {
                gamepadModel: 'custom-model',
                gamepadBrand: 'custom-brand',
                gamepadModelDescription: undefined,
            },
        );
    });
    it('uses the first matching entry', () => {
        assert.strictEquals(
            findModel({
                gamepad: 'Microsoft X-Box 360 pad 2 (STANDARD GAMEPAD Vendor: 28de Product: 11ff)',
                modelMap: [
                    {
                        match: /pad 2/,
                        gamepadModel: PredefinedGamepadModel.Xbox360,
                    },
                    ...defaultGamepadModelMap,
                ],
            }).gamepadModel,
            PredefinedGamepadModel.Xbox360,
        );
    });
    it('sees an updated model map', () => {
        const gamepadMatcher = new GamepadMatcher({
            modelMap: [
                {
                    match: 'Some Gamepad',
                    gamepadModel: 'first-model',
                },
            ],
        });
        const firstModel = gamepadMatcher.findModel('Some Gamepad').gamepadModel;
        gamepadMatcher.updateModelMap([
            {
                match: 'Some Gamepad',
                gamepadModel: 'second-model',
            },
        ]);

        assert.deepEquals(
            [
                firstModel,
                gamepadMatcher.findModel('Some Gamepad').gamepadModel,
            ],
            [
                'first-model',
                'second-model',
            ],
        );
    });
    it('reads the updated model map', () => {
        const gamepadMatcher = new GamepadMatcher();
        const modelMap = [
            {
                match: 'Some Gamepad',
                gamepadModel: 'some-model',
            },
        ];
        gamepadMatcher.updateModelMap(modelMap);

        assert.strictEquals(gamepadMatcher.readModelMap(), modelMap);
    });
    it('matches a global pattern on every lookup', () => {
        const gamepadMatcher = new GamepadMatcher({
            modelMap: [
                {
                    match: /gamepad/gi,
                    gamepadModel: 'global-model',
                },
            ],
        });

        assert.deepEquals(
            [
                'Gamepad A',
                'Gamepad B',
                'Gamepad C',
            ].map((gamepad) => {
                return gamepadMatcher.findModel(gamepad).gamepadModel;
            }),
            [
                'global-model',
                'global-model',
                'global-model',
            ],
        );
    });
});
