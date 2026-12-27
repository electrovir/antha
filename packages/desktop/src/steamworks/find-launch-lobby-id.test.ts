import {type SteamLobbyId} from '@antha/steam';
import {describe, itCases} from '@augment-vir/test';
import {findLaunchLobbyId} from './find-launch-lobby-id.js';

describe(findLaunchLobbyId.name, () => {
    itCases(findLaunchLobbyId, [
        {
            it: 'finds the lobby',
            input: [
                '--windowed',
                '+connect_lobby',
                '109775240000000001',
            ],
            expect: '109775240000000001' as SteamLobbyId,
        },
        {
            it: 'ignores a normal launch',
            input: [
                '109775240000000001',
            ],
            expect: undefined,
        },
        {
            it: 'ignores a missing id',
            input: [
                '+connect_lobby',
            ],
            expect: undefined,
        },
        {
            it: 'ignores an invalid id',
            input: [
                '+connect_lobby',
                '--windowed',
            ],
            expect: undefined,
        },
    ]);
});
