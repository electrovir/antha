import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {GamepadMatcher, PredefinedGamepadModel} from '../../index.js';
import {toGamepadModelMap} from './local-save-data.js';

describe(toGamepadModelMap.name, () => {
    it('lets a saved pick win over the default match', () => {
        const gamepadMatcher = new GamepadMatcher({
            modelMap: toGamepadModelMap({
                'pro controller extended gamepad': PredefinedGamepadModel.Xbox360,
            }),
        });

        assert.strictEquals(
            gamepadMatcher.findModel('Pro Controller Extended Gamepad').gamepadModel,
            PredefinedGamepadModel.Xbox360,
        );
    });
    it('skips saved names without a model', () => {
        const gamepadMatcher = new GamepadMatcher({
            modelMap: toGamepadModelMap({
                'pro controller extended gamepad': '',
            }),
        });

        assert.strictEquals(
            gamepadMatcher.findModel('Pro Controller Extended Gamepad').gamepadModel,
            PredefinedGamepadModel.SwitchPro,
        );
    });
});
