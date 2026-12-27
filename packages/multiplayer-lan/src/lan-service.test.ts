import {createMultiplayerId, MessageDelivery} from '@antha/multiplayer-core';
import {assert, assertWrap, waitUntil} from '@augment-vir/assert';
import {randomInteger, randomString, wait} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {createSocket} from 'node:dgram';
import {connect, createServer, Socket} from 'node:net';
import {networkInterfaces} from 'node:os';
import {type LanEvent, LanEventType} from './lan-bridge.js';
import {type LanAdvertisement, lanPacketFormat, LanPacketType} from './lan-protocol.js';
import {LanService, type LanServiceParams} from './lan-service.js';

const nodeApis = {
    createSocket,
    createServer,
    connect,
    networkInterfaces,
};

const advertisement: LanAdvertisement = {
    gameId: 'lan-test-game',
    roomId: createMultiplayerId.room(),
    roomName: 'Service room',
    hasRoomPassword: false,
    clientCount: 1,
    protocolVersion: 1,
    contentVersion: '',
    summary: {},
};

function createService(params: Partial<LanServiceParams> = {}) {
    const errors: Error[] = [];
    const events: LanEvent[] = [];
    const service = new LanService({
        nodeApis,
        heartbeatInterval: {
            milliseconds: 50,
        },
        connectionTimeout: {
            milliseconds: 300,
        },
        onError(error) {
            errors.push(error);
        },
        ...params,
    });
    service.onEvent((event) => {
        events.push(event);
    });
    return {
        service,
        errors,
        events,
        eventsOfType<const Type extends LanEventType>(type: Type) {
            return events.filter(
                (event): event is Extract<LanEvent, {type: Type}> => event.type === type,
            );
        },
    };
}

type TestService = ReturnType<typeof createService>;

async function withServices<const ServiceParams extends ReadonlyArray<Partial<LanServiceParams>>>(
    serviceParams: ServiceParams,
    callback: (services: {[Index in keyof ServiceParams]: TestService}) => Promise<void>,
) {
    const discoveryPort = randomInteger({
        min: 40_000,
        max: 60_000,
    });
    const services = serviceParams.map((params) => {
        return createService({
            discoveryPort,
            ...params,
        });
    });
    try {
        await callback(
            services satisfies TestService[] as {[Index in keyof ServiceParams]: TestService},
        );
    } finally {
        await Promise.all(
            services.map(async ({service}) => {
                await service.destroy();
            }),
        );
    }
}

async function openRawSocket(port: number) {
    const socket = connect(port, '127.0.0.1');
    /** Reads and drops the host's frames, so the socket sees the host closing it. */
    socket.resume();
    socket.on('error', () => {});
    await new Promise((resolve) => socket.once('connect', resolve));
    return socket;
}

async function waitForClose(socket: Readonly<Socket>) {
    await waitUntil.isTrue(() => socket.closed);
}

function sendUdp({port, text}: Readonly<{port: number; text: string}>) {
    const socket = createSocket('udp4');
    return new Promise<void>((resolve) => {
        socket.send(text, port, '127.0.0.1', () => {
            socket.close();
            resolve();
        });
    });
}

describe(LanService.name, () => {
    it('uses default ports and timings', async () => {
        await withServices(
            [
                {
                    discoveryPort: undefined,
                    heartbeatInterval: undefined,
                    connectionTimeout: undefined,
                    onError: undefined,
                },
                {
                    discoveryPort: undefined,
                    heartbeatInterval: undefined,
                    connectionTimeout: undefined,
                },
            ],
            async ([
                host,
                joiner,
            ]) => {
                const {gamePort} = await host.service.host({
                    advertisement,
                });
                await joiner.service.query({
                    queryId: 'default-port',
                    address: '127.0.0.1',
                });
                await waitUntil.isTruthy(() => joiner.eventsOfType(LanEventType.HostFound).length);
                assert.strictEquals(
                    joiner.eventsOfType(LanEventType.HostFound)[0]?.gamePort,
                    gamePort,
                );

                const {connectionId} = await joiner.service.connect({
                    address: '127.0.0.1',
                    port: gamePort,
                });
                await waitUntil.isTruthy(
                    () => host.eventsOfType(LanEventType.ConnectionOpened).length,
                );
                joiner.service.close({
                    connectionId,
                });
                /** Without `onError`, errors are dropped. */
                await host.service.query({
                    queryId: 'unresolvable',
                    address: 'unresolvable.invalid',
                });
                await waitUntil.isTruthy(
                    () => host.eventsOfType(LanEventType.ConnectionClosed).length,
                );
            },
        );
    });

    it('sends reliable and unreliable data both ways', async () => {
        await withServices(
            [
                {},
                {},
            ],
            async ([
                host,
                joiner,
            ]) => {
                const {gamePort} = await host.service.host({
                    advertisement,
                });
                const {connectionId} = await joiner.service.connect({
                    address: '127.0.0.1',
                    port: gamePort,
                });
                await waitUntil.isTruthy(
                    () => host.eventsOfType(LanEventType.ConnectionOpened).length,
                );
                const hostConnectionId = assertWrap.isDefined(
                    host.eventsOfType(LanEventType.ConnectionOpened)[0],
                ).connectionId;

                /** The host learns the member's UDP address from its hello. */
                await wait({
                    milliseconds: 200,
                });
                const largeData = `large ${'x'.repeat(5000)}`;
                joiner.service.send({
                    connectionId,
                    data: 'reliable',
                    delivery: MessageDelivery.Reliable,
                });
                joiner.service.send({
                    connectionId,
                    data: 'unreliable',
                    delivery: MessageDelivery.Unreliable,
                });
                joiner.service.send({
                    connectionId,
                    data: largeData,
                    delivery: MessageDelivery.Unreliable,
                });
                host.service.send({
                    connectionId: hostConnectionId,
                    data: 'to member',
                    delivery: MessageDelivery.Unreliable,
                });
                host.service.send({
                    connectionId: 9999,
                    data: 'nobody',
                    delivery: MessageDelivery.Reliable,
                });

                await waitUntil.isTrue(
                    () => host.eventsOfType(LanEventType.MessageReceived).length === 3,
                );
                assert.deepEquals(
                    host
                        .eventsOfType(LanEventType.MessageReceived)
                        .map((event) => event.data)
                        .toSorted(),
                    [
                        largeData,
                        'reliable',
                        'unreliable',
                    ],
                );
                await waitUntil.isTrue(
                    () => joiner.eventsOfType(LanEventType.MessageReceived).length === 1,
                );

                joiner.service.send({
                    connectionId,
                    data: 'x'.repeat(1_100_000),
                    delivery: MessageDelivery.Reliable,
                });
                assert.isLengthExactly(joiner.errors, 1);
            },
        );
    });

    it('keeps only the newest unreliable message while a connection is backed up', async () => {
        await withServices(
            [
                {},
                {},
            ],
            async ([
                host,
                joiner,
            ]) => {
                const {gamePort} = await host.service.host({
                    advertisement,
                });
                const {connectionId} = await joiner.service.connect({
                    address: '127.0.0.1',
                    port: gamePort,
                });
                await waitUntil.isTruthy(
                    () => host.eventsOfType(LanEventType.ConnectionOpened).length,
                );
                const hostSocket = assertWrap.isDefined(
                    host.service['connections'].get(
                        assertWrap.isDefined(host.eventsOfType(LanEventType.ConnectionOpened)[0])
                            .connectionId,
                    ),
                ).socket;
                const joinerSocket = assertWrap.isDefined(
                    joiner.service['connections'].get(connectionId),
                ).socket;
                /** Each is over the datagram limit, so unreliable ones fall back to TCP. */
                function createData(label: string) {
                    return `${label} ${'x'.repeat(100_000)}`;
                }
                function sendData(data: string) {
                    joiner.service.send({
                        connectionId,
                        data,
                        delivery: data.startsWith('reliable')
                            ? MessageDelivery.Reliable
                            : MessageDelivery.Unreliable,
                    });
                }
                /**
                 * Sends reliable messages until the connection is backed up, then `messages`.
                 * Returns the reliable ones.
                 */
                function sendWhileBackedUp(messages: ReadonlyArray<string>) {
                    hostSocket.pause();
                    const fillerMessages: string[] = [];
                    while (!joinerSocket.writableNeedDrain) {
                        fillerMessages.push(createData(`reliable filler ${fillerMessages.length}`));
                        sendData(assertWrap.isDefined(fillerMessages.at(-1)));
                    }
                    messages.forEach(sendData);
                    assert.isTrue(joinerSocket.writableNeedDrain);
                    hostSocket.resume();
                    return fillerMessages;
                }
                async function assertReceived(expectedMessages: string[]) {
                    await waitUntil.isTrue(() => {
                        return (
                            host.eventsOfType(LanEventType.MessageReceived).length ===
                            expectedMessages.length
                        );
                    });
                    await wait({
                        milliseconds: 100,
                    });
                    assert.deepEquals(
                        host.eventsOfType(LanEventType.MessageReceived).map((event) => event.data),
                        expectedMessages,
                    );
                }

                const firstMessages = [
                    'unreliable 1',
                    'unreliable 2',
                    'reliable after',
                    'unreliable 3',
                ].map(createData);
                const firstExpectedMessages = [
                    ...sendWhileBackedUp([
                        ...firstMessages,
                        `unreliable oversized ${'x'.repeat(1_100_000)}`,
                    ]),
                    assertWrap.isDefined(firstMessages[2]),
                    assertWrap.isDefined(firstMessages[3]),
                ];
                assert.isLengthExactly(joiner.errors, 1);
                await assertReceived(firstExpectedMessages);

                const secondMessage = createData('unreliable 4');
                await assertReceived([
                    ...firstExpectedMessages,
                    ...sendWhileBackedUp([secondMessage]),
                    secondMessage,
                ]);
            },
        );
    });
    it('rejects oversized advertisements and taken discovery ports', async () => {
        await withServices(
            [
                {},
            ],
            async ([host]) => {
                await assert.throws(
                    host.service.host({
                        advertisement: {
                            ...advertisement,
                            summary: {
                                notes: 'x'.repeat(2000),
                            },
                        },
                    }),
                );

                const blocker = createSocket('udp4');
                await new Promise<void>((resolve) => {
                    blocker.bind(host.service['discoveryPort'], resolve);
                });
                try {
                    await assert.throws(
                        host.service.host({
                            advertisement,
                        }),
                    );
                } finally {
                    blocker.close();
                }
                await host.service.host({
                    advertisement,
                });
            },
        );
    });

    it('fails to connect when refused or too slow', async () => {
        await withServices(
            [
                {},
                {
                    nodeApis: {
                        ...nodeApis,
                        connect() {
                            return new Socket();
                        },
                    },
                },
            ],
            async ([
                refused,
                slow,
            ]) => {
                await assert.throws(
                    refused.service.connect({
                        address: '127.0.0.1',
                        port: 1,
                    }),
                );
                await assert.throws(
                    slow.service.connect({
                        address: '127.0.0.1',
                        port: 1,
                    }),
                    {
                        matchMessage: 'Timed out',
                    },
                );
            },
        );
    });

    it('drops a connection that finishes after the service is destroyed', async () => {
        const server = createServer(() => {});
        await new Promise<void>((resolve) => server.listen(0, resolve));
        const {service} = createService();
        try {
            await service['openUdpSocket']();
            const connecting = service.connect({
                address: '127.0.0.1',
                port: assertWrap.isNotString(assertWrap.isDefined(server.address())).port,
            });
            await service.destroy();
            await assert.throws(connecting, {
                matchMessage: 'destroyed while connecting',
            });
        } finally {
            server.close();
        }
    });

    it('rejects hosting when the game port cannot listen', async () => {
        await withServices(
            [
                {
                    nodeApis: {
                        ...nodeApis,
                        createServer() {
                            const server = createServer();
                            server.listen = () => {
                                process.nextTick(() => server.emit('error', new Error('listen')));
                                return server;
                            };
                            return server;
                        },
                    },
                },
            ],
            async ([host]) => {
                await assert.throws(
                    host.service.host({
                        advertisement,
                    }),
                    {
                        matchMessage: 'listen',
                    },
                );
            },
        );
    });

    it('reports a datagram that cannot be sent', async () => {
        await withServices(
            [
                {},
            ],
            async ([joiner]) => {
                await joiner.service['openUdpSocket']();
                joiner.service['sendUdp']({
                    target: {
                        address: '127.0.0.1',
                        port: 0,
                    },
                    text: 'never sent',
                });
                assert.isLengthExactly(joiner.errors, 1);
            },
        );
    });

    it('closes a connection whose peer goes silent', async () => {
        const silentServer = createServer(() => {});
        await new Promise<void>((resolve) => silentServer.listen(0, resolve));
        try {
            await withServices(
                [
                    {},
                ],
                async ([joiner]) => {
                    await joiner.service.connect({
                        address: '127.0.0.1',
                        port: assertWrap.isNotString(assertWrap.isDefined(silentServer.address()))
                            .port,
                    });
                    await waitUntil.isTruthy(
                        () => joiner.eventsOfType(LanEventType.ConnectionClosed).length,
                    );
                },
            );
        } finally {
            silentServer.close();
        }
    });

    it('falls back to the global broadcast address without network interfaces', async () => {
        await withServices(
            [
                {
                    nodeApis: {
                        ...nodeApis,
                        networkInterfaces() {
                            return {};
                        },
                    },
                },
            ],
            async ([joiner]) => {
                await joiner.service.query({
                    queryId: 'fallback',
                    address: undefined,
                });
                assert.isEmpty(joiner.errors);
            },
        );
    });

    it('reports socket errors', async () => {
        await withServices(
            [
                {},
            ],
            async ([host]) => {
                await host.service.host({
                    advertisement,
                });
                const hosting = assertWrap.isDefined(await host.service['hosting']);
                host.service['udpSocket'].emit('error', new Error('udp'));
                hosting.discoverySocket.emit('error', new Error('discovery'));
                hosting.server.emit('error', new Error('server'));

                const resetSocket = await openRawSocket(hosting.gamePort);
                await waitUntil.isTruthy(
                    () => host.eventsOfType(LanEventType.ConnectionOpened).length,
                );
                resetSocket.resetAndDestroy();

                await waitUntil.isTrue(() => host.errors.length === 4);
                assert.deepEquals(
                    host.errors.slice(0, 3).map((error) => error.message),
                    [
                        'udp',
                        'discovery',
                        'server',
                    ],
                );
            },
        );
    });

    it('ignores malformed packets and cuts off malformed frames', async () => {
        await withServices(
            [
                {},
                {},
            ],
            async ([
                host,
                joiner,
            ]) => {
                const {gamePort} = await host.service.host({
                    advertisement,
                });
                const discoveryPort = host.service['discoveryPort'];
                const joinerUdpPort = await joiner.service['openUdpSocket']();

                await sendUdp({
                    port: discoveryPort,
                    text: 'not json',
                });
                await sendUdp({
                    port: discoveryPort,
                    text: JSON.stringify({
                        format: lanPacketFormat,
                        type: LanPacketType.Query,
                        queryId: 'x'.repeat(65),
                    }),
                });
                await sendUdp({
                    port: joinerUdpPort,
                    text: 'x'.repeat(1300),
                });
                await sendUdp({
                    port: joinerUdpPort,
                    text: JSON.stringify({
                        format: lanPacketFormat,
                        type: LanPacketType.Datagram,
                        token: 'unknown',
                        data: 'ignored',
                    }),
                });
                await sendUdp({
                    port: joinerUdpPort,
                    text: JSON.stringify({
                        format: lanPacketFormat,
                        type: LanPacketType.Hello,
                        token: 'unknown',
                    }),
                });
                await joiner.service.query({
                    queryId: 'valid',
                    address: '127.0.0.1',
                });
                await waitUntil.isTruthy(() => joiner.eventsOfType(LanEventType.HostFound).length);
                assert.isEmpty(joiner.eventsOfType(LanEventType.MessageReceived));

                const sockets = await Promise.all(
                    [
                        `${JSON.stringify({
                            type: 'key',
                            token: randomString(),
                            udpPort: 1,
                        })}\n`,
                        'not json\n',
                        'x'.repeat(1_100_000),
                    ].map(async (text) => {
                        const socket = await openRawSocket(gamePort);
                        socket.write(text);
                        return socket;
                    }),
                );
                await Promise.all(sockets.map(waitForClose));
            },
        );
    });
});
