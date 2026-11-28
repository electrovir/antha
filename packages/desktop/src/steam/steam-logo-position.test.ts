import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {assertValidSteamLogoPosition, SteamLogoPin} from './steam-logo-position.js';

describe(assertValidSteamLogoPosition.name, () => {
    it('accepts percentages Steam uses', () => {
        assert.doesNotThrow(() => {
            assertValidSteamLogoPosition({
                pin: SteamLogoPin.CenterCenter,
                widthPercent: 100,
                heightPercent: 1,
            });
        });
    });
    it('rejects percentages Steam ignores', () => {
        assert.throws(
            () => {
                assertValidSteamLogoPosition({
                    pin: SteamLogoPin.CenterCenter,
                    widthPercent: 50,
                    heightPercent: 0,
                });
            },
            {
                matchMessage: 'got 0',
            },
        );
    });
    it('rejects percentages above 100', () => {
        assert.throws(
            () => {
                assertValidSteamLogoPosition({
                    pin: SteamLogoPin.CenterCenter,
                    widthPercent: 101,
                    heightPercent: 50,
                });
            },
            {
                matchMessage: 'got 101',
            },
        );
    });
});
