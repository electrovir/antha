import {assert} from '@augment-vir/assert';
import {wait} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {type AnyDuration} from 'date-vir';
import {createMultiplayerId, type ClientId} from '../multiplayer-id.js';
import {createMockRoomHandlerServerApiClient} from '../room-handler-server/mock-room-handler-server-api-client.js';
import {type MultiplayerConnectionUpdate} from '../webrtc/webrtc-multiplayer-controller.js';
import {
    emptyApiAndRoomConnectionState,
    MultiplayerConnectionState,
    MultiplayerControllerClientStatusEvent,
    MultiplayerControllerConnectionEvent,
    MultiplayerControllerMessageEvent,
    MultiplayerControllerRoomListEvent,
    type MultiplayerRoomConnection,
} from './multiplayer-controller.js';
import {
    P2pMessageReceiver,
    P2pMultiplayerController,
    type P2pMessageHandlers,
} from './p2p-multiplayer-controller.js';

enum TestMessageType {
    Anyone = 'anyone',
    Host = 'host',
    Member = 'member',
}

type TestMessage = {
    type: TestMessageType;
    value: string;
};

class MinimalP2pController extends P2pMultiplayerController<TestMessage> {
    public readonly receivedMessages: {
        sourceClientId: ClientId;
        message: Readonly<TestMessage>;
    }[] = [];

    public setRoomConnectionForTest(
        roomConnection: MultiplayerRoomConnection<TestMessage> | undefined,
    ) {
        this.roomConnection = roomConnection;
    }

    public setSingleplayerForTest(singleplayer: boolean) {
        this.singleplayer = singleplayer;
    }

    public watchHostForTest(hostTimeout: Readonly<AnyDuration>) {
        this.hostTimeout = hostTimeout;
        this.watchHost();
    }

    public get localClientIdForTest() {
        return this.localClientId;
    }

    protected readonly messageHandlers: P2pMessageHandlers<TestMessage> = {
        [TestMessageType.Anyone]: {
            receiver: P2pMessageReceiver.Anyone,
            handle: ({message, sourceClientId}) => {
                this.receivedMessages.push({
                    sourceClientId,
                    message,
                });
            },
        },
        [TestMessageType.Host]: {
            receiver: P2pMessageReceiver.Host,
            handle: ({message, sourceClientId}) => {
                this.receivedMessages.push({
                    sourceClientId,
                    message,
                });
            },
        },
        [TestMessageType.Member]: {
            receiver: P2pMessageReceiver.Member,
            handle: ({message, sourceClientId}) => {
                this.receivedMessages.push({
                    sourceClientId,
                    message,
                });
            },
        },
    };
    public readonly activityCalls: string[] = [];

    protected stopRoomActivity() {
        this.activityCalls.push('stop');
    }

    protected forgetRoom() {
        this.activityCalls.push('forget');
    }

    protected override prepareSingleplayer() {
        this.activityCalls.push('singleplayer');
    }

    protected prepareForNewRoom() {
        this.activityCalls.push('prepare');
    }

    protected startRoomActivity() {
        this.activityCalls.push('start');
    }
}

class FilteringP2pController extends MinimalP2pController {
    protected override acceptReceivedMessage({
        message,
    }: Readonly<{message: Readonly<TestMessage>}>) {
        return message.value !== 'drop';
    }
}

class HookedP2pController extends MinimalP2pController {
    public readonly preparedConnections: Readonly<MultiplayerRoomConnection<TestMessage>>[] = [];
    public readonly clientStatuses: Readonly<MultiplayerConnectionUpdate>[] = [];

    protected override prepareRoomConnection(
        roomConnection: Readonly<MultiplayerRoomConnection<TestMessage>>,
    ) {
        this.preparedConnections.push(roomConnection);
    }

    protected override handleClientStatus(status: Readonly<MultiplayerConnectionUpdate>) {
        this.clientStatuses.push(status);
    }
}

function createFakeConnection({
    connected,
    host,
}: Readonly<{
    connected: boolean;
    host: boolean;
}>): MultiplayerRoomConnection<TestMessage> & {
    destroyed: boolean;
    dropHostCount: number;
} {
    return {
        clientId: createMultiplayerId.client(),
        destroyed: false,
        destroy() {
            this.destroyed = true;
        },
        dropHostCount: 0,
        dropHost() {
            this.dropHostCount++;
        },
        getAllClientIds() {
            return [
                this.clientId,
            ];
        },
        getConnectedClientIds() {
            return [
                this.clientId,
            ];
        },
        isConnected() {
            return connected;
        },
        isHost() {
            return host;
        },
        sendMessage() {},
        sendToOnlyOneClient() {},
    };
}

function readConnectionInfo(controller: Readonly<MinimalP2pController>) {
    return {
        allClientIds: controller.getAllClientIds(),
        clientId: controller.clientId,
        connectedClientIds: controller.getConnectedClientIds(),
        currentConnection: controller.currentConnection,
        getClientId: controller.getClientId(),
        isConnected: controller.isConnected(),
        isHost: controller.isHost(),
    };
}

describe(P2pMultiplayerController.name, () => {
    it('reports connection info when disconnected, singleplayer, and in a room', () => {
        const controller = new MinimalP2pController({
            gameId: 'test-game',
        });
        const localClientId = controller.localClientIdForTest;

        assert.deepEquals(
            {
                ...readConnectionInfo(controller),
                apiConnectionState: controller.apiConnectionState,
                debugMultiplayer: controller.debugMultiplayer,
                multiplayerApiClient: controller.multiplayerApiClient,
                roomConnectionState: controller.roomConnectionState,
                roomId: controller.roomId,
            },
            {
                allClientIds: [],
                clientId: localClientId,
                connectedClientIds: [],
                currentConnection: undefined,
                getClientId: undefined,
                isConnected: false,
                isHost: false,
                apiConnectionState: MultiplayerConnectionState.Disconnected,
                debugMultiplayer: false,
                multiplayerApiClient: undefined,
                roomConnectionState: MultiplayerConnectionState.Disconnected,
                roomId: undefined,
            },
        );

        controller.setSingleplayerForTest(true);
        assert.deepEquals(readConnectionInfo(controller), {
            allClientIds: [
                localClientId,
            ],
            clientId: localClientId,
            connectedClientIds: [],
            currentConnection: controller,
            getClientId: localClientId,
            isConnected: true,
            isHost: true,
        });

        controller.leaveRoom();
        assert.isFalse(controller.isConnected());

        const memberConnection = createFakeConnection({
            connected: true,
            host: false,
        });
        controller.setRoomConnectionForTest(memberConnection);
        assert.deepEquals(readConnectionInfo(controller), {
            allClientIds: [
                memberConnection.clientId,
            ],
            clientId: memberConnection.clientId,
            connectedClientIds: [
                memberConnection.clientId,
            ],
            currentConnection: controller,
            getClientId: memberConnection.clientId,
            isConnected: true,
            isHost: false,
        });

        controller.setRoomConnectionForTest(
            createFakeConnection({
                connected: false,
                host: false,
            }),
        );
        assert.isFalse(controller.isConnected());
        controller.leaveRoom();

        controller.destroy();
        assert.isUndefined(controller.getClientId());
    });

    it('wires room controller callbacks and forwards room controller events', async () => {
        const clientId = createMultiplayerId.client();
        const rejectedClientId = createMultiplayerId.client();
        const controller = new HookedP2pController({
            gameId: 'test-game',
            debugMultiplayer: true,
            acceptConnection(connectingClientId) {
                return connectingClientId === clientId;
            },
        });
        const minimalController = new MinimalP2pController({
            gameId: 'test-game',
        });
        const forwardedEvents: string[] = [];
        const connection = createFakeConnection({
            connected: true,
            host: true,
        });

        controller.listen(MultiplayerControllerRoomListEvent, (event) => {
            forwardedEvents.push(event.type);
        });
        controller.listen(MultiplayerControllerConnectionEvent, (event) => {
            forwardedEvents.push(event.type);
        });
        controller.listen(MultiplayerControllerClientStatusEvent, (event) => {
            forwardedEvents.push(event.type);
        });

        await controller.roomController['params'].prepareConnection?.(connection);
        await minimalController.roomController['params'].prepareConnection?.(connection);

        controller.roomController.dispatch(
            new MultiplayerControllerRoomListEvent({
                detail: {},
            }),
        );
        controller.roomController.dispatch(
            new MultiplayerControllerConnectionEvent({
                detail: {
                    api: MultiplayerConnectionState.Connected,
                    room: MultiplayerConnectionState.Disconnected,
                },
            }),
        );
        controller.roomController.dispatch(
            new MultiplayerControllerClientStatusEvent({
                detail: {
                    newMember: clientId,
                },
            }),
        );
        minimalController.roomController.dispatch(
            new MultiplayerControllerClientStatusEvent({
                detail: {
                    lostMember: clientId,
                },
            }),
        );
        controller.roomController.dispatch(
            new MultiplayerControllerMessageEvent<TestMessage>(clientId, {
                type: TestMessageType.Anyone,
                value: 'hello',
            }),
        );

        assert.deepEquals(
            {
                accepted: [
                    await controller.roomController['params'].acceptConnection?.(
                        clientId,
                        controller.roomController,
                    ),
                    await controller.roomController['params'].acceptConnection?.(
                        rejectedClientId,
                        controller.roomController,
                    ),
                    await minimalController.roomController['params'].acceptConnection?.(
                        rejectedClientId,
                        minimalController.roomController,
                    ),
                ],
                clientStatuses: controller.clientStatuses,
                forwardedEvents,
                preparedConnections: controller.preparedConnections,
                receivedMessages: controller.receivedMessages,
            },
            {
                accepted: [
                    true,
                    false,
                    true,
                ],
                clientStatuses: [
                    {
                        newMember: clientId,
                    },
                ],
                forwardedEvents: [
                    MultiplayerControllerRoomListEvent.type,
                    MultiplayerControllerConnectionEvent.type,
                    MultiplayerControllerClientStatusEvent.type,
                ],
                preparedConnections: [
                    connection,
                ],
                receivedMessages: [
                    {
                        sourceClientId: clientId,
                        message: {
                            type: TestMessageType.Anyone,
                            value: 'hello',
                        },
                    },
                ],
            },
        );

        controller.destroy();
        minimalController.destroy();
    });

    it('initializes multiplayer and toggles room updates', async () => {
        const controller = new MinimalP2pController({
            gameId: 'test-game',
        });

        await controller.initMultiplayer({
            backendOrigin: 'http://mock.example',
            multiplayerApiClient: createMockRoomHandlerServerApiClient(),
        });

        assert.isUndefined(controller.startRoomUpdates());
        const removeListener = controller.startRoomUpdates(() => {});
        assert.isFunction(removeListener);
        removeListener();
        controller.stopRoomUpdates();

        assert.strictEquals(controller.apiConnectionState, MultiplayerConnectionState.Connected);
        controller.destroy();
    });

    it('drops a host that sends nothing for too long', async () => {
        const controller = new MinimalP2pController({
            gameId: 'test-game',
            debugMultiplayer: true,
        });
        const hostConnection = createFakeConnection({
            connected: true,
            host: true,
        });
        const memberConnection = createFakeConnection({
            connected: true,
            host: false,
        });

        try {
            controller.setRoomConnectionForTest(hostConnection);
            controller.watchHostForTest({
                milliseconds: 1,
            });
            await wait({
                milliseconds: 1500,
            });

            controller.setRoomConnectionForTest(memberConnection);
            controller.roomController.dispatch(
                new MultiplayerControllerMessageEvent<TestMessage>(memberConnection.clientId, {
                    type: TestMessageType.Anyone,
                    value: 'from host',
                }),
            );
            await wait({
                milliseconds: 1000,
            });

            assert.deepEquals(
                {
                    hostDropHostCount: hostConnection.dropHostCount,
                    memberDropHostCount: memberConnection.dropHostCount,
                },
                {
                    hostDropHostCount: 0,
                    memberDropHostCount: 1,
                },
            );
        } finally {
            controller.destroy();
        }
    });

    it('routes each message only to its receiver side and runs the room hooks', () => {
        const controller = new MinimalP2pController({
            gameId: 'test-game',
        });
        const sourceClientId = createMultiplayerId.client();
        const messages = [
            TestMessageType.Anyone,
            TestMessageType.Host,
            TestMessageType.Member,
        ].map((type): TestMessage => {
            return {
                type,
                value: type,
            };
        });
        function receivedTypes() {
            return controller.receivedMessages.splice(0).map(({message}) => message.type);
        }

        controller.setRoomConnectionForTest(
            createFakeConnection({
                connected: true,
                host: true,
            }),
        );
        messages.forEach((message) => controller['handleReceivedMessage'](sourceClientId, message));
        const hostTypes = receivedTypes();

        controller.setRoomConnectionForTest(
            createFakeConnection({
                connected: true,
                host: false,
            }),
        );
        messages.forEach((message) => controller['handleReceivedMessage'](sourceClientId, message));
        const memberTypes = receivedTypes();

        controller.leaveRoom();
        controller.destroy();

        assert.deepEquals(
            {
                activityCalls: controller.activityCalls,
                hostTypes,
                memberTypes,
            },
            {
                activityCalls: [
                    'stop',
                    'forget',
                    'stop',
                ],
                hostTypes: [
                    TestMessageType.Anyone,
                    TestMessageType.Host,
                ],
                memberTypes: [
                    TestMessageType.Anyone,
                    TestMessageType.Member,
                ],
            },
        );
    });

    it('ignores a message with an unknown type', () => {
        const controller = new MinimalP2pController({
            gameId: 'test-game',
        });
        controller.setRoomConnectionForTest(
            createFakeConnection({
                connected: true,
                host: true,
            }),
        );

        controller['handleReceivedMessage'](createMultiplayerId.client(), {
            type: 'not-a-message-type',
            value: 'unknown',
        } satisfies Record<keyof TestMessage, string> as unknown as TestMessage);
        controller.destroy();

        assert.isEmpty(controller.receivedMessages);
    });

    it('drops messages that acceptReceivedMessage rejects', () => {
        const controller = new FilteringP2pController({
            gameId: 'test-game',
        });
        const sourceClientId = createMultiplayerId.client();
        controller.setRoomConnectionForTest(
            createFakeConnection({
                connected: true,
                host: true,
            }),
        );

        controller['handleReceivedMessage'](sourceClientId, {
            type: TestMessageType.Anyone,
            value: 'drop',
        });
        controller['handleReceivedMessage'](sourceClientId, {
            type: TestMessageType.Anyone,
            value: 'keep',
        });
        controller.destroy();

        assert.deepEquals(controller.receivedMessages, [
            {
                sourceClientId,
                message: {
                    type: TestMessageType.Anyone,
                    value: 'keep',
                },
            },
        ]);
    });

    it('starts singleplayer and then joins a room, keeping the room when a later join fails', async () => {
        const controller = new MinimalP2pController({
            gameId: 'test-game',
            debugMultiplayer: true,
        });
        const connection = createFakeConnection({
            connected: true,
            host: true,
        });
        const room = {
            roomId: createMultiplayerId.room(),
            roomName: 'test room',
            roomPassword: '',
        };
        const connectionEvents: MultiplayerControllerConnectionEvent['detail'][] = [];
        controller.listen(MultiplayerControllerConnectionEvent, (event) => {
            connectionEvents.push(event.detail);
        });

        controller.startSingleplayer();
        const isSingleplayerConnected = controller.isConnected();
        assert.throws(() => controller.startSingleplayer(), {
            matchMessage: 'Cannot start singleplayer with a connection already present.',
        });

        Object.assign(controller.roomController, {
            joinOrCreateRoom() {
                controller.roomController.currentConnection = connection;
                return Promise.resolve();
            },
        });
        const joining = controller.joinOrCreateRoom(room);
        await assert.throws(controller.joinOrCreateRoom(room), {
            matchMessage: 'Room join already in progress.',
        });
        await joining;
        const joinedClientId = controller.clientId;

        Object.assign(controller.roomController, {
            joinOrCreateRoom() {
                return Promise.reject(new Error('join failed'));
            },
        });
        await assert.throws(controller.joinOrCreateRoom(room), {
            matchMessage: 'join failed',
        });
        const clientIdAfterFailedJoin = controller.clientId;
        const activityCalls = [...controller.activityCalls];
        controller.destroy();

        assert.deepEquals(
            {
                activityCalls,
                clientIdAfterFailedJoin,
                connectionEvents,
                isSingleplayerConnected,
                joinedClientId,
            },
            {
                activityCalls: [
                    'singleplayer',
                    'prepare',
                    'start',
                ],
                clientIdAfterFailedJoin: connection.clientId,
                connectionEvents: [
                    {
                        ...emptyApiAndRoomConnectionState,
                        api: MultiplayerConnectionState.Connected,
                    },
                ],
                isSingleplayerConnected: true,
                joinedClientId: connection.clientId,
            },
        );
    });
});
