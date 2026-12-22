import {assert, assertWrap} from '@augment-vir/assert';
import {DeferredPromise, type MaybePromise} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {createMultiplayerId} from '../multiplayer-id.js';
import {createMockRoomHandlerServerApiClient} from '../room-handler-server/mock-room-handler-server-api-client.js';
import {
    connectionOpenTimeout,
    createNewRoom,
    WebrtcMultiplayerController,
    WebrtcMultiplayerMessageEvent,
} from '../webrtc/webrtc-multiplayer-controller.js';
import {multiplayerGameIdHeader, type MultiplayerClientRooms} from './multiplayer-api.js';
import {createMultiplayerApiClient, type MultiplayerApiClient} from './multiplayer-client.js';
import {
    MultiplayerConnectionState,
    MultiplayerControllerClientStatusEvent,
    MultiplayerControllerConnectionEvent,
    MultiplayerControllerMessageEvent,
    MultiplayerControllerRoomListEvent,
    MultiplayerRoomController,
    type ApiAndRoomConnectionState,
    type MultiplayerRoomConnection,
    type MultiplayerRoomControllerParams,
} from './multiplayer-controller.js';

type TestMessage = {
    value: string;
};

class FakeDataChannel extends EventTarget {
    constructor(public readonly label = '') {
        super();
    }

    public isClosed = false;

    public send() {}

    public close() {
        this.isClosed = true;
    }
}

class FakePeerConnection extends EventTarget {
    public static readonly instances: FakePeerConnection[] = [];

    public readonly createdDataChannels: FakeDataChannel[] = [];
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

    public getStats() {
        return Promise.resolve(new Map());
    }

    public createOffer(this: void): Promise<RTCSessionDescriptionInit> {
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
            setTimeout(() => dataChannel.dispatchEvent(new Event('open')), 50);
        } else if (description.type === 'answer') {
            const dataChannel = this.createdDataChannels[0];
            assert.isDefined(dataChannel);
            setTimeout(() => dataChannel.dispatchEvent(new Event('open')), 1000);
        }

        return Promise.resolve();
    }

    public close() {}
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

async function withCapturedInterval(
    callback: (
        params: Readonly<{
            getActiveIntervalCount(): number;
            runClearedIntervalCallback(): Promise<void>;
            runIntervalCallback(): Promise<void>;
        }>,
    ) => MaybePromise<void>,
) {
    const originalSetInterval = globalThis.setInterval;
    const originalClearInterval = globalThis.clearInterval;
    const intervalCallbacks: (undefined | (() => MaybePromise<void>))[] = [];
    const allIntervalCallbacks: (() => MaybePromise<void>)[] = [];

    Object.defineProperty(globalThis, 'setInterval', {
        configurable: true,
        value(intervalCallback: () => MaybePromise<void>) {
            intervalCallbacks.push(intervalCallback);
            allIntervalCallbacks.push(intervalCallback);

            return intervalCallbacks.length;
        },
        writable: true,
    });
    Object.defineProperty(globalThis, 'clearInterval', {
        configurable: true,
        value(intervalId: number | undefined) {
            if (intervalId != undefined) {
                intervalCallbacks[intervalId - 1] = undefined;
            }
        },
        writable: true,
    });

    try {
        await callback({
            getActiveIntervalCount() {
                return intervalCallbacks.filter((intervalCallback) => {
                    return !!intervalCallback;
                }).length;
            },
            async runClearedIntervalCallback() {
                const intervalCallback = allIntervalCallbacks.toReversed().at(0);
                assert.isDefined(intervalCallback);
                await intervalCallback();
            },
            async runIntervalCallback() {
                const intervalCallback = intervalCallbacks.toReversed().find((callback) => {
                    return !!callback;
                });
                assert.isDefined(intervalCallback);
                await intervalCallback();
            },
        });
    } finally {
        Object.defineProperty(globalThis, 'setInterval', {
            configurable: true,
            value: originalSetInterval,
            writable: true,
        });
        Object.defineProperty(globalThis, 'clearInterval', {
            configurable: true,
            value: originalClearInterval,
            writable: true,
        });
    }
}

function createFakeConnection({
    connected = true,
    host = true,
}: Readonly<{
    connected?: boolean | undefined;
    host?: boolean | undefined;
}> = {}): MultiplayerRoomConnection<TestMessage> & {
    destroyed: boolean;
    sentMessages: ReadonlyArray<TestMessage>;
} {
    const clientId = createMultiplayerId.client();
    const sentMessages: TestMessage[] = [];

    return {
        clientId,
        destroyed: false,
        sentMessages,
        destroy() {
            this.destroyed = true;
        },
        dropHost() {},
        getAllClientIds() {
            return [
                this.clientId,
            ];
        },
        getConnectedClientIds() {
            return connected
                ? [
                      this.clientId,
                  ]
                : [];
        },
        isConnected() {
            return connected;
        },
        isHost() {
            return host;
        },
        sendMessage(message) {
            sentMessages.push(message);
        },
        sendToOnlyOneClient(clientId, message) {
            sentMessages.push({
                value: `${clientId}:${message.value}`,
            });
        },
    };
}

describe(MultiplayerRoomController.name, () => {
    it('joins without an Antha server and keeps the room on a failed switch', async () => {
        const room = createNewRoom();
        const peerId = createMultiplayerId.client();
        const controller = new MultiplayerRoomController<TestMessage>({
            gameId: 'test',
        });
        const messages: TestMessage[] = [];
        const updates: unknown[] = [];
        const destroyedRooms: string[] = [];
        controller.listen(MultiplayerControllerMessageEvent<TestMessage>, ({detail}) => {
            messages.push(detail);
        });
        controller.listen(MultiplayerControllerClientStatusEvent, ({detail}) => {
            updates.push(detail);
        });
        await controller.initMultiplayer({
            listRooms() {
                return {};
            },
            createTransport({room: target, onMessage, onConnectionUpdate, multiplayerApiClient}) {
                assert.isUndefined(multiplayerApiClient);
                return {
                    connection: {
                        ...createFakeConnection(),
                        sendMessage(message) {
                            onMessage(peerId, message);
                        },
                        sendToOnlyOneClient() {},
                        destroy() {
                            destroyedRooms.push(target.roomId);
                        },
                    },
                    describeFailure() {
                        return target.roomId === otherRoom.roomId
                            ? Promise.resolve('Transport unavailable')
                            : Promise.reject(new Error('Diagnostics unavailable.'));
                    },
                    open() {
                        if (target.roomId !== room.roomId) {
                            throw new Error('Failed to open room.');
                        }
                        onConnectionUpdate({
                            newMember: peerId,
                        });
                        return Promise.resolve();
                    },
                };
            },
        });
        const otherRoom = createNewRoom();
        const unavailableRoom = createNewRoom();
        await controller.joinOrCreateRoom(room);
        await assert.throws(() => controller.joinOrCreateRoom(otherRoom), {
            matchMessage: 'Transport unavailable: Failed to open room.',
        });
        await assert.throws(() => controller.joinOrCreateRoom(unavailableRoom), {
            matchMessage: 'Failed to open room.',
        });
        controller.sendMessage({
            value: 'echo',
        });
        assert.strictEquals(controller.roomId, room.roomId);
        controller.leaveRoom();
        assert.deepEquals(messages, [
            {
                value: 'echo',
            },
        ]);
        assert.deepEquals(updates, [
            {
                newMember: peerId,
            },
        ]);
        assert.deepEquals(destroyedRooms, [
            otherRoom.roomId,
            unavailableRoom.roomId,
            room.roomId,
        ]);
        controller.destroy();
    });

    it('rejects a WebRTC join if the signaling client is missing', async () => {
        const controller = new MultiplayerRoomController<TestMessage>({
            gameId: 'test',
        });
        await controller.initMultiplayer({
            backendOrigin: 'http://mock.example',
            multiplayerApiClient: createMockRoomHandlerServerApiClient(),
        });
        controller.multiplayerApiClient = undefined;
        await assert.throws(controller.joinOrCreateRoom(createNewRoom()), {
            matchMessage: 'WebRTC requires a multiplayer API client for signaling.',
        });
        assert.isUndefined(controller.currentConnection);
        controller.destroy();
    });

    it('keeps the first initialization and room join when calls overlap', async () => {
        const controller = new MultiplayerRoomController<TestMessage>({
            gameId: 'test',
        });
        const params = {
            backendOrigin: 'http://mock.example',
            multiplayerApiClient: createMockRoomHandlerServerApiClient(),
        };
        const initializing = controller.initMultiplayer(params);
        await assert.throws(controller.initMultiplayer(params), {
            matchMessage: 'already in progress',
        });
        await initializing;
        await withMockPeerConnection(async () => {
            const room = createNewRoom();
            const joining = controller.joinOrCreateRoom(room);
            await Promise.all([
                assert.throws(controller.initMultiplayer(params), {
                    matchMessage: 'already in progress',
                }),
                assert.throws(controller.joinOrCreateRoom(createNewRoom()), {
                    matchMessage: 'already in progress',
                }),
            ]);
            await joining;
            assert.strictEquals(controller.roomId, room.roomId);
            controller.destroy();
        });
    });

    it('cancels a pending join when destroyed', async () => {
        const controller = new MultiplayerRoomController<TestMessage>({
            gameId: 'test',
        });
        const opening = new DeferredPromise<void>();
        const candidate = createFakeConnection();
        await controller.initMultiplayer({
            listRooms() {
                return {};
            },
            createTransport() {
                return {
                    connection: {
                        ...candidate,
                        sendMessage() {},
                        sendToOnlyOneClient() {},
                        destroy() {
                            candidate.destroy();
                        },
                    },
                    open() {
                        return opening.promise;
                    },
                };
            },
        });
        const joining = controller.joinOrCreateRoom(createNewRoom(), {
            timeout: {
                seconds: 5,
            },
        });
        controller.destroy();
        opening.resolve();
        await assert.throws(joining);
        assert.deepEquals(
            {
                destroyed: candidate.destroyed,
                current: controller.currentConnection,
                state: controller.roomConnectionState,
            },
            {
                destroyed: true,
                current: undefined,
                state: MultiplayerConnectionState.Disconnected,
            },
        );
    });

    it('ignores room lists superseded by a newer result', async () => {
        await withCapturedInterval(async ({runIntervalCallback}) => {
            const controller = new MultiplayerRoomController<TestMessage>({
                gameId: 'test',
            });
            const polls: DeferredPromise<MultiplayerClientRooms>[] = [];
            const lists: MultiplayerClientRooms[] = [];
            await controller.initMultiplayer({
                backendOrigin: 'http://mock.example',
                multiplayerApiClient: createMockRoomHandlerServerApiClient(),
                listRooms() {
                    const poll = new DeferredPromise<MultiplayerClientRooms>();
                    polls.push(poll);
                    return poll.promise;
                },
            });
            controller.startRoomUpdates((rooms) => {
                lists.push(rooms);
            });
            const first = runIntervalCallback();
            const second = runIntervalCallback();
            assert.isLengthExactly(polls, 2);
            polls[1].resolve({});
            await second;
            polls[0].resolve({});
            await first;
            const pending = runIntervalCallback();
            controller.stopRoomUpdates();
            controller.startRoomUpdates();
            assertWrap.isDefined(polls.at(-1)).resolve({});
            await pending;
            assert.isLengthExactly(lists, 1);
            controller.destroy();
        });
    });

    it('polls custom discovery and joins the listed room with WebRTC', async () => {
        await withCapturedInterval(async ({runIntervalCallback}) => {
            const controller = new MultiplayerRoomController<TestMessage>({
                gameId: 'test',
            });
            const room = createNewRoom();
            const lists: MultiplayerClientRooms[] = [];
            const requests: string[] = [];
            await controller.initMultiplayer({
                backendOrigin: 'http://mock.example',
                multiplayerApiClient: createMockRoomHandlerServerApiClient(),
                listRooms(gameId) {
                    requests.push(gameId);
                    if (requests.length === 1) {
                        throw new Error('Discovery unavailable.');
                    }
                    return {
                        [room.roomId]: {
                            roomId: room.roomId,
                            roomName: gameId,
                            clientCount: 1,
                            hasRoomPassword: false,
                        },
                    };
                },
            });
            controller.startRoomUpdates((rooms) => {
                lists.push(rooms);
            });
            await runIntervalCallback();
            await runIntervalCallback();
            assert.isLengthExactly(lists, 1);
            const listedRoom = assertWrap.isDefined(lists[0][room.roomId]);
            assert.strictEquals(listedRoom.roomName, 'test');
            await withMockPeerConnection(async () => {
                await controller.joinOrCreateRoom({
                    roomId: listedRoom.roomId,
                    roomName: listedRoom.roomName,
                    roomPassword: '',
                });
                assert.isTrue(controller.isConnected());
                controller.destroy();
            });
        });
    });

    it('exposes connection state, room polling, sending, leaving, and destroying', async () => {
        await withCapturedInterval(async ({getActiveIntervalCount, runIntervalCallback}) => {
            const room = createNewRoom({
                roomName: 'Listed Room',
            });
            const roomLists: unknown[] = [];
            const states: ApiAndRoomConnectionState[] = [];
            const controller = new MultiplayerRoomController<TestMessage>({
                gameId: 'some id',
            });

            controller.listen(MultiplayerControllerConnectionEvent, ({detail}) => {
                states.push(detail);
            });
            controller.listen(MultiplayerControllerRoomListEvent, ({detail}) => {
                roomLists.push(detail);
            });

            assert.deepEquals(
                {
                    allClientIds: controller.getAllClientIds(),
                    clientId: controller.getClientId(),
                    connectedClientIds: controller.getConnectedClientIds(),
                    isConnected: controller.isConnected(),
                    isHost: controller.isHost(),
                },
                {
                    allClientIds: [],
                    clientId: undefined,
                    connectedClientIds: [],
                    isConnected: false,
                    isHost: false,
                },
            );
            assert.throws(() => {
                return controller.sendMessage({
                    value: 'before connect',
                });
            });

            await controller.initMultiplayer({
                backendOrigin: 'http://mock.example',
                multiplayerApiClient: createMockRoomHandlerServerApiClient({
                    rooms: {
                        [room.roomId]: {
                            roomId: room.roomId,
                            roomName: room.roomName,
                            clientCount: 1,
                            hasRoomPassword: false,
                        },
                    },
                }),
                roomUpdateInterval: {
                    milliseconds: 1,
                },
            });

            assert.strictEquals(getActiveIntervalCount(), 0);

            controller.startRoomUpdates();
            await runIntervalCallback();
            controller.stopRoomUpdates();

            assert.strictEquals(getActiveIntervalCount(), 0);

            const fakeConnection = createFakeConnection();
            controller.currentConnection = fakeConnection;
            controller.sendMessage({
                value: 'sent',
            });

            assert.deepEquals(
                {
                    allClientIds: controller.getAllClientIds(),
                    clientId: controller.getClientId(),
                    connectedClientIds: controller.getConnectedClientIds(),
                    isConnected: controller.isConnected(),
                    isHost: controller.isHost(),
                    roomLists,
                    sentMessages: fakeConnection.sentMessages,
                    states: states.map((state) => {
                        return {
                            api: state.api,
                            room: state.room,
                        };
                    }),
                },
                {
                    allClientIds: [
                        fakeConnection.clientId,
                    ],
                    clientId: fakeConnection.clientId,
                    connectedClientIds: [
                        fakeConnection.clientId,
                    ],
                    isConnected: true,
                    isHost: true,
                    roomLists: [
                        {
                            [room.roomId]: {
                                clientCount: 1,
                                hasRoomPassword: false,
                                roomId: room.roomId,
                                roomName: room.roomName,
                            },
                        },
                    ],
                    sentMessages: [
                        {
                            value: 'sent',
                        },
                    ],
                    states: [
                        {
                            api: MultiplayerConnectionState.Connecting,
                            room: MultiplayerConnectionState.Disconnected,
                        },
                        {
                            api: MultiplayerConnectionState.Connected,
                            room: MultiplayerConnectionState.Disconnected,
                        },
                    ],
                },
            );

            controller.leaveRoom();
            controller.leaveRoom();
            controller.destroy();

            assert.deepEquals(
                {
                    connectionDestroyed: fakeConnection.destroyed,
                    hasCurrentConnection: Boolean(controller.currentConnection),
                    roomId: controller.roomId,
                },
                {
                    connectionDestroyed: true,
                    hasCurrentConnection: false,
                    roomId: undefined,
                },
            );
        });
    });

    it('listens to room updates while connected and turns room updates off', async () => {
        await withCapturedInterval(
            async ({getActiveIntervalCount, runClearedIntervalCallback, runIntervalCallback}) => {
                const room = createNewRoom({
                    roomName: 'Connected Listed Room',
                });
                const apiClient = createMockRoomHandlerServerApiClient({
                    rooms: {
                        [room.roomId]: {
                            roomId: room.roomId,
                            roomName: room.roomName,
                            clientCount: 2,
                            hasRoomPassword: true,
                        },
                    },
                });
                const callbackRoomLists: MultiplayerClientRooms[] = [];
                const eventRoomLists: MultiplayerClientRooms[] = [];
                const controller = new MultiplayerRoomController<TestMessage>({
                    gameId: 'some id',
                });

                controller.listen(MultiplayerControllerRoomListEvent, ({detail}) => {
                    eventRoomLists.push(detail);
                });

                await controller.initMultiplayer({
                    backendOrigin: 'http://mock.example',
                    multiplayerApiClient: apiClient,
                });

                assert.strictEquals(getActiveIntervalCount(), 0);

                controller.currentConnection = createFakeConnection();

                controller.startRoomUpdates((rooms) => {
                    callbackRoomLists.push(rooms);
                });
                await runIntervalCallback();

                controller.stopRoomUpdates();
                await runClearedIntervalCallback();

                assert.deepEquals(
                    {
                        activeIntervalCount: getActiveIntervalCount(),
                        callbackRoomLists,
                        eventRoomLists,
                    },
                    {
                        activeIntervalCount: 0,
                        callbackRoomLists: [
                            {
                                [room.roomId]: {
                                    roomId: room.roomId,
                                    roomName: room.roomName,
                                    clientCount: 2,
                                    hasRoomPassword: true,
                                },
                            },
                        ],
                        eventRoomLists: [
                            {
                                [room.roomId]: {
                                    roomId: room.roomId,
                                    roomName: room.roomName,
                                    clientCount: 2,
                                    hasRoomPassword: true,
                                },
                            },
                        ],
                    },
                );
            },
        );
    });

    it('joins rooms and relays connection events', async () => {
        await withCapturedInterval(async ({getActiveIntervalCount}) => {
            await withMockPeerConnection(async () => {
                const room = createNewRoom({
                    roomName: 'Joined Room',
                });
                const clientEvents: unknown[] = [];
                const messages: unknown[] = [];
                const controller = new MultiplayerRoomController<TestMessage>({
                    gameId: 'some id',
                });

                controller.listen(MultiplayerControllerClientStatusEvent, ({detail}) => {
                    clientEvents.push(detail);
                });
                controller.listen(MultiplayerControllerMessageEvent, ({sourceClientId, detail}) => {
                    messages.push({
                        sourceClientId,
                        detail,
                    });
                });
                await controller.initMultiplayer({
                    backendOrigin: 'http://mock.example',
                    multiplayerApiClient: createMockRoomHandlerServerApiClient(),
                });
                controller.startRoomUpdates();
                assert.strictEquals(getActiveIntervalCount(), 1);
                await controller.joinOrCreateRoom(room);

                const actualConnection = controller.currentConnection satisfies
                    | MultiplayerRoomConnection<TestMessage>
                    | undefined;
                assert.isDefined(actualConnection);
                const sourceClientId = createMultiplayerId.client();

                assertWrap.instanceOf(actualConnection, WebrtcMultiplayerController).dispatch(
                    new WebrtcMultiplayerMessageEvent(sourceClientId, {
                        value: 'from peer',
                    }),
                );

                assert.deepEquals(
                    {
                        isConnected: controller.isConnected(),
                        isHost: controller.isHost(),
                        knownErrors: controller.knownErrors,
                        roomId: controller.roomId,
                        staticEvents: Object.keys(MultiplayerRoomController.events).toSorted(),
                        staticKnownErrors: MultiplayerRoomController.knownErrors,
                        clientEvents,
                        messages,
                    },
                    {
                        isConnected: true,
                        isHost: true,
                        knownErrors: MultiplayerRoomController.knownErrors,
                        roomId: room.roomId,
                        staticEvents: [
                            'MultiplayerControllerClientStatusEvent',
                            'MultiplayerControllerConnectionEvent',
                            'MultiplayerControllerMessageEvent',
                            'MultiplayerControllerRoomListEvent',
                        ],
                        staticKnownErrors: controller.knownErrors,
                        clientEvents: [
                            {
                                newHost: controller.getClientId(),
                            },
                        ],
                        messages: [
                            {
                                sourceClientId,
                                detail: {
                                    value: 'from peer',
                                },
                            },
                        ],
                    },
                );

                assert.strictEquals(getActiveIntervalCount(), 0);
                controller.destroy();
            });
        });
    });

    it('joins another room after already connected', async () => {
        await withMockPeerConnection(async () => {
            const firstRoom = createNewRoom({
                roomName: 'First Joined Room',
            });
            const secondRoom = createNewRoom({
                roomName: 'Second Joined Room',
            });
            const controller = new MultiplayerRoomController<TestMessage>({
                gameId: 'room-switch-test',
            });

            await controller.initMultiplayer({
                backendOrigin: 'http://mock.example',
                multiplayerApiClient: createMockRoomHandlerServerApiClient(),
            });
            await controller.joinOrCreateRoom(firstRoom);

            const firstConnection = controller.currentConnection;
            assert.isDefined(firstConnection);

            await controller.joinOrCreateRoom(secondRoom);

            const secondConnection = controller.currentConnection;
            assert.isDefined(secondConnection);
            const firstWebrtcConnection = assertWrap.instanceOf(
                firstConnection,
                WebrtcMultiplayerController,
            );

            assert.deepEquals(
                {
                    firstConnectionDestroyed: firstWebrtcConnection.isDestroyed,
                    isConnected: controller.isConnected(),
                    isHost: controller.isHost(),
                    roomId: controller.roomId,
                    switchedConnection: firstConnection !== secondConnection,
                },
                {
                    firstConnectionDestroyed: true,
                    isConnected: true,
                    isHost: true,
                    roomId: secondRoom.roomId,
                    switchedConnection: true,
                },
            );

            controller.destroy();
        });
    });

    it('keeps the current room when candidate preparation fails', async () => {
        await withMockPeerConnection(async () => {
            const currentRoom = createNewRoom({
                roomName: 'Prepared Current Room',
            });
            const candidateRoom = createNewRoom({
                roomName: 'Failed Candidate Room',
            });
            const controller = new MultiplayerRoomController<TestMessage>({
                gameId: 'room-preparation-failure-test',
                prepareConnection() {
                    if (controller.roomId) {
                        throw new Error('Candidate preparation failed.');
                    }
                },
            });

            await controller.initMultiplayer({
                backendOrigin: 'http://mock.example',
                multiplayerApiClient: createMockRoomHandlerServerApiClient(),
            });
            await controller.joinOrCreateRoom(currentRoom);

            const currentConnection = controller.currentConnection;
            assert.isDefined(currentConnection);
            const currentWebrtcConnection = assertWrap.instanceOf(
                currentConnection,
                WebrtcMultiplayerController,
            );

            await assert.throws(() => controller.joinOrCreateRoom(candidateRoom), {
                matchMessage: 'Candidate preparation failed.',
            });

            assert.deepEquals(
                {
                    currentConnectionDestroyed: currentWebrtcConnection.isDestroyed,
                    roomConnectionState: controller.roomConnectionState,
                    roomId: controller.roomId,
                    sameConnection: controller.currentConnection === currentConnection,
                },
                {
                    currentConnectionDestroyed: false,
                    roomConnectionState: MultiplayerConnectionState.Connected,
                    roomId: currentRoom.roomId,
                    sameConnection: true,
                },
            );

            controller.destroy();
        });
    });

    it('keeps the current room when joining another room fails', async () => {
        await withMockPeerConnection(async () => {
            const currentRoom = createNewRoom({
                roomName: 'Current Room',
            });
            const rejectedRoom = createNewRoom({
                roomName: 'Rejected Switch Room',
            });
            const apiClient = createMockRoomHandlerServerApiClient();
            const controller = new MultiplayerRoomController<TestMessage>({
                gameId: 'failed-room-switch-test',
            });
            const rejectingHost = new MultiplayerRoomController<TestMessage>({
                gameId: 'failed-room-switch-test',
                acceptConnection() {
                    return false;
                },
            });

            await controller.initMultiplayer({
                backendOrigin: 'http://mock.example',
                multiplayerApiClient: apiClient,
            });
            await rejectingHost.initMultiplayer({
                backendOrigin: 'http://mock.example',
                multiplayerApiClient: apiClient,
            });
            await controller.joinOrCreateRoom(currentRoom);
            await rejectingHost.joinOrCreateRoom(rejectedRoom);

            const currentConnection = controller.currentConnection;
            assert.isDefined(currentConnection);
            const currentWebrtcConnection = assertWrap.instanceOf(
                currentConnection,
                WebrtcMultiplayerController,
            );

            await assert.throws(() => controller.joinOrCreateRoom(rejectedRoom), {
                matchMessage: 'Room connection rejected',
            });

            assert.deepEquals(
                {
                    currentConnectionDestroyed: currentWebrtcConnection.isDestroyed,
                    isConnected: controller.isConnected(),
                    roomConnectionState: controller.roomConnectionState,
                    roomId: controller.roomId,
                    sameConnection: controller.currentConnection === currentConnection,
                },
                {
                    currentConnectionDestroyed: false,
                    isConnected: true,
                    roomConnectionState: MultiplayerConnectionState.Connected,
                    roomId: currentRoom.roomId,
                    sameConnection: true,
                },
            );

            controller.destroy();
            rejectingHost.destroy();
        });
    });

    it('reports WebRTC state only when a failed join has a peer connection', async () => {
        await withMockPeerConnection(async () => {
            const room = createNewRoom();
            const params = {
                backendOrigin: 'http://mock.example',
                multiplayerApiClient: createMockRoomHandlerServerApiClient(),
            };
            const host = new MultiplayerRoomController({
                gameId: 'test',
            });
            const member = new MultiplayerRoomController({
                gameId: 'test',
            });
            const originalTimeout = {
                ...connectionOpenTimeout,
            };
            const originalOffer = FakePeerConnection.prototype.createOffer;
            try {
                await host.initMultiplayer(params);
                await member.initMultiplayer(params);
                await host.joinOrCreateRoom(room);
                Object.assign(connectionOpenTimeout, {
                    seconds: 0.3,
                });
                await assert.throws(() => member.joinOrCreateRoom(room), {
                    matchMessage: 'WebRTC connection to the room host did not open',
                });
                FakePeerConnection.prototype.createOffer = () => {
                    return Promise.reject(new Error('Offer failed.'));
                };
                await assert.throws(() => member.joinOrCreateRoom(room), {
                    matchMessage: /^Offer failed\.$/,
                });
            } finally {
                FakePeerConnection.prototype.createOffer = originalOffer;
                Object.assign(connectionOpenTimeout, originalTimeout);
                host.destroy();
                member.destroy();
            }
        });
    });

    it('joins an existing room as a member', async () => {
        await withMockPeerConnection(async () => {
            const room = createNewRoom({
                roomName: 'Member Room',
            });
            const apiClient = createMockRoomHandlerServerApiClient();
            const acceptConnection = (() => {
                return undefined;
            }) satisfies () => undefined as unknown as NonNullable<
                MultiplayerRoomControllerParams<TestMessage>['acceptConnection']
            >;
            const host = new MultiplayerRoomController<TestMessage>({
                gameId: 'some id',
                acceptConnection,
            });
            const member = new MultiplayerRoomController<TestMessage>({
                gameId: 'some id',
            });

            await host.initMultiplayer({
                backendOrigin: 'http://mock.example',
                multiplayerApiClient: apiClient,
            });
            await member.initMultiplayer({
                backendOrigin: 'http://mock.example',
                multiplayerApiClient: apiClient,
            });
            await host.joinOrCreateRoom(room);
            await member.joinOrCreateRoom(room);

            const memberClientId = member.getClientId();
            const hostClientId = host.getClientId();
            assert.isDefined(memberClientId);
            assert.isDefined(hostClientId);

            assert.deepEquals(
                {
                    allClientIds: member.getAllClientIds().toSorted(),
                    isConnected: member.isConnected(),
                    isHost: member.isHost(),
                    roomId: member.roomId,
                },
                {
                    allClientIds: [
                        memberClientId,
                        hostClientId,
                    ].toSorted(),
                    isConnected: true,
                    isHost: false,
                    roomId: room.roomId,
                },
            );

            host.destroy();
            member.destroy();
        });
    });

    it('rejects rooms and remembers rejected room ids', async () => {
        await withMockPeerConnection(async () => {
            const room = createNewRoom({
                roomName: 'Rejected Room',
            });
            const apiClient = createMockRoomHandlerServerApiClient();
            const host = new MultiplayerRoomController<TestMessage>({
                gameId: 'some id',
                acceptConnection() {
                    return false;
                },
            });
            const member = new MultiplayerRoomController<TestMessage>({
                gameId: 'some id',
            });

            await host.initMultiplayer({
                backendOrigin: 'http://mock.example',
                multiplayerApiClient: apiClient,
            });
            await member.initMultiplayer({
                backendOrigin: 'http://mock.example',
                multiplayerApiClient: apiClient,
            });
            await host.joinOrCreateRoom(room);

            await assert.throws(() => member.joinOrCreateRoom(room), {
                matchMessage: 'Room connection rejected',
            });
            await assert.throws(() => member.joinOrCreateRoom(room), {
                matchMessage: 'Room connection rejected',
            });

            assert.deepEquals(
                {
                    currentConnection: member.currentConnection,
                    roomId: member.roomId,
                    roomError: {
                        name:
                            member.roomConnectionState instanceof Error
                                ? member.roomConnectionState.name
                                : undefined,
                        room:
                            member.roomConnectionState instanceof
                            MultiplayerRoomController.knownErrors.RoomRejectionError
                                ? member.roomConnectionState.room
                                : undefined,
                    },
                },
                {
                    currentConnection: undefined,
                    roomId: undefined,
                    roomError: {
                        name: 'RoomRejectionError',
                        room: {
                            roomId: room.roomId,
                            roomName: room.roomName,
                        },
                    },
                },
            );

            host.destroy();
            await member.initMultiplayer({
                backendOrigin: 'http://mock.example',
                multiplayerApiClient: createMockRoomHandlerServerApiClient(),
            });
            await member.joinOrCreateRoom(room);
            assert.isTrue(member.isHost());
            member.destroy();
        });
    });

    it('throws for invalid controller lifecycle calls and failed health checks', async () => {
        const controller = new MultiplayerRoomController<TestMessage>({
            gameId: 'some id',
        });
        const fakeConnection = createFakeConnection();

        controller.currentConnection = fakeConnection;

        await assert.throws(() => {
            return controller.initMultiplayer({
                backendOrigin: 'http://mock.example',
                multiplayerApiClient: createMockRoomHandlerServerApiClient(),
            });
        });
        await assert.throws(() => controller.joinOrCreateRoom(createNewRoom()));

        controller.currentConnection = undefined;
        await assert.throws(() => controller.joinOrCreateRoom(createNewRoom()));

        const failingApiClient = {
            baseUrl: 'http://mock.example',
            fetch() {
                return {
                    GET() {
                        return Promise.resolve({});
                    },
                };
            },
        } satisfies Record<string, unknown> as unknown as MultiplayerApiClient;

        await assert.throws(
            () => {
                return controller.initMultiplayer({
                    backendOrigin: 'http://mock.example',
                    multiplayerApiClient: failingApiClient,
                });
            },
            {
                matchMessage: 'Failed to find multiplayer API',
            },
        );
    });

    it('creates API clients with default and scanned origins', async () => {
        const defaultClient = await createMultiplayerApiClient({
            portScanOptions: false,
        });
        const scanSignals: unknown[] = [];
        const scannedClient = await createMultiplayerApiClient({
            backendOrigin: 'http://localhost:1234',
            timeout: {
                seconds: 5,
            },
            portScanOptions: {
                fetchOverride(url, requestInit) {
                    scanSignals.push(requestInit.signal);

                    return Promise.resolve(
                        new Response(undefined, {
                            headers: {
                                'rest-vir-api': 'multiplayer-api',
                            },
                            status: 200,
                        }),
                    );
                },
            },
        });
        const noPortScannedClient = await createMultiplayerApiClient({
            backendOrigin: 'http://localhost',
            portScanOptions: true,
        });

        assert.deepEquals(
            {
                defaultBaseUrl: defaultClient.baseUrl,
                noPortScannedBaseUrl: noPortScannedClient.baseUrl,
                scannedBaseUrl: scannedClient.baseUrl,
                scanSignalsAreAbortSignals: scanSignals.map(
                    (signal) => signal instanceof AbortSignal,
                ),
            },
            {
                defaultBaseUrl: 'http://localhost:9348',
                noPortScannedBaseUrl: 'http://localhost',
                scannedBaseUrl: 'http://localhost:1234',
                scanSignalsAreAbortSignals: [
                    true,
                ],
            },
        );
    });

    it('skips a different game even when both ports serve the multiplayer API', async () => {
        const client = await createMultiplayerApiClient({
            backendOrigin: 'http://localhost:1234',
            gameId: 'mine',
            portScanOptions: {
                fetchOverride(url) {
                    return Promise.resolve(
                        new Response(undefined, {
                            headers: {
                                'rest-vir-api': 'multiplayer-api',
                                [multiplayerGameIdHeader]: url.includes(':1234/')
                                    ? 'other'
                                    : 'mine',
                            },
                        }),
                    );
                },
            },
        });
        assert.strictEquals(client.baseUrl, 'http://localhost:1235');
    });

    it('rejects a live server that is not a multiplayer server', async () => {
        await assert.throws(
            () => {
                return createMultiplayerApiClient({
                    /** The test runner's own server. */
                    backendOrigin: globalThis.location.origin,
                    gameId: 'mine',
                    portScanOptions: {
                        maxScanDistance: 0,
                        timeout: {
                            seconds: 1,
                        },
                    },
                });
            },
            {
                matchMessage: 'Cannot find dev origin',
            },
        );
    });

    it('handles failure to connect to a room with port scanning', async () => {
        let externalState: undefined | ApiAndRoomConnectionState;

        const controller = new MultiplayerRoomController({
            gameId: 'some id',
        });

        controller.listen(MultiplayerControllerConnectionEvent, (event) => {
            externalState = event.detail;
        });
        await assert.throws(
            () => {
                return controller.initMultiplayer({
                    backendOrigin: 'http://localhost:0',
                    portScanOptions: {
                        timeout: {
                            seconds: 5,
                        },
                    },
                });
            },
            {
                matchMessage: 'Cannot find dev origin',
            },
        );

        assert.instanceOf(externalState?.api, Error);
    });
    it('handles failure to connect to a room', async () => {
        let externalState: undefined | ApiAndRoomConnectionState;

        const controller = new MultiplayerRoomController({
            gameId: 'some id',
        });
        controller.listen(MultiplayerControllerConnectionEvent, (event) => {
            externalState = event.detail;
        });
        await assert.throws(() => {
            return controller.initMultiplayer({
                backendOrigin: 'http://localhost:0',
            });
        });

        assert.instanceOf(externalState?.api, Error);
    });
});
