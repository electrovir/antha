import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {GamepadMatcher, PredefinedGamepadModel} from '../../index.js';
import {extractNewChanges} from './check-changes.js';

const gamepadName = 'pro controller extended gamepad';
const gamepadMatcher = new GamepadMatcher();

describe(extractNewChanges.name, () => {
    it('ignores a saved model that equals the default match', () => {
        assert.deepEquals(
            extractNewChanges(
                {
                    layouts: [],
                    models: {
                        [gamepadName]: PredefinedGamepadModel.SwitchPro,
                    },
                },
                undefined,
                gamepadMatcher,
            ),
            {
                layouts: [],
                models: {},
            },
        );
    });
    it('keeps a saved model that differs from the default and was not submitted', () => {
        assert.deepEquals(
            extractNewChanges(
                {
                    layouts: [],
                    models: {
                        [gamepadName]: PredefinedGamepadModel.Xbox360,
                    },
                },
                {
                    layouts: [],
                    models: {
                        [gamepadName]: PredefinedGamepadModel.PlaystationDualSense,
                    },
                },
                gamepadMatcher,
            ),
            {
                layouts: [],
                models: {
                    [gamepadName]: PredefinedGamepadModel.Xbox360,
                },
            },
        );
    });
    it('ignores a saved model that was already submitted', () => {
        assert.deepEquals(
            extractNewChanges(
                {
                    layouts: [],
                    models: {
                        [gamepadName]: PredefinedGamepadModel.Xbox360,
                    },
                },
                {
                    layouts: [],
                    models: {
                        [gamepadName]: PredefinedGamepadModel.Xbox360,
                    },
                },
                gamepadMatcher,
            ),
            {
                layouts: [],
                models: {},
            },
        );
    });
});
