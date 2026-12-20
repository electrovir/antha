import {assert, assertWrap} from '@augment-vir/assert';
import {
    DeferredPromise,
    makeWritable,
    wait,
    type JsonCompatibleValue,
    type MaybePromise,
} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {type AnyDuration} from 'date-vir';
import {checkValidShape} from 'object-shape-tester';
import {type MultiplayerApiClient} from '../multiplayer-api/multiplayer-client.js';
import {hostPingMessageShape} from '../multiplayer-api/multiplayer-socket-messages.js';
import {createMultiplayerId, type ClientId} from '../multiplayer-id.js';
import {MultiplayerWebSocketMessageType} from './web-rtc-communication.js';
import {type WebrtcController} from './webrtc-controller.js';
import {
    createNewRoom,
    WebrtcMultiplayerConnectionUpdateEvent,
    WebrtcMultiplayerController,
    WebrtcMultiplayerMessageEvent,
} from './webrtc-multiplayer-controller.js';

type TestMessage = {
    value: string;
};

type CapturedWebSocketListeners = {
    message: (params: {message: unknown; webSocket: FakeClientWebSocket}) => MaybePromise<void>;
    error: (error: Error) => void;
    close: () => void;
};

type WebrtcMultiplayerControllerInternals<MessageData extends JsonCompatibleValue> = Readonly<{
    connections: Record<
        ClientId,
        Readonly<{
            clientId: ClientId;
            destroy(): void;
            isConnected: boolean;
            sendSerializedMessage(serializedData: string): void;
        }>
    >;
    createNewConnection(clientId: ClientId): Readonly<WebrtcController<MessageData>>;
    setupWebSocket(): Promise<FakeClientWebSocket>;
    reconnectAfterHostLoss(): void;
    reconnectPromise: Promise<void> | undefined;
    reconnectOpenTimeout: AnyDuration;
    isCleaningUpConnection: boolean;
    webSocket: FakeClientWebSocket | undefined;
}>;

class FakeDataChannel extends EventTarget {
    constructor(public readonly label = '') {
        super();
    }

    public readonly sentMessages: string[] = [];
    public isClosed = false;

    public send(message: string) {
        this.sentMessages.push(message);
    }

    public close() {
        if (this.isClosed) {
            return;
        }

        this.isClosed = true;
        this.dispatchEvent(new Event('closing'));
    }

    public open() {
        this.dispatchEvent(new Event('open'));
    }

    public receive(data: unknown) {
        this.dispatchEvent(
            Object.assign(new Event('message'), {
                data,
            }),
        );
    }
}

class FakePeerConnection extends EventTarget {
    public static readonly instances: FakePeerConnection[] = [];

    public readonly createdDataChannels: FakeDataChannel[] = [];
    public isClosed = false;
    public localDescription: RTCSessionDescriptionInit | undefined;
    public remoteDescription: RTCSessionDescriptionInit | undefined;

    constructor() {
        super();
        FakePeerConnection.instances.push(this);
    }

    public override addEventListener(
        type: string,
        listener: EventListenerOrEventListenerObject | null,
        options?: AddEventListenerOptions | boolean | undefined,
    ) {
        super.addEventListener(type, listener, options);

        if (type === 'icecandidate' && listener) {
            queueMicrotask(() => {
                this.dispatchEvent(
                    Object.assign(new Event('icecandidate'), {
                        candidate: undefined,
                    }),
                );
            });
        }
    }

    public createDataChannel(label: string) {
        const dataChannel = new FakeDataChannel(label);
        this.createdDataChannels.push(dataChannel);

        return dataChannel;
    }

    public createOffer(): Promise<RTCSessionDescriptionInit> {
        return Promise.resolve({
            type: 'offer',
            sdp: 'mock offer',
        });
    }

    public createAnswer(): Promise<RTCSessionDescriptionInit> {
        return Promise.resolve({
            type: 'answer',
            sdp: 'mock answer',
        });
    }

    public setLocalDescription(description: RTCSessionDescriptionInit) {
        this.localDescription = description;

        return Promise.resolve();
    }

    public setRemoteDescription(description: RTCSessionDescriptionInit) {
        this.remoteDescription = description;

        if (description.type === 'offer') {
            const dataChannel = new FakeDataChannel();
            this.createdDataChannels.push(dataChannel);
            this.dispatchEvent(
                Object.assign(new Event('datachannel'), {
                    channel: dataChannel,
                }),
            );
            queueMicrotask(() => dataChannel.open());
        }

        return Promise.resolve();
    }

    public close() {
        this.isClosed = true;
    }
}

class FakeClientWebSocket {
    public readonly sentMessages: unknown[] = [];
    public closeCallCount = 0;
    public listeners: CapturedWebSocketListeners | undefined;
    public sendAndWaitForReplyError: Error | undefined = undefined;
    public readyState: number = WebSocket.OPEN;

    constructor(protected readonly replyHostClientId: ClientId) {}

    public send(message: unknown) {
        this.sentMessages.push(message);
    }

    public async sendAndWaitForReply({
        message,
        replyCheck,
    }: Readonly<{
        message: unknown;
        replyCheck(message: unknown): boolean;
    }>) {
        if (this.sendAndWaitForReplyError) {
            throw this.sendAndWaitForReplyError;
        }

        this.sentMessages.push(message);
        const reply = {
            type: MultiplayerWebSocketMessageType.OfferResult,
            hostClientId: this.replyHostClientId,
        };
        assert.isTrue(replyCheck(reply));
        await this.listeners?.message({
            message: reply,
            webSocket: this,
        });

        return reply;
    }

    public close() {
        this.closeCallCount++;
        this.readyState = WebSocket.CLOSED;
        this.listeners?.close();

        return Promise.resolve();
    }
}

async function withMockPeerConnection(callback: () => MaybePromise<void>) {
    const originalPeerConnection = globalThis.RTCPeerConnection;
    FakePeerConnection.instances.length = 0;

    Object.defineProperty(globalThis, 'RTCPeerConnection', {
        configurable: true,
        value: FakePeerConnection,
        writable: true,
    });

    try {
        await callback();
    } finally {
        Object.defineProperty(globalThis, 'RTCPeerConnection', {
            configurable: true,
            value: originalPeerConnection,
            writable: true,
        });
    }
}

function extractInternals<MessageData extends JsonCompatibleValue>(
    controller: WebrtcMultiplayerController<MessageData>,
) {
    return controller satisfies WebrtcMultiplayerController<MessageData> as unknown as WebrtcMultiplayerControllerInternals<MessageData>;
}

function createCapturingApiClient(webSocket: FakeClientWebSocket) {
    let capturedListeners: CapturedWebSocketListeners | undefined;

    const apiClient = {
        baseUrl: 'http://mock.example',
        connectWebSocket(
            unusedEndpoint: unknown,
            options: Readonly<{
                listeners: CapturedWebSocketListeners;
            }>,
        ) {
            unusedEndpoint;
            capturedListeners = options.listeners;
            webSocket.listeners = options.listeners;

            return Promise.resolve(webSocket);
        },
    } satisfies Record<string, unknown> as unknown as MultiplayerApiClient;

    return {
        apiClient,
        get listeners() {
            assert.isDefined(capturedListeners);

            return capturedListeners;
        },
    };
}

describe(createNewRoom.name, () => {
    it('creates a room with defaults and overrides', () => {
        const room = createNewRoom({
            roomName: 'Room',
        });

        assert.deepEquals(
            {
                hasRoomPrefix: room.roomId.startsWith('r_'),
                roomName: room.roomName,
                roomPassword: room.roomPassword,
            },
            {
                hasRoomPrefix: true,
                roomName: 'Room',
                roomPassword: '',
            },
        );
    });
});

describe(WebrtcMultiplayerController.name, () => {
    it('tracks connected clients and forwards peer messages', async () => {
        await withMockPeerConnection(async () => {
            const localClientId = createMultiplayerId.client();
            const peerClientId = createMultiplayerId.client();
            const controller = new WebrtcMultiplayerController<TestMessage>(
                'mock',
                createCapturingApiClient(new FakeClientWebSocket(localClientId)).apiClient,
                [],
                createNewRoom(),
                localClientId,
            );
            const updates: unknown[] = [];
            const messages: unknown[] = [];
            const internals = extractInternals(controller);

            makeWritable(controller).hostClientId = localClientId;
            controller.listen(WebrtcMultiplayerConnectionUpdateEvent, ({detail}) => {
                updates.push(detail);
            });
            controller.listen(WebrtcMultiplayerMessageEvent, ({sourceClientId, detail}) => {
                messages.push({
                    sourceClientId,
                    detail,
                });
            });

            const peerConnection = internals.createNewConnection(peerClientId);
            await peerConnection.createOffer([]);
            const peerDataChannel = FakePeerConnection.instances[0]?.createdDataChannels[0];
            assert.isDefined(peerDataChannel);
            controller.sendMessage({
                value: 'before open',
            });
            peerDataChannel.open();

            controller.sendMessage({
                value: 'broadcast',
            });
            controller.sendToOnlyOneClient(peerClientId, {
                value: 'direct',
            });
            peerDataChannel.receive('{"value":"from peer"}');
            peerDataChannel.close();

            assert.deepEquals(
                {
                    allClientIds: controller.getAllClientIds().toSorted(),
                    connectedClientIds: controller.getConnectedClientIds(),
                    isConnected: controller.isConnected(),
                    isHost: controller.isHost(),
                    messages,
                    sentMessages: peerDataChannel.sentMessages,
                    updates,
                },
                {
                    allClientIds: [
                        localClientId,
                    ],
                    connectedClientIds: [],
                    isConnected: true,
                    isHost: true,
                    messages: [
                        {
                            sourceClientId: peerClientId,
                            detail: {
                                value: 'from peer',
                            },
                        },
                    ],
                    sentMessages: [
                        '{"value":"broadcast"}',
                        '{"value":"direct"}',
                    ],
                    updates: [
                        {
                            newMember: peerClientId,
                        },
                        {
                            lostMember: peerClientId,
                        },
                    ],
                },
            );
        });
    });

    it('forwards messages from its initial connection through the host id', async () => {
        await withMockPeerConnection(async () => {
            const localClientId = createMultiplayerId.client();
            const hostClientId = createMultiplayerId.client();
            const controller = new WebrtcMultiplayerController<TestMessage>(
                'mock',
                createCapturingApiClient(new FakeClientWebSocket(hostClientId)).apiClient,
                [],
                createNewRoom(),
                localClientId,
            );
            const messages: unknown[] = [];
            const internals = extractInternals(controller);

            makeWritable(controller).hostClientId = hostClientId;
            controller.listen(WebrtcMultiplayerMessageEvent, ({sourceClientId, detail}) => {
                messages.push({
                    sourceClientId,
                    detail,
                });
            });

            const initialConnection = internals.createNewConnection(localClientId);
            await initialConnection.createOffer([]);
            const dataChannel = FakePeerConnection.instances[0]?.createdDataChannels[0];
            assert.isDefined(dataChannel);
            dataChannel.open();
            dataChannel.receive('{"value":"from host"}');

            assert.deepEquals(messages, [
                {
                    sourceClientId: hostClientId,
                    detail: {
                        value: 'from host',
                    },
                },
            ]);
        });
    });

    [
        {
            name: 'reports lost host for member connections',
            loseHost(dataChannel: Readonly<{close(): void}>) {
                dataChannel.close();
            },
        },
        {
            name: 'drops the host when a member calls dropHost',
            loseHost(
                _dataChannel: Readonly<{close(): void}>,
                controller: Readonly<{dropHost(): void}>,
            ) {
                controller.dropHost();
            },
        },
    ].forEach((testCase) => {
        it(testCase.name, async () => {
            await withMockPeerConnection(async () => {
                const localClientId = createMultiplayerId.client();
                const hostClientId = createMultiplayerId.client();
                const controller = new WebrtcMultiplayerController<TestMessage>(
                    'mock',
                    createCapturingApiClient(new FakeClientWebSocket(hostClientId)).apiClient,
                    [],
                    createNewRoom(),
                    localClientId,
                );
                const updates: unknown[] = [];
                const internals = extractInternals(controller);
                let reconnectCallCount = 0;

                makeWritable(controller).hostClientId = hostClientId;
                makeWritable(controller).initConnection = () => {
                    reconnectCallCount++;
                    return Promise.resolve(false);
                };
                assert.deepEquals(controller.getAllClientIds(), []);
                controller.listen(WebrtcMultiplayerConnectionUpdateEvent, ({detail}) => {
                    updates.push(detail);
                });

                const hostConnection = internals.createNewConnection(localClientId);
                await hostConnection.createOffer([]);
                const dataChannel = FakePeerConnection.instances[0]?.createdDataChannels[0];
                assert.isDefined(dataChannel);
                dataChannel.open();
                assert.deepEquals(
                    controller.getAllClientIds().toSorted(),
                    [
                        hostClientId,
                        localClientId,
                    ].toSorted(),
                );
                testCase.loseHost(dataChannel, controller);

                assert.deepEquals(
                    {
                        reconnectCallCount,
                        updates,
                    },
                    {
                        reconnectCallCount: 1,
                        updates: [
                            {
                                connectedToHost: hostClientId,
                            },
                            {
                                lostHost: localClientId,
                            },
                        ],
                    },
                );
                controller.destroy();
            });
        });
    });

    it('handles WebSocket offer branches', async () => {
        await withMockPeerConnection(async () => {
            const localClientId = createMultiplayerId.client();
            const connectingClientId = createMultiplayerId.client();
            const webSocket = new FakeClientWebSocket(localClientId);
            const capturedApiClient = createCapturingApiClient(webSocket);
            const offerMessageId = createMultiplayerId.socketMessage();
            const controller = new WebrtcMultiplayerController<TestMessage>(
                'mock',
                capturedApiClient.apiClient,
                [],
                createNewRoom(),
                localClientId,
                () => false,
            );
            const internals = extractInternals(controller);

            makeWritable(controller).hostClientId = localClientId;
            assert.strictEquals(await internals.setupWebSocket(), webSocket);
            assert.strictEquals(await internals.setupWebSocket(), webSocket);
            webSocket.readyState = WebSocket.CONNECTING;
            assert.strictEquals(await internals.setupWebSocket(), webSocket);
            webSocket.readyState = WebSocket.OPEN;

            await capturedApiClient.listeners.message({
                message: {
                    type: MultiplayerWebSocketMessageType.Offer,
                    messageId: offerMessageId,
                    roomId: controller.multiplayerRoom.roomId,
                    roomName: controller.multiplayerRoom.roomName,
                    clientId: connectingClientId,
                    data: {
                        type: MultiplayerWebSocketMessageType.Offer,
                        sdp: 'offer',
                    },
                },
                webSocket,
            });

            assert.deepEquals(webSocket.sentMessages, [
                {
                    type: MultiplayerWebSocketMessageType.Answer,
                    messageId: offerMessageId,
                    roomId: controller.multiplayerRoom.roomId,
                    roomName: controller.multiplayerRoom.roomName,
                    clientId: connectingClientId,
                    data: {
                        rejected: true,
                    },
                },
            ]);
        });
    });

    it('awaits an async connection check before accepting an offer', async () => {
        await withMockPeerConnection(async () => {
            const localClientId = createMultiplayerId.client();
            const connectingClientId = createMultiplayerId.client();
            const webSocket = new FakeClientWebSocket(localClientId);
            const capturedApiClient = createCapturingApiClient(webSocket);
            const offerMessageId = createMultiplayerId.socketMessage();
            const controller = new WebrtcMultiplayerController<TestMessage>(
                'mock',
                capturedApiClient.apiClient,
                [],
                createNewRoom(),
                localClientId,
                () => Promise.resolve(false),
            );
            const internals = extractInternals(controller);

            makeWritable(controller).hostClientId = localClientId;
            await internals.setupWebSocket();
            await capturedApiClient.listeners.message({
                message: {
                    type: MultiplayerWebSocketMessageType.Offer,
                    messageId: offerMessageId,
                    roomId: controller.multiplayerRoom.roomId,
                    roomName: controller.multiplayerRoom.roomName,
                    clientId: connectingClientId,
                    data: {
                        type: MultiplayerWebSocketMessageType.Offer,
                        sdp: 'offer',
                    },
                },
                webSocket,
            });

            assert.deepEquals(
                {
                    connectionIds: Object.keys(internals.connections),
                    sentMessages: webSocket.sentMessages,
                },
                {
                    connectionIds: [],
                    sentMessages: [
                        {
                            type: MultiplayerWebSocketMessageType.Answer,
                            messageId: offerMessageId,
                            roomId: controller.multiplayerRoom.roomId,
                            roomName: controller.multiplayerRoom.roomName,
                            clientId: connectingClientId,
                            data: {
                                rejected: true,
                            },
                        },
                    ],
                },
            );
        });
    });

    [
        false,
        true,
    ].forEach((statsFail) => {
        it(`destroys and removes an accepted connection that fails to open (stats fail: ${statsFail})`, async () => {
            await withMockPeerConnection(async () => {
                const localClientId = createMultiplayerId.client();
                const connectingClientId = createMultiplayerId.client();
                const webSocket = new FakeClientWebSocket(localClientId);
                const capturedApiClient = createCapturingApiClient(webSocket);
                const controller = new WebrtcMultiplayerController<TestMessage>(
                    'mock',
                    capturedApiClient.apiClient,
                    [],
                    createNewRoom(),
                    localClientId,
                );
                const internals = extractInternals(controller);
                const originalCreateNewConnection = internals.createNewConnection.bind(controller);
                const destroyedClientIds: ClientId[] = [];

                makeWritable(internals).createNewConnection = (clientId) => {
                    const connection = originalCreateNewConnection(clientId);
                    const originalDestroy = connection.destroy.bind(connection);

                    makeWritable(connection).createAnswer = () => {
                        return Promise.reject(new Error('answer failed'));
                    };
                    if (statsFail) {
                        makeWritable(connection).describeConnection = () => {
                            return Promise.reject(new Error('Stats unavailable.'));
                        };
                    }
                    makeWritable(connection).destroy = () => {
                        destroyedClientIds.push(clientId);
                        originalDestroy();
                    };

                    return connection;
                };
                makeWritable(controller).hostClientId = localClientId;
                await internals.setupWebSocket();
                await capturedApiClient.listeners.message({
                    message: {
                        type: MultiplayerWebSocketMessageType.Offer,
                        messageId: createMultiplayerId.socketMessage(),
                        roomId: controller.multiplayerRoom.roomId,
                        roomName: controller.multiplayerRoom.roomName,
                        clientId: connectingClientId,
                        data: {
                            type: MultiplayerWebSocketMessageType.Offer,
                            sdp: 'offer',
                        },
                    },
                    webSocket,
                });

                assert.deepEquals(
                    {
                        connectionIds: Object.keys(internals.connections),
                        destroyedClientIds,
                    },
                    {
                        connectionIds: [],
                        destroyedClientIds: [
                            connectingClientId,
                        ],
                    },
                );
            });
        });
    });

    it('handles accepted WebSocket offers', async () => {
        await withMockPeerConnection(async () => {
            const localClientId = createMultiplayerId.client();
            const connectingClientId = createMultiplayerId.client();
            const webSocket = new FakeClientWebSocket(localClientId);
            const capturedApiClient = createCapturingApiClient(webSocket);
            const offerMessageId = createMultiplayerId.socketMessage();
            const controller = new WebrtcMultiplayerController<TestMessage>(
                'mock',
                capturedApiClient.apiClient,
                [],
                createNewRoom(),
                localClientId,
            );
            const internals = extractInternals(controller);

            makeWritable(controller).hostClientId = localClientId;
            await internals.setupWebSocket();
            await capturedApiClient.listeners.message({
                message: {
                    type: MultiplayerWebSocketMessageType.Offer,
                    messageId: offerMessageId,
                    roomId: controller.multiplayerRoom.roomId,
                    roomName: controller.multiplayerRoom.roomName,
                    clientId: connectingClientId,
                    data: {
                        type: MultiplayerWebSocketMessageType.Offer,
                        sdp: 'offer',
                    },
                },
                webSocket,
            });

            assert.deepEquals(webSocket.sentMessages[0], {
                type: MultiplayerWebSocketMessageType.Answer,
                messageId: offerMessageId,
                roomId: controller.multiplayerRoom.roomId,
                roomName: controller.multiplayerRoom.roomName,
                clientId: connectingClientId,
                data: {
                    type: MultiplayerWebSocketMessageType.Answer,
                    sdp: 'mock answer',
                },
            });
        });
    });

    it('handles send and WebSocket guard failures', async () => {
        await withMockPeerConnection(async () => {
            const localClientId = createMultiplayerId.client();
            const hostClientId = createMultiplayerId.client();
            const throwingClientId = createMultiplayerId.client();
            const webSocket = new FakeClientWebSocket(hostClientId);
            const capturedApiClient = createCapturingApiClient(webSocket);
            const controller = new WebrtcMultiplayerController<TestMessage>(
                'mock',
                capturedApiClient.apiClient,
                [],
                createNewRoom(),
                localClientId,
            );
            const internals = extractInternals(controller);

            controller.sendToOnlyOneClient(throwingClientId, {
                value: 'not host',
            });
            makeWritable(controller).hostClientId = localClientId;
            controller.sendToOnlyOneClient(throwingClientId, {
                value: 'missing',
            });
            internals.connections[throwingClientId] = {
                clientId: throwingClientId,
                isConnected: true,
                destroy() {},
                sendSerializedMessage() {
                    throw new Error('send failed');
                },
            };
            internals.createNewConnection(hostClientId);
            controller.sendMessage({
                value: 'throws',
            });

            makeWritable(controller).hostClientId = hostClientId;
            await internals.setupWebSocket();
            await capturedApiClient.listeners.message({
                message: {
                    type: MultiplayerWebSocketMessageType.Offer,
                    clientId: createMultiplayerId.client(),
                    messageId: createMultiplayerId.socketMessage(),
                    roomId: controller.multiplayerRoom.roomId,
                    roomName: controller.multiplayerRoom.roomName,
                    data: {
                        type: MultiplayerWebSocketMessageType.Offer,
                        sdp: 'offer',
                    },
                },
                webSocket,
            });

            makeWritable(controller).hostClientId = localClientId;
            await capturedApiClient.listeners.message({
                message: {
                    type: MultiplayerWebSocketMessageType.Answer,
                    data: {
                        type: MultiplayerWebSocketMessageType.Answer,
                        sdp: 'answer',
                    },
                },
                webSocket,
            });

            makeWritable(controller).hostClientId = hostClientId;
            delete internals.connections[localClientId];
            await capturedApiClient.listeners.message({
                message: {
                    type: MultiplayerWebSocketMessageType.Answer,
                    data: {
                        type: MultiplayerWebSocketMessageType.Answer,
                        sdp: 'answer',
                    },
                },
                webSocket,
            });
        });
    });

    it('handles WebSocket answer and result branches', async () => {
        await withMockPeerConnection(async () => {
            const localClientId = createMultiplayerId.client();
            const hostClientId = createMultiplayerId.client();
            const webSocket = new FakeClientWebSocket(hostClientId);
            const capturedApiClient = createCapturingApiClient(webSocket);
            const controller = new WebrtcMultiplayerController<TestMessage>(
                'mock',
                capturedApiClient.apiClient,
                [],
                createNewRoom(),
                localClientId,
            );
            const updates: unknown[] = [];
            const internals = extractInternals(controller);
            const initConnection = internals.createNewConnection(localClientId);

            controller.listen(WebrtcMultiplayerConnectionUpdateEvent, ({detail}) => {
                updates.push(detail);
            });
            await initConnection.createOffer([]);
            await internals.setupWebSocket();
            await capturedApiClient.listeners.message({
                message: {
                    type: MultiplayerWebSocketMessageType.OfferResult,
                    hostClientId,
                },
                webSocket,
            });
            await capturedApiClient.listeners.message({
                message: {
                    type: MultiplayerWebSocketMessageType.Answer,
                    data: {
                        type: MultiplayerWebSocketMessageType.Answer,
                        sdp: 'answer',
                    },
                },
                webSocket,
            });
            capturedApiClient.listeners.close();
            capturedApiClient.listeners.error(new Error('test error'));

            assert.deepEquals(
                {
                    closeCallCount: webSocket.closeCallCount,
                    hostClientId: controller.hostClientId,
                    updates,
                    webSocket: internals.webSocket,
                },
                {
                    closeCallCount: 1,
                    hostClientId,
                    updates: [
                        {
                            newHost: hostClientId,
                        },
                    ],
                    webSocket: undefined,
                },
            );
        });
    });

    it('rejoins as a member once the multiplayer server replaces it as host', async () => {
        await withMockPeerConnection(async () => {
            const localClientId = createMultiplayerId.client();
            const memberClientId = createMultiplayerId.client();
            const pendingClientId = createMultiplayerId.client();
            const webSocket = new FakeClientWebSocket(localClientId);
            const capturedApiClient = createCapturingApiClient(webSocket);
            const controller = new WebrtcMultiplayerController<TestMessage>(
                'mock',
                capturedApiClient.apiClient,
                [],
                createNewRoom(),
                localClientId,
            );
            const updates: unknown[] = [];
            const internals = extractInternals(controller);
            let reconnectCount = 0;

            makeWritable(controller).hostClientId = localClientId;
            makeWritable(internals).reconnectAfterHostLoss = () => {
                reconnectCount++;
            };
            controller.listen(WebrtcMultiplayerConnectionUpdateEvent, ({detail}) => {
                updates.push(detail);
            });
            await internals.createNewConnection(memberClientId).createOffer([]);
            assertWrap.isDefined(FakePeerConnection.instances[0]?.createdDataChannels[0]).open();
            internals.createNewConnection(pendingClientId);
            await internals.setupWebSocket();
            await capturedApiClient.listeners.message({
                message: {
                    type: MultiplayerWebSocketMessageType.HostReplaced,
                },
                webSocket,
            });
            await capturedApiClient.listeners.message({
                message: {
                    type: MultiplayerWebSocketMessageType.HostReplaced,
                },
                webSocket,
            });

            assert.deepEquals(
                {
                    connectionCount: Object.keys(internals.connections).length,
                    isHost: controller.isHost(),
                    reconnectCount,
                    updates,
                },
                {
                    connectionCount: 0,
                    isHost: false,
                    reconnectCount: 1,
                    updates: [
                        {
                            newMember: memberClientId,
                        },
                        {
                            lostMember: memberClientId,
                        },
                        {
                            lostHost: localClientId,
                        },
                    ],
                },
            );
        });
    });

    it('handles rejected answers and invalid WebSocket messages', async () => {
        await withMockPeerConnection(async () => {
            const localClientId = createMultiplayerId.client();
            const hostClientId = createMultiplayerId.client();
            const webSocket = new FakeClientWebSocket(hostClientId);
            const capturedApiClient = createCapturingApiClient(webSocket);
            const controller = new WebrtcMultiplayerController<TestMessage>(
                'mock',
                capturedApiClient.apiClient,
                [],
                createNewRoom(),
                localClientId,
            );
            const internals = extractInternals(controller);

            makeWritable(controller).hostClientId = hostClientId;
            await internals.setupWebSocket();
            await capturedApiClient.listeners.message({
                message: {
                    type: MultiplayerWebSocketMessageType.Answer,
                    data: {
                        rejected: true,
                    },
                },
                webSocket,
            });
            assert.isTrue(controller.isDestroyed);

            await capturedApiClient.listeners.message({
                message: {
                    type: MultiplayerWebSocketMessageType.Error,
                    errorMessage: 'server error',
                },
                webSocket,
            });
            await capturedApiClient.listeners.message({
                message: {
                    type: 'invalid',
                },
                webSocket,
            });
        });
    });

    it('waits for an animation frame before each repeated host ping', async () => {
        const localClientId = createMultiplayerId.client();
        const webSocket = new FakeClientWebSocket(localClientId);
        const controller = new WebrtcMultiplayerController<TestMessage>(
            'mock',
            createCapturingApiClient(webSocket).apiClient,
            [],
            createNewRoom(),
            localClientId,
        );
        const originalRequestAnimationFrame = globalThis.requestAnimationFrame;
        const originalCancelAnimationFrame = globalThis.cancelAnimationFrame;
        const animationFrameCallbacks: FrameRequestCallback[] = [];
        const canceledAnimationFrameIds: number[] = [];

        function countHostPings() {
            return webSocket.sentMessages.filter((message) => {
                return checkValidShape(message, hostPingMessageShape);
            }).length;
        }

        globalThis.requestAnimationFrame = (callback) => {
            animationFrameCallbacks.push(callback);
            return animationFrameCallbacks.length;
        };
        globalThis.cancelAnimationFrame = (id) => {
            canceledAnimationFrameIds.push(id);
        };
        try {
            await withMockPeerConnection(async () => {
                assert.isTrue(await controller.initConnection());
            });
            await wait({
                milliseconds: 1500,
            });
            const pingsBeforeAnimationFrame = countHostPings();
            animationFrameCallbacks.forEach((callback) => callback(performance.now()));
            const pingsAfterAnimationFrame = countHostPings();
            await wait({
                milliseconds: 1500,
            });
            controller.destroy();

            assert.deepEquals(
                {
                    pingsBeforeAnimationFrame,
                    pingsAfterAnimationFrame,
                    canceledAnimationFrameIds,
                },
                {
                    pingsBeforeAnimationFrame: 1,
                    pingsAfterAnimationFrame: 2,
                    canceledAnimationFrameIds: [
                        animationFrameCallbacks.length,
                    ],
                },
            );
        } finally {
            controller.destroy();
            globalThis.requestAnimationFrame = originalRequestAnimationFrame;
            globalThis.cancelAnimationFrame = originalCancelAnimationFrame;
        }
    });

    it('initializes as a host through the mock API client', async () => {
        await withMockPeerConnection(async () => {
            const localClientId = createMultiplayerId.client();
            const existingConnectionController = new WebrtcMultiplayerController<TestMessage>(
                'mock',
                createCapturingApiClient(new FakeClientWebSocket(localClientId)).apiClient,
                [],
                createNewRoom(),
                localClientId,
            );

            extractInternals(existingConnectionController).createNewConnection(localClientId);

            assert.isFalse(await existingConnectionController.initConnection());

            const webSocket = new FakeClientWebSocket(localClientId);
            const {apiClient} = createCapturingApiClient(webSocket);
            const controller = new WebrtcMultiplayerController<TestMessage>(
                'mock',
                apiClient,
                [],
                createNewRoom(),
                localClientId,
            );

            assert.isTrue(await controller.initConnection());
            controller.destroy();

            assert.isTrue(controller.isDestroyed);
        });
    });

    it('cleans up when connection initialization fails', async () => {
        await withMockPeerConnection(async () => {
            const localClientId = createMultiplayerId.client();
            const webSocket = new FakeClientWebSocket(localClientId);
            webSocket.sendAndWaitForReplyError = new Error('connection failed');
            const controller = new WebrtcMultiplayerController<TestMessage>(
                'mock',
                createCapturingApiClient(webSocket).apiClient,
                [],
                createNewRoom(),
                localClientId,
            );
            const internals = extractInternals(controller);

            await assert.throws(() => controller.initConnection(), {
                matchMessage: 'connection failed',
            });

            assert.deepEquals(
                {
                    hasConnection: !!internals.connections[localClientId],
                    isCleaningUpConnection: internals.isCleaningUpConnection,
                    isDestroyed: controller.isDestroyed,
                    webSocket: internals.webSocket,
                    webSocketCloseCallCount: webSocket.closeCallCount,
                },
                {
                    hasConnection: false,
                    isCleaningUpConnection: false,
                    isDestroyed: false,
                    webSocket: undefined,
                    webSocketCloseCallCount: 1,
                },
            );
        });
    });

    it('closes a late WebSocket when initialization is aborted', async () => {
        await withMockPeerConnection(async () => {
            const localClientId = createMultiplayerId.client();
            const webSocket = new FakeClientWebSocket(localClientId);
            const lateWebSockets = [
                new DeferredPromise<FakeClientWebSocket>(),
                new DeferredPromise<FakeClientWebSocket>(),
            ];
            const abortControllers = [
                new AbortController(),
                new AbortController(),
            ];
            const controller = new WebrtcMultiplayerController<TestMessage>(
                'mock',
                {
                    baseUrl: 'http://mock.example',
                    connectWebSocket() {
                        assertWrap
                            .isDefined(abortControllers.shift())
                            .abort(new Error('connection timed out'));

                        return assertWrap.isDefined(lateWebSockets.shift()).promise;
                    },
                } satisfies Record<string, unknown> as unknown as MultiplayerApiClient,
                [],
                createNewRoom(),
                localClientId,
            );

            async function abortInitConnection() {
                await assert.throws(
                    () => {
                        return controller.initConnection({
                            abortSignal: assertWrap.isDefined(abortControllers[0]).signal,
                        });
                    },
                    {
                        matchMessage: 'connection timed out',
                    },
                );
            }

            const resolvedWebSocket = assertWrap.isDefined(lateWebSockets[0]);
            await abortInitConnection();
            resolvedWebSocket.resolve(webSocket);

            const rejectedWebSocket = assertWrap.isDefined(lateWebSockets[0]);
            await abortInitConnection();
            rejectedWebSocket.reject(new Error('late failure'));

            await wait({
                milliseconds: 1,
            });

            assert.deepEquals(
                {
                    isDestroyed: controller.isDestroyed,
                    webSocketCloseCallCount: webSocket.closeCallCount,
                },
                {
                    isDestroyed: false,
                    webSocketCloseCallCount: 1,
                },
            );
        });
    });

    it('keeps reconnecting when the browser comes back online until it works', async () => {
        const localClientId = createMultiplayerId.client();
        const controller = new WebrtcMultiplayerController<TestMessage>(
            'mock',
            createCapturingApiClient(new FakeClientWebSocket(localClientId)).apiClient,
            [],
            createNewRoom(),
            localClientId,
        );
        const internals = extractInternals(controller);
        const reconnectCalls: number[] = [];

        makeWritable(controller).initConnection = () => {
            reconnectCalls.push(1);

            if (reconnectCalls.length < 3) {
                globalThis.setTimeout(() => globalThis.dispatchEvent(new Event('online')));
                return Promise.reject(new Error('reconnect failed'));
            }

            makeWritable(controller).hostClientId = localClientId;
            return Promise.resolve(true);
        };
        internals.reconnectAfterHostLoss();
        await internals.reconnectPromise;

        assert.deepEquals(
            {
                reconnectCallCount: reconnectCalls.length,
                reconnectPromise: internals.reconnectPromise,
            },
            {
                reconnectCallCount: 3,
                reconnectPromise: undefined,
            },
        );
        controller.destroy();
    });

    it('tries again when a reconnect connection never opens', async () => {
        const localClientId = createMultiplayerId.client();
        const controller = new WebrtcMultiplayerController<TestMessage>(
            'mock',
            createCapturingApiClient(new FakeClientWebSocket(localClientId)).apiClient,
            [],
            createNewRoom(),
            localClientId,
        );
        const internals = extractInternals(controller);
        const reconnectCalls: number[] = [];
        const destroyedConnections: number[] = [];

        /** `waitUntil` fails even a passing check when its timeout is below its polling interval. */
        makeWritable(internals).reconnectOpenTimeout = {
            milliseconds: 300,
        };
        makeWritable(controller).initConnection = () => {
            reconnectCalls.push(1);

            if (reconnectCalls.length === 1) {
                internals.connections[localClientId] = {
                    clientId: localClientId,
                    isConnected: false,
                    destroy() {
                        destroyedConnections.push(1);
                        globalThis.setTimeout(() => globalThis.dispatchEvent(new Event('online')));
                    },
                    sendSerializedMessage() {},
                };
            } else {
                makeWritable(controller).hostClientId = localClientId;
            }

            return Promise.resolve(true);
        };
        internals.reconnectAfterHostLoss();
        await internals.reconnectPromise;

        assert.deepEquals(
            {
                connections: internals.connections,
                destroyedConnectionCount: destroyedConnections.length,
                reconnectCallCount: reconnectCalls.length,
            },
            {
                connections: {},
                destroyedConnectionCount: 1,
                reconnectCallCount: 2,
            },
        );
        controller.destroy();
    });

    it('stops reconnecting once destroyed, during an attempt or while waiting', async () => {
        async function countReconnectCalls(isDestroyedDuringAttempt: boolean) {
            const localClientId = createMultiplayerId.client();
            const controller = new WebrtcMultiplayerController<TestMessage>(
                'mock',
                createCapturingApiClient(new FakeClientWebSocket(localClientId)).apiClient,
                [],
                createNewRoom(),
                localClientId,
            );
            const internals = extractInternals(controller);
            const reconnectCalls: number[] = [];

            makeWritable(controller).initConnection = () => {
                reconnectCalls.push(1);

                if (isDestroyedDuringAttempt) {
                    controller.destroy();
                } else {
                    globalThis.setTimeout(() => controller.destroy());
                }

                return Promise.reject(new Error('reconnect failed'));
            };
            internals.reconnectAfterHostLoss();
            await internals.reconnectPromise;
            internals.reconnectAfterHostLoss();

            return {
                isCleaningUpConnection: internals.isCleaningUpConnection,
                reconnectCallCount: reconnectCalls.length,
                reconnectPromise: internals.reconnectPromise,
            };
        }

        const expected = {
            isCleaningUpConnection: false,
            reconnectCallCount: 1,
            reconnectPromise: undefined,
        };

        assert.deepEquals(
            [
                await countReconnectCalls(true),
                await countReconnectCalls(false),
            ],
            [
                expected,
                expected,
            ],
        );
    });
});
