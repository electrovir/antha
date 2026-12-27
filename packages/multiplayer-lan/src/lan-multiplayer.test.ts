import {
    type ClientId,
    createMultiplayerId,
    createNewRoom,
    MessageDelivery,
    type MultiplayerConnectionUpdate,
    MultiplayerRoomController,
    type RoomInput,
} from '@antha/multiplayer-core';
import {assert, assertWrap, waitUntil} from '@augment-vir/assert';
import {DeferredPromise, type PartialWithUndefined, randomInteger, wait} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {createSocket} from 'node:dgram';
import {connect, createServer} from 'node:net';
import {networkInterfaces} from 'node:os';
import {LanEventType} from './lan-bridge.js';
import {LanHostConnection} from './lan-host-connection.js';
import {LanMultiplayer, type LanMultiplayerParams} from './lan-multiplayer.js';
import {LanIncompatibility} from './lan-protocol.js';
import {LanRoomFrameType} from './lan-room-frames.js';
import {LanRejectionReason, LanRoomRejectionError} from './lan-room-rejection-error.js';
import {LanService} from './lan-service.js';

const gameId = 'lan-test-game';
const nodeApis = {
    createSocket,
    createServer,
    connect,
    networkInterfaces,
};

function createDiscoveryPort() {
    return randomInteger({
        min: 40_000,
        max: 60_000,
    });
}

async function createPeer({
    discoveryPort,
    controllerParams,
    ...lanParams
}: {discoveryPort: number} & PartialWithUndefined<
    Omit<LanMultiplayerParams, 'bridge'> & {
        controllerParams: Omit<
            ConstructorParameters<typeof MultiplayerRoomController>[0],
            'gameId'
        >;
    }
>) {
    const errors: Error[] = [];
    const service = new LanService({
        nodeApis,
        discoveryPort,
        heartbeatInterval: {
            milliseconds: 50,
        },
        connectionTimeout: {
            milliseconds: 500,
        },
        onError(error) {
            errors.push(error);
        },
    });
    const lan = new LanMultiplayer({
        replyWindow: {
            milliseconds: 200,
        },
        ...lanParams,
        bridge: service,
        gameId: lanParams.gameId || gameId,
        protocolVersion: lanParams.protocolVersion ?? 1,
    });
    const controller = new MultiplayerRoomController({
        gameId: lanParams.gameId || gameId,
        ...controllerParams,
    });
    await controller.initMultiplayer(lan.providers);

    const updates: MultiplayerConnectionUpdate[] = [];
    controller.listen(
        MultiplayerRoomController.events.MultiplayerControllerClientStatusEvent,
        (event) => {
            updates.push(event.detail);
        },
    );
    const messages: unknown[] = [];
    controller.listen(
        MultiplayerRoomController.events.MultiplayerControllerMessageEvent,
        (event) => {
            messages.push(event.detail);
        },
    );

    return {
        service,
        lan,
        controller,
        updates,
        messages,
        errors,
        async listRooms() {
            return Object.keys(assertWrap.isDefined(await lan.providers.listRooms(gameId)));
        },
        async destroy() {
            controller.destroy();
            await service.destroy();
        },
    };
}

type Peer = Awaited<ReturnType<typeof createPeer>>;

async function withPeers<
    const PeerParams extends ReadonlyArray<Omit<Parameters<typeof createPeer>[0], 'discoveryPort'>>,
>(
    peerParams: PeerParams,
    callback: (peers: {[Index in keyof PeerParams]: Peer}, discoveryPort: number) => Promise<void>,
) {
    const discoveryPort = createDiscoveryPort();
    const peers = await Promise.all(
        peerParams.map(async (params) => {
            return await createPeer({
                discoveryPort,
                ...params,
            });
        }),
    );
    try {
        await callback(
            peers satisfies Peer[] as {[Index in keyof PeerParams]: Peer},
            discoveryPort,
        );
    } finally {
        await Promise.all(
            peers.map(async (peer) => {
                await peer.destroy();
            }),
        );
    }
}

async function hostRoom(peer: Peer, room: Partial<RoomInput> = {}) {
    const newRoom = createNewRoom(room);
    await peer.controller.joinOrCreateRoom(newRoom);
    return newRoom;
}

async function joinRoom(peer: Peer, room: Readonly<RoomInput>) {
    await peer.controller.joinOrCreateRoom(room);
    assert.isFalse(peer.controller.isHost());
}

async function catchError(callback: () => Promise<unknown>) {
    try {
        await callback();
    } catch (error) {
        return error;
    }
    throw new Error('Expected an error.');
}

const refusedClientId = createMultiplayerId.client();

describe(LanMultiplayer.name, () => {
    it('discovers two hosts by broadcast and joins one', async () => {
        await withPeers(
            [
                {},
                {
                    summary: {
                        map: 'desert',
                    },
                },
                {},
            ],
            async (
                [
                    hostA,
                    hostB,
                    joiner,
                ],
                discoveryPort,
            ) => {
                const roomA = await hostRoom(hostA, {
                    roomName: 'A',
                });
                const roomB = await hostRoom(assertWrap.isDefined(hostB), {
                    roomName: 'B',
                });
                assert.isTrue(hostA.controller.isHost());
                /** Hosts have no host to drop. */
                hostA.controller.currentConnection?.dropHost();
                assert.isTrue(hostA.controller.isConnected());

                assert.deepEquals(
                    (await joiner.listRooms()).toSorted(),
                    [
                        roomA.roomId,
                        roomB.roomId,
                    ].toSorted(),
                );
                assert.deepEquals(
                    joiner.lan.getHosts().find((host) => host.roomId === roomB.roomId)?.summary,
                    {
                        map: 'desert',
                    },
                );

                await joinRoom(joiner, roomA);
                await waitUntil.isTrue(() => hostA.controller.getConnectedClientIds().length === 1);
                assert.deepEquals(
                    assertWrap.isDefined(joiner.controller.currentConnection).getAllClientIds(),
                    [
                        assertWrap.isDefined(joiner.controller.currentConnection).clientId,
                        assertWrap.isDefined(hostA.controller.currentConnection).clientId,
                    ],
                );
                assert.deepEquals(
                    assertWrap
                        .isDefined(joiner.controller.currentConnection)
                        .getConnectedClientIds(),
                    [
                        assertWrap.isDefined(joiner.controller.currentConnection).clientId,
                    ],
                );

                hostA.controller.sendMessage({
                    hello: 'member',
                });
                joiner.controller.sendMessage({
                    hello: 'host',
                });
                joiner.controller.currentConnection?.sendMessage(
                    {
                        position: 1,
                    },
                    MessageDelivery.Unreliable,
                );
                hostA.controller.currentConnection?.sendToOnlyOneClient(
                    assertWrap.isDefined(joiner.controller.currentConnection).clientId,
                    {
                        position: 2,
                    },
                    MessageDelivery.Unreliable,
                );
                await waitUntil.isTrue(() => hostA.messages.length === 2);
                await waitUntil.isTrue(() => joiner.messages.length === 2);
                assert.deepEquals(hostA.messages, [
                    {
                        hello: 'host',
                    },
                    {
                        position: 1,
                    },
                ]);
                assert.deepEquals(joiner.messages, [
                    {
                        hello: 'member',
                    },
                    {
                        position: 2,
                    },
                ]);

                await hostA.lan.setSummary({
                    players: 2,
                });
                const third = await createPeer({
                    discoveryPort,
                });
                try {
                    await third.listRooms();
                    assert.deepEquals(selectHost(third, roomA.roomId), {
                        clientCount: 2,
                        summary: {
                            players: 2,
                        },
                    });
                } finally {
                    await third.destroy();
                }
            },
        );
    });

    it('finds and joins a host by address', async () => {
        await withPeers(
            [
                {},
                {},
            ],
            async ([
                host,
                joiner,
            ]) => {
                assert.isUndefined(
                    await joiner.lan.findHost({
                        address: '127.0.0.1',
                    }),
                );
                const room = await hostRoom(host);
                const found = assertWrap.isDefined(
                    await joiner.lan.findHost({
                        address: '127.0.0.1',
                    }),
                );
                assert.deepEquals(
                    {
                        address: found.address,
                        roomId: found.roomId,
                        incompatibility: found.incompatibility,
                    },
                    {
                        address: '127.0.0.1',
                        roomId: room.roomId,
                        incompatibility: undefined,
                    },
                );
                await joinRoom(joiner, room);
                assert.isTrue(joiner.controller.isConnected());
            },
        );
    });

    it('shows incompatible hosts without listing them, and they reject joins', async () => {
        await withPeers(
            [
                {
                    protocolVersion: 2,
                },
                {
                    gameId: 'other-game',
                },
                {
                    contentVersion: 'modded',
                },
                {},
            ],
            async ([
                newerHost,
                otherGameHost,
                moddedHost,
                joiner,
            ]) => {
                const newerRoom = await hostRoom(newerHost);
                const otherGameRoom = await hostRoom(otherGameHost);
                const moddedRoom = await hostRoom(moddedHost);

                assert.deepEquals(await joiner.listRooms(), []);
                assert.deepEquals(
                    joiner.lan
                        .getHosts()
                        .map((host) => {
                            return [
                                host.roomId,
                                host.incompatibility,
                            ];
                        })
                        .toSorted(),
                    [
                        [
                            newerRoom.roomId,
                            LanIncompatibility.DifferentProtocolVersion,
                        ],
                        [
                            otherGameRoom.roomId,
                            LanIncompatibility.DifferentGame,
                        ],
                        [
                            moddedRoom.roomId,
                            LanIncompatibility.DifferentContentVersion,
                        ],
                    ].toSorted(),
                );

                const error = await catchError(() => joinRoom(joiner, newerRoom));
                assert.instanceOf(error, LanRoomRejectionError);
                assert.strictEquals(error.reason, LanRejectionReason.Incompatible);
                assert.isFalse(joiner.controller.isConnected());
            },
        );
    });

    it('expires a host that stops answering', async () => {
        await withPeers(
            [
                {},
                {},
            ],
            async ([
                host,
                joiner,
            ]) => {
                const room = await hostRoom(host);
                assert.deepEquals(await joiner.listRooms(), [
                    room.roomId,
                ]);
                host.controller.leaveRoom();

                assert.deepEquals(await joiner.listRooms(), [
                    room.roomId,
                ]);
                assert.deepEquals(await joiner.listRooms(), [
                    room.roomId,
                ]);
                assert.deepEquals(await joiner.listRooms(), []);
            },
        );
    });

    it('reconnects after the connection drops', async () => {
        await withPeers(
            [
                {},
                {},
            ],
            async ([
                host,
                joiner,
            ]) => {
                const room = await hostRoom(host);
                await joiner.listRooms();
                await joinRoom(joiner, room);
                const joinerId = assertWrap.isDefined(joiner.controller.currentConnection).clientId;
                const hostId = assertWrap.isDefined(host.controller.currentConnection).clientId;

                joiner.controller.currentConnection?.dropHost();
                await waitUntil.isTrue(() => joiner.updates.length === 4);
                assert.deepEquals(joiner.updates, [
                    {
                        newHost: hostId,
                    },
                    {
                        connectedToHost: hostId,
                    },
                    {
                        lostHost: hostId,
                    },
                    {
                        connectedToHost: hostId,
                    },
                ]);
                await waitUntil.isTrue(() => host.updates.length === 4);
                assert.deepEquals(host.updates.slice(2).toSorted(), [
                    {
                        lostMember: joinerId,
                    },
                    {
                        newMember: joinerId,
                    },
                ]);
                assert.deepEquals(host.controller.getConnectedClientIds(), [
                    joinerId,
                ]);

                joiner.controller.sendMessage({
                    after: 'reconnect',
                });
                await waitUntil.isTrue(() => host.messages.length === 1);
            },
        );
    });

    it('stops reconnecting when the host ends the room', async () => {
        await withPeers(
            [
                {},
                {},
            ],
            async ([
                host,
                joiner,
            ]) => {
                const room = await hostRoom(host);
                await joiner.listRooms();
                await joinRoom(joiner, room);
                host.controller.leaveRoom();

                await waitUntil.isTrue(() => joiner.updates.some((update) => update.lostHost));
                await waitUntil.isTrue(() => !joiner.controller.isConnected());
                assert.deepEquals(joiner.controller.getConnectedClientIds(), []);
            },
        );
    });

    it('rejects a wrong password, a refused client, and a duplicate client', async () => {
        await withPeers(
            [
                {
                    controllerParams: {
                        acceptConnection(clientId) {
                            return clientId !== refusedClientId;
                        },
                    },
                },
                {},
            ],
            async (
                [
                    host,
                    joiner,
                ],
                discoveryPort,
            ) => {
                const room = await hostRoom(host, {
                    roomPassword: 'secret',
                });
                await joiner.listRooms();
                assert.isTrue(joiner.lan.getHosts().every((found) => found.hasRoomPassword));
                await joinRoom(joiner, {
                    ...room,
                    roomPassword: 'secret',
                });

                async function findReason(roomPassword: string, clientId?: ClientId | undefined) {
                    const tryJoiner = await createPeer({
                        discoveryPort,
                        controllerParams: {
                            clientId,
                        },
                    });
                    try {
                        await tryJoiner.listRooms();
                        const error = await catchError(() => {
                            return joinRoom(tryJoiner, {
                                ...room,
                                roomPassword,
                            });
                        });
                        return assertWrap.instanceOf(error, LanRoomRejectionError).reason;
                    } finally {
                        await tryJoiner.destroy();
                    }
                }

                assert.deepEquals(
                    [
                        await findReason('wrong'),
                        await findReason('secret', refusedClientId),
                        await findReason(
                            'secret',
                            assertWrap.isDefined(host.controller.currentConnection).clientId,
                        ),
                        await findReason(
                            'secret',
                            assertWrap.isDefined(joiner.controller.currentConnection).clientId,
                        ),
                    ],
                    [
                        LanRejectionReason.WrongPassword,
                        LanRejectionReason.NotAccepted,
                        LanRejectionReason.DuplicateClient,
                        LanRejectionReason.DuplicateClient,
                    ],
                );
            },
        );
    });

    it('ignores its own room, late replies, and connections while not hosting', async () => {
        await withPeers(
            [
                {
                    replyWindow: undefined,
                },
                {},
            ],
            async ([
                host,
                joiner,
            ]) => {
                await assert.throws(async () => await host.lan.providers.listRooms('other-game'));
                const room = await hostRoom(host);
                assert.deepEquals(await host.listRooms(), []);

                await host.service.query({
                    queryId: 'not-from-a-poll',
                    address: '127.0.0.1',
                });
                assert.deepEquals(await joiner.listRooms(), [
                    room.roomId,
                ]);
                assert.isLengthExactly(host.lan.getHosts(), 0);

                const {gamePort} = await joiner.service.host({
                    advertisement: assertWrap.isDefined(joiner.lan.getHosts()[0]),
                });
                const {connectionId} = await host.service.connect({
                    address: '127.0.0.1',
                    port: gamePort,
                });
                const closed = new DeferredPromise();
                host.service.onEvent((event) => {
                    if (
                        event.type === LanEventType.ConnectionClosed &&
                        event.connectionId === connectionId
                    ) {
                        closed.resolve();
                    }
                });
                await closed.promise;
            },
        );
    });

    it('rejects a join for a room the host replaced', async () => {
        await withPeers(
            [
                {},
                {},
            ],
            async ([
                host,
                joiner,
            ]) => {
                const oldRoom = await hostRoom(host);
                await joiner.listRooms();
                await hostRoom(host);

                const error = await catchError(() => joinRoom(joiner, oldRoom));
                assert.strictEquals(
                    assertWrap.instanceOf(error, LanRoomRejectionError).reason,
                    LanRejectionReason.UnknownRoom,
                );
            },
        );
    });

    it('drops joins that close or outlive the room while the host decides', async () => {
        const acceptStarted: DeferredPromise[] = [];
        const acceptResults: DeferredPromise<boolean>[] = [];
        await withPeers(
            [
                {
                    controllerParams: {
                        async acceptConnection() {
                            const result = new DeferredPromise<boolean>();
                            acceptResults.push(result);
                            acceptStarted.at(-1)?.resolve();
                            return await result.promise;
                        },
                    },
                },
                {},
                {},
            ],
            async ([
                host,
                leavingJoiner,
                waitingJoiner,
            ]) => {
                const room = await hostRoom(host);
                await leavingJoiner.listRooms();
                await waitingJoiner.listRooms();

                acceptStarted.push(new DeferredPromise());
                const leavingJoin = catchError(() => joinRoom(leavingJoiner, room));
                await acceptStarted.at(-1)?.promise;
                leavingJoiner.controller.destroy();
                await leavingJoin;
                await wait({
                    milliseconds: 100,
                });
                acceptResults.at(-1)?.resolve(true);

                acceptStarted.push(new DeferredPromise());
                const waitingJoin = catchError(() => joinRoom(waitingJoiner, room));
                await acceptStarted.at(-1)?.promise;
                host.controller.leaveRoom();
                acceptResults.at(-1)?.resolve(true);
                assert.instanceOf(await waitingJoin, Error);
                assert.deepEquals(host.updates, [
                    {
                        newHost: assertWrap.isDefined(host.updates[0]?.newHost),
                    },
                ]);
            },
        );
    });

    it('stops a join destroyed while connecting', async () => {
        await withPeers(
            [
                {},
                {},
            ],
            async ([
                host,
                joiner,
            ]) => {
                const room = await hostRoom(host);
                await joiner.listRooms();
                const transport = joiner.lan.providers.createTransport({
                    gameId,
                    room,
                    clientId: undefined,
                    multiplayerApiClient: undefined,
                    stunServerUrls: [],
                    acceptConnection() {
                        return true;
                    },
                    onMessage() {},
                    onConnectionUpdate() {},
                });
                const opening = catchError(() => transport.open(undefined));
                transport.connection.destroy();
                assert.deepEquals(transport.connection.getAllClientIds(), [
                    transport.connection.clientId,
                ]);
                assert.instanceOf(await opening, Error);
            },
        );
    });

    it('replaces a member connection that reconnects before the old one closes', async () => {
        await withPeers(
            [
                {},
                {},
            ],
            async ([
                host,
                joiner,
            ]) => {
                const room = await hostRoom(host);
                await joiner.listRooms();
                const found = assertWrap.isDefined(joiner.lan.getHosts()[0]);
                const join = {
                    type: LanRoomFrameType.Join,
                    clientId: createMultiplayerId.client(),
                    clientSecret: 'same secret',
                    roomId: room.roomId,
                    roomPassword: '',
                    gameId,
                    protocolVersion: 1,
                    contentVersion: '',
                };
                const connectionIds = await Promise.all(
                    [
                        0,
                        1,
                    ].map(async () => {
                        return (
                            await joiner.service.connect({
                                address: '127.0.0.1',
                                port: found.gamePort,
                            })
                        ).connectionId;
                    }),
                );
                connectionIds.forEach((connectionId) => {
                    joiner.service.send({
                        connectionId,
                        data: join,
                        delivery: MessageDelivery.Reliable,
                    });
                });

                await waitUntil.isTrue(() => host.updates.length === 4);
                assert.deepEquals(host.updates.slice(1), [
                    {
                        newMember: join.clientId,
                    },
                    {
                        lostMember: join.clientId,
                    },
                    {
                        newMember: join.clientId,
                    },
                ]);
                assert.deepEquals(host.controller.getAllClientIds(), [
                    join.clientId,
                    assertWrap.isDefined(host.controller.currentConnection).clientId,
                ]);
            },
        );
    });

    it('fails a join when the host ends the room or sends nonsense', async () => {
        await withPeers(
            [
                {},
            ],
            async ([joiner], discoveryPort) => {
                /** A bare service, with no `LanMultiplayer` to answer the join properly. */
                const fakeHost = {
                    service: new LanService({
                        nodeApis,
                        discoveryPort,
                    }),
                };
                try {
                    const room = createNewRoom();
                    await fakeHost.service.host({
                        advertisement: {
                            gameId,
                            roomId: room.roomId,
                            roomName: '',
                            hasRoomPassword: false,
                            clientCount: 1,
                            protocolVersion: 1,
                            contentVersion: '',
                            summary: {},
                        },
                    });
                    fakeHost.service.onEvent((event) => {
                        if (event.type === LanEventType.MessageReceived) {
                            [
                                {
                                    type: 'nonsense',
                                },
                                {
                                    type: LanRoomFrameType.Ended,
                                },
                            ].forEach((data) => {
                                fakeHost.service.send({
                                    connectionId: event.connectionId,
                                    data,
                                    delivery: MessageDelivery.Reliable,
                                });
                            });
                        }
                    });
                    await joiner.lan.findHost({
                        address: '127.0.0.1',
                    });

                    const error = await catchError(() => joinRoom(joiner, room));
                    assert.instanceOf(error, Error);
                    assert.strictEquals(error.message, 'The LAN host ended the room.');
                } finally {
                    await fakeHost.service.destroy();
                }
            },
        );
    });

    it('keeps retrying while the host is unreachable', async () => {
        await withPeers(
            [
                {},
                {},
            ],
            async ([
                host,
                joiner,
            ]) => {
                const room = await hostRoom(host);
                await joiner.listRooms();
                await joinRoom(joiner, room);
                const member = assertWrap.isDefined(joiner.controller.currentConnection);
                const hostId = assertWrap.isDefined(host.controller.currentConnection).clientId;

                await host.service.stopHosting();
                await waitUntil.isTrue(() => {
                    return joiner.updates.some((update) => update.lostHost === hostId);
                });
                /** Long enough for the first reconnect attempt to fail. */
                await wait({
                    milliseconds: 500,
                });
                assert.isFalse(member.isConnected());
                member.sendMessage('dropped');
                member.sendToOnlyOneClient(hostId, 'dropped');
                member.sendToOnlyOneClient(createMultiplayerId.client(), 'dropped');
                assert.isEmpty(host.messages);
            },
        );
    });
});

it('lets a rejected joiner try another password', async () => {
    await withPeers(
        [
            {},
            {},
        ],
        async ([
            host,
            joiner,
        ]) => {
            const room = await hostRoom(host, {
                roomPassword: 'secret',
            });
            await joiner.listRooms();
            assert.instanceOf(
                await catchError(() => {
                    return joinRoom(joiner, {
                        ...room,
                        roomPassword: 'wrong',
                    });
                }),
                LanRoomRejectionError,
            );
            await joinRoom(joiner, room);
        },
    );
});

it('advertises the previous room again when a new room fails to open', async () => {
    await withPeers(
        [
            {},
            {},
        ],
        async ([
            host,
            joiner,
        ]) => {
            const room = await hostRoom(host);
            await assert.throws(
                hostRoom(host, {
                    roomName: 'x'.repeat(2000),
                }),
                {
                    matchMessage: 'Shorten its room name',
                },
            );
            await joiner.listRooms();
            await joinRoom(joiner, room);
        },
    );
});

it('closes connections that never send a join', async () => {
    await withPeers(
        [
            {},
        ],
        async ([host]) => {
            await hostRoom(host);
            const {gamePort} = assertWrap.isDefined(await host.service['hosting']);
            const socket = connect(gamePort, '127.0.0.1');
            socket.resume();
            socket.on('error', () => {});
            /** Keeps the connection itself alive, so only the join timeout closes it. */
            const heartbeatId = setInterval(() => {
                socket.write(
                    `${JSON.stringify({
                        type: 'heartbeat',
                    })}\n`,
                );
            }, 50);
            try {
                await waitUntil.isTrue(() => socket.closed, {
                    timeout: {
                        seconds: 10,
                    },
                });
            } finally {
                clearInterval(heartbeatId);
            }

            const hostConnection = assertWrap.instanceOf(
                host.controller.currentConnection,
                LanHostConnection,
            );
            hostConnection.addJoiningConnection(-1);
            host.controller.leaveRoom();
            assert.strictEquals(hostConnection['joinTimeoutIds'].size, 0);
        },
    );
});

it('closes a join whose acceptance check throws', async () => {
    await withPeers(
        [
            {
                controllerParams: {
                    acceptConnection() {
                        throw new Error('accept failed');
                    },
                },
            },
        ],
        async ([host]) => {
            const room = await hostRoom(host);
            const hostConnection = assertWrap.instanceOf(
                host.controller.currentConnection,
                LanHostConnection,
            );
            hostConnection.addJoiningConnection(-1);
            await assert.throws(
                hostConnection['receive']({
                    connectionId: -1,
                    data: {
                        type: LanRoomFrameType.Join,
                        clientId: createMultiplayerId.client(),
                        clientSecret: '',
                        roomId: room.roomId,
                        roomPassword: '',
                        gameId,
                        protocolVersion: 1,
                        contentVersion: '',
                    },
                }),
                {
                    matchMessage: 'accept failed',
                },
            );
        },
    );
});

it('stops advertising a destroyed room', async () => {
    await withPeers(
        [
            {},
        ],
        async ([host]) => {
            await hostRoom(host);
            const hostConnection = assertWrap.isDefined(host.controller.currentConnection);
            host.controller.leaveRoom();
            await waitUntil.isTrue(() => !host.service['hosting']);
            await assertWrap.instanceOf(hostConnection, LanHostConnection).advertise();
            assert.isUndefined(host.service['hosting']);
        },
    );
});

function selectHost(peer: Peer, roomId: string) {
    const host = peer.lan.getHosts().find((found) => found.roomId === roomId);
    return {
        clientCount: host?.clientCount,
        summary: host?.summary,
    };
}
