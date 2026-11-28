import {applyBrand} from '@augment-vir/common';
import {describe, itCases} from '@augment-vir/test';
import type {ClientId} from './multiplayer-id.js';
import {
    createMultiplayerPlayerId,
    extractMultiplayerPlayerIdParts,
    type MultiplayerPlayerId,
} from './multiplayer-player-id.js';

describe(createMultiplayerPlayerId.name, () => {
    itCases(createMultiplayerPlayerId, [
        {
            it: 'combines a client id and local player slot',
            input: {
                clientId: applyBrand<ClientId>('c_test'),
                playerPosition: 2,
            },
            expect: applyBrand<MultiplayerPlayerId>('c_test:2'),
        },
        {
            it: 'rejects non-positive player slots',
            input: {
                clientId: applyBrand<ClientId>('c_test'),
                playerPosition: 0,
            },
            throws: {
                matchConstructor: Error,
            },
        },
    ]);
});

describe(extractMultiplayerPlayerIdParts.name, () => {
    itCases(extractMultiplayerPlayerIdParts, [
        {
            it: 'extracts the client id and local player slot',
            input: {
                playerId: applyBrand<MultiplayerPlayerId>('c_test:2'),
            },
            expect: {
                clientId: applyBrand<ClientId>('c_test'),
                playerPosition: 2,
            },
        },
        {
            it: 'rejects malformed player ids',
            input: {
                playerId: applyBrand<MultiplayerPlayerId>('c_test:2:extra'),
            },
            throws: {
                matchConstructor: Error,
            },
        },
        {
            it: 'rejects non-numeric player slots in player ids',
            input: {
                playerId: applyBrand<MultiplayerPlayerId>('c_test:five'),
            },
            throws: {
                matchConstructor: Error,
            },
        },
        {
            it: 'rejects zero-padded player slots in player ids',
            input: {
                playerId: applyBrand<MultiplayerPlayerId>('c_test:02'),
            },
            throws: {
                matchConstructor: Error,
            },
        },
        {
            it: 'rejects hex player slots in player ids',
            input: {
                playerId: applyBrand<MultiplayerPlayerId>('c_test:0x2'),
            },
            throws: {
                matchConstructor: Error,
            },
        },
        {
            it: 'rejects fractional player slots in player ids',
            input: {
                playerId: applyBrand<MultiplayerPlayerId>('c_test:2.5'),
            },
            throws: {
                matchConstructor: Error,
            },
        },
        {
            it: 'rejects negative player slots in player ids',
            input: {
                playerId: applyBrand<MultiplayerPlayerId>('c_test:-1'),
            },
            throws: {
                matchConstructor: Error,
            },
        },
    ]);
});
