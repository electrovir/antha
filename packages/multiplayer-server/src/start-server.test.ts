import {MultiplayerRoomController} from '@antha/multiplayer-core';
import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {AnyOrigin} from '@rest-vir/api';
import {parseUrl} from 'url-vir';
import {startMultiplayerServer} from './start-server.js';

describe(startMultiplayerServer.name, () => {
    it('skips another game on the requested port and finds a supported game', async () => {
        const other = await startMultiplayerServer({
            games: {
                byId: {
                    other: AnyOrigin,
                },
            },
            host: '127.0.0.1',
            lockPort: true,
            port: 0,
        });
        try {
            const gameId = 'mine & stars';
            const mine = await startMultiplayerServer({
                games: {
                    byId: {
                        second: AnyOrigin,
                        [gameId]: AnyOrigin,
                    },
                },
                host: other.host,
                port: Number(parseUrl(other.server.listeningOrigin).port),
            });
            const controller = new MultiplayerRoomController({
                gameId,
            });
            try {
                await controller.initMultiplayer({
                    backendOrigin: other.server.listeningOrigin,
                    portScanOptions: true,
                });
                assert.strictEquals(
                    controller.multiplayerApiClient?.baseUrl,
                    mine.server.listeningOrigin,
                );
            } finally {
                controller.destroy();
                await mine.kill();
            }
        } finally {
            await other.kill();
        }
    });

    it('starts and returns server state', async () => {
        const server = await startMultiplayerServer({
            games: {
                default: AnyOrigin,
            },
            host: 'localhost',
            lockPort: true,
            port: 0,
        });

        try {
            assert.isDefined(server.serverState.roomHandler);
            assert.isDefined(server.serverState.logger);
            assert.isDefined(server.server);
        } finally {
            await server.kill();
        }
    });

    it('starts with a custom backend origin', async () => {
        const server = await startMultiplayerServer({
            backendOrigin: 'http://localhost:4567',
            games: {
                default: AnyOrigin,
            },
            host: 'localhost',
            lockPort: true,
            port: 0,
        });

        try {
            assert.isDefined(server.serverState.roomHandler);
        } finally {
            await server.kill();
        }
    });
});
