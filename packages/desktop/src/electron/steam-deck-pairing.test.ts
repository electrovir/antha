// cspell:word joydev
import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {matchSteamDeckPress} from './steam-deck-pairing.js';

const deckPressTime = 10_000;

describe(matchSteamDeckPress.name, () => {
    it('waits for a lagging virtual gamepad press before deciding', () => {
        assert.deepEquals(
            matchSteamDeckPress({
                deckPressTime,
                now: deckPressTime + 20,
                gamepads: [
                    {
                        joydevName: 'js1',
                        lastPressTime: deckPressTime - 30,
                    },
                ],
            }),
            {
                isSettled: false,
                joydevName: undefined,
            },
        );
    });
    it('picks the one gamepad pressed at about the same time', () => {
        assert.deepEquals(
            matchSteamDeckPress({
                deckPressTime,
                now: deckPressTime + 100,
                gamepads: [
                    {
                        joydevName: 'js0',
                        lastPressTime: deckPressTime + 20,
                    },
                    {
                        joydevName: 'js1',
                        lastPressTime: deckPressTime - 500,
                    },
                    {
                        joydevName: 'js2',
                        lastPressTime: undefined,
                    },
                ],
            }),
            {
                isSettled: true,
                joydevName: 'js0',
            },
        );
    });
    it('picks nothing when several gamepads were pressed at about the same time', () => {
        assert.deepEquals(
            matchSteamDeckPress({
                deckPressTime,
                now: deckPressTime + 100,
                gamepads: [
                    {
                        joydevName: 'js0',
                        lastPressTime: deckPressTime + 20,
                    },
                    {
                        joydevName: 'js1',
                        lastPressTime: deckPressTime - 30,
                    },
                ],
            }),
            {
                isSettled: true,
                joydevName: undefined,
            },
        );
    });
});
