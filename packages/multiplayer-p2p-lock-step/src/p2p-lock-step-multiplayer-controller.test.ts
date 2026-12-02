import {
    type ClientId,
    createMockRoomHandlerServerApiClient,
    createMultiplayerId,
    createNewRoom,
    MultiplayerConnectionState,
    MultiplayerControllerClientStatusEvent,
    MultiplayerControllerConnectionEvent,
    MultiplayerControllerMessageEvent,
    MultiplayerControllerRoomListEvent,
    type MultiplayerRoomConnection,
    multiplayerRoomsEndpoint,
} from '@antha/multiplayer-core';
import {assert, assertWrap, waitUntil} from '@augment-vir/assert';
import {
    createArray,
    type JsonCompatibleValue,
    type MaybePromise,
    type PartialWithUndefined,
    wait,
} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {type AnyDuration} from 'date-vir';
import {
    MultiplayerControllerDesyncEvent,
    MultiplayerControllerFrameEvent,
    MultiplayerControllerStateSyncEvent,
    type MultiplayerDesync,
    type MultiplayerFramePacket,
    type P2pLockStepMessage,
    P2pLockStepMessageType,
    P2pLockStepMultiplayerController,
} from './p2p-lock-step-multiplayer-controller.js';

class MockP2pLockStepMultiplayerController extends P2pLockStepMultiplayerController<string> {
    public forceUndefinedClientIdForTest = false;

    public override getClientId() {
        return this.forceUndefinedClientIdForTest ? undefined : super.getClientId();
    }

    public setRoomConnectionForTest(
        roomConnection: MultiplayerRoomConnection<P2pLockStepMessage<string>> | undefined,
    ) {
        this.roomConnection = roomConnection;
    }

    public attachRoomConnectionForTest(
        roomConnection: MultiplayerRoomConnection<P2pLockStepMessage<string>>,
        hostTimeout: AnyDuration,
    ) {
        this.hostTimeout = hostTimeout;
        this.attachMultiplayerRoomConnection(roomConnection);
    }

    public setFrameMsForTest(frameMs: number) {
        this.frameMs = frameMs;
    }

    /** Stops animation frames from running the clocks, so tests can run them at chosen times. */
    public hasManualClocksForTest = false;

    protected override scheduleClocks() {
        if (!this.hasManualClocksForTest) {
            super.scheduleClocks();
        }
    }

    public runClocksForTest(now: number) {
        this.runClocks(now);
    }

    public getNextFrameTimeForTest() {
        return this.frameClock?.nextFrameTime;
    }

    public setFrameTickReadyForTest(frameTickReady: boolean) {
        this.frameTickReady = frameTickReady;
    }

    public calculateFpsForTest() {
        this.calculateFps();
    }

    public setLastFpsCalculationForTest(
        lastFpsCalculation: Readonly<{timestamp: number; frameCount: number}>,
    ) {
        this.lastFpsCalculation = lastFpsCalculation;
    }

    public get roomConnectionForTest() {
        return this.roomConnection;
    }

    public get localClientIdForTest() {
        return this.localClientId;
    }
}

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

function createController({
    acceptConnection,
    bufferedFrameCount = 0,
    debugMultiplayer = false,
    desyncCheckInterval,
    enableStateSync,
    gameId = 'lock-step-test',
    resyncOnDesync,
}: Readonly<
    {
        acceptConnection?: ((connectingClientId: ClientId) => MaybePromise<boolean>) | undefined;
    } & PartialWithUndefined<{
        bufferedFrameCount: number;
        debugMultiplayer: boolean;
        desyncCheckInterval: AnyDuration;
        enableStateSync: boolean;
        gameId: string;
        resyncOnDesync: boolean;
    }>
> = {}) {
    return new MockP2pLockStepMultiplayerController({
        gameId,
        bufferedFrameCount,
        debugMultiplayer,
        desyncCheckInterval,
        enableStateSync,
        resyncOnDesync,
        ...(acceptConnection && {
            acceptConnection,
        }),
        frameDuration: {
            milliseconds: 1,
        },
    });
}

function createFakeConnection({
    connected = true,
    connectedClientIds,
    host = true,
}: Readonly<{
    connected?: boolean | undefined;
    connectedClientIds?: ReadonlyArray<ClientId> | undefined;
    host?: boolean | undefined;
}> = {}): MultiplayerRoomConnection<P2pLockStepMessage<string>> & {
    setHost: (isHost: boolean) => void;
    droppedHostCount: () => number;
    sentMessages: ReadonlyArray<P2pLockStepMessage<string>>;
    onlyOneClientMessages: ReadonlyArray<{
        clientId: ClientId;
        message: P2pLockStepMessage<string>;
    }>;
} {
    const clientId = createMultiplayerId.client();
    const sentMessages: P2pLockStepMessage<string>[] = [];
    const onlyOneClientMessages: {
        clientId: ClientId;
        message: P2pLockStepMessage<string>;
    }[] = [];
    let isHost = host;
    let droppedHostCount = 0;

    return {
        clientId,
        setHost(nextIsHost) {
            isHost = nextIsHost;
        },
        sentMessages,
        onlyOneClientMessages,
        destroy() {},
        dropHost() {
            droppedHostCount++;
        },
        droppedHostCount() {
            return droppedHostCount;
        },
        getAllClientIds() {
            return [
                this.clientId,
                ...(connectedClientIds || []),
            ];
        },
        getConnectedClientIds() {
            return connected ? [...(connectedClientIds || [this.clientId])] : [];
        },
        isConnected() {
            return connected;
        },
        isHost() {
            return isHost;
        },
        sendMessage(message) {
            sentMessages.push(message);
        },
        sendToOnlyOneClient(clientId, message) {
            onlyOneClientMessages.push({
                clientId,
                message,
            });
        },
    };
}

function createActionsMessage({
    actions,
    sourceClientId = createMultiplayerId.client(),
}: Readonly<{
    actions: string[];
    sourceClientId?: ClientId | undefined;
}>): P2pLockStepMessage<string> {
    return {
        actions,
        sourceClientId,
        type: P2pLockStepMessageType.Actions,
    };
}

function createFrameMessage(
    actions: ReadonlyArray<MultiplayerFramePacket<string>>,
): P2pLockStepMessage<string> {
    return {
        packets: [
            ...actions,
        ],
        type: P2pLockStepMessageType.Frame,
    };
}

describe(P2pLockStepMultiplayerController.name, () => {
    it('runs singleplayer p2p-lock-step frames', async () => {
        const state: {
            frames: ReadonlyArray<ReadonlyArray<MultiplayerFramePacket<string>>>;
        } = {
            frames: [],
        };
        const controller = new P2pLockStepMultiplayerController<string>({
            frameDuration: {
                milliseconds: 1,
            },
            gameId: 'singleplayer-test',
        });

        controller.listen(MultiplayerControllerFrameEvent, ({detail}) => {
            if (detail.packets.length) {
                state.frames = [
                    ...state.frames,
                    detail.packets,
                ];
            }
        });

        controller.startSingleplayer();
        const clientId = assertWrap.isDefined(controller.getClientId());
        assert.isLengthExactly(controller.getAllClientIds(), 1);
        controller.act('one');
        await waitUntil.isLengthExactly(1, () => state.frames);
        controller.act([
            'two',
            'three',
        ]);
        await waitUntil.isLengthExactly(2, () => state.frames);

        assert.deepEquals(state.frames, [
            [
                {
                    sourceClientId: clientId,
                    packet: 'one',
                },
            ],
            [
                {
                    sourceClientId: clientId,
                    packet: 'two',
                },
                {
                    sourceClientId: clientId,
                    packet: 'three',
                },
            ],
        ]);
        controller.destroy();
    });

    it('exposes connection state and guards invalid lifecycle calls', () => {
        const controller = createController();

        assert.deepEquals(
            {
                allClientIds: controller.getAllClientIds(),
                apiConnectionState: controller.apiConnectionState,
                clientId: controller.getClientId(),
                connectedClientIds: controller.getConnectedClientIds(),
                currentConnection: controller.currentConnection,
                fps: controller.getFps(),
                isConnected: controller.isConnected(),
                isHost: controller.isHost(),
                knownErrors: controller.knownErrors,
                multiplayerApiClient: controller.multiplayerApiClient,
                roomConnectionState: controller.roomConnectionState,
                roomId: controller.roomId,
                staticEvents: Object.keys(P2pLockStepMultiplayerController.events).toSorted(),
                staticKnownErrors: P2pLockStepMultiplayerController.knownErrors,
            },
            {
                allClientIds: [],
                apiConnectionState: MultiplayerConnectionState.Disconnected,
                clientId: undefined,
                connectedClientIds: [],
                currentConnection: undefined,
                fps: 0,
                isConnected: false,
                isHost: false,
                knownErrors: P2pLockStepMultiplayerController.knownErrors,
                multiplayerApiClient: undefined,
                roomConnectionState: MultiplayerConnectionState.Disconnected,
                roomId: undefined,
                staticEvents: [
                    'MultiplayerControllerDesyncEvent',
                    'MultiplayerControllerFrameEvent',
                    'MultiplayerControllerStateSyncEvent',
                ],
                staticKnownErrors: controller.knownErrors,
            },
        );

        controller.startRoomUpdates();
        controller.stopRoomUpdates();

        assert.throws(() => controller.act('before-connect'));

        controller.startSingleplayer();

        assert.throws(() => controller.startSingleplayer(), {
            matchMessage: 'Cannot start singleplayer with a connection already present.',
        });
        controller.leaveRoom();
        controller.leaveRoom();
        controller.destroy();

        assert.isFalse(controller.isConnected());
    });

    it('opens an ongoing singleplayer game to multiplayer', async () => {
        await withMockPeerConnection(async () => {
            const room = createNewRoom({
                roomName: 'Opened Lock Step Room',
            });
            const apiClient = createMockRoomHandlerServerApiClient();
            const controller = createController({
                gameId: 'opened-lock-step-test',
            });
            const state: {
                frames: ReadonlyArray<ReadonlyArray<MultiplayerFramePacket<string>>>;
            } = {
                frames: [],
            };

            controller.listen(MultiplayerControllerFrameEvent, ({detail}) => {
                if (detail.packets.length) {
                    state.frames = [
                        ...state.frames,
                        detail.packets,
                    ];
                }
            });

            controller.startSingleplayer();
            const singleplayerClientId = assertWrap.isDefined(controller.getClientId());
            controller.act('before-opening');
            await wait({
                milliseconds: 5,
            });

            const roomsBeforeOpening = await apiClient.fetch(multiplayerRoomsEndpoint).GET({
                searchParams: {
                    gameId: ['opened-lock-step-test'],
                },
            });
            assert.isDefined(roomsBeforeOpening.Ok);

            await controller.initMultiplayer({
                backendOrigin: 'http://mock.example',
                multiplayerApiClient: apiClient,
            });

            const roomsBeforeJoining = await apiClient.fetch(multiplayerRoomsEndpoint).GET({
                searchParams: {
                    gameId: ['opened-lock-step-test'],
                },
            });
            assert.isDefined(roomsBeforeJoining.Ok);
            await controller.joinOrCreateRoom(room);

            const roomsAfterOpening = await apiClient.fetch(multiplayerRoomsEndpoint).GET({
                searchParams: {
                    gameId: ['opened-lock-step-test'],
                },
            });
            assert.isDefined(roomsAfterOpening.Ok);

            assert.deepEquals(
                {
                    clientId: controller.getClientId(),
                    frames: state.frames,
                    isHost: controller.isHost(),
                    roomBeforeOpening: roomsBeforeOpening.Ok.responseData,
                    roomBeforeJoining: roomsBeforeJoining.Ok.responseData,
                    roomAfterOpening: roomsAfterOpening.Ok.responseData,
                },
                {
                    clientId: singleplayerClientId,
                    frames: [
                        [
                            {
                                packet: 'before-opening',
                                sourceClientId: singleplayerClientId,
                            },
                        ],
                    ],
                    isHost: true,
                    roomBeforeOpening: {},
                    roomBeforeJoining: {},
                    roomAfterOpening: {
                        [room.roomId]: {
                            clientCount: 1,
                            hasRoomPassword: false,
                            roomId: room.roomId,
                            roomName: room.roomName,
                        },
                    },
                },
            );

            controller.destroy();
        });
    });

    it('forwards room controller events and host actions', () => {
        const controller = createController();
        const memberClientId = createMultiplayerId.client();
        const fakeConnection = createFakeConnection({
            connectedClientIds: [
                memberClientId,
            ],
        });
        const room = createNewRoom({
            roomName: 'Room Name',
        });
        const state: {
            clientEvents: unknown[];
            connectionEvents: unknown[];
            frames: ReadonlyArray<ReadonlyArray<MultiplayerFramePacket<string>>>;
            roomListEvents: unknown[];
        } = {
            clientEvents: [],
            connectionEvents: [],
            frames: [],
            roomListEvents: [],
        };

        controller.listen(MultiplayerControllerClientStatusEvent, ({detail}) => {
            state.clientEvents.push(detail);
        });
        controller.listen(MultiplayerControllerConnectionEvent, ({detail}) => {
            state.connectionEvents.push(detail);
        });
        controller.listen(MultiplayerControllerFrameEvent, ({detail}) => {
            state.frames = [
                ...state.frames,
                detail.packets,
            ];
        });
        controller.listen(MultiplayerControllerRoomListEvent, ({detail}) => {
            state.roomListEvents.push(detail);
        });

        controller.setRoomConnectionForTest(fakeConnection);
        assert.strictEquals(controller.clientId, fakeConnection.clientId);
        controller.roomController.dispatch(
            new MultiplayerControllerRoomListEvent({
                detail: {
                    [room.roomId]: {
                        clientCount: 1,
                        hasRoomPassword: false,
                        roomId: room.roomId,
                        roomName: room.roomName,
                    },
                },
            }),
        );
        controller.roomController.dispatch(
            new MultiplayerControllerConnectionEvent({
                detail: {
                    api: MultiplayerConnectionState.Connected,
                    room: MultiplayerConnectionState.Connected,
                },
            }),
        );
        controller.roomController.dispatch(
            new MultiplayerControllerClientStatusEvent({
                detail: {
                    newMember: memberClientId,
                },
            }),
        );
        controller.act('host-action');
        controller.setFrameTickReadyForTest(true);
        controller.roomController.dispatch(
            new MultiplayerControllerMessageEvent(
                memberClientId,
                createActionsMessage({
                    actions: [
                        'member-action',
                    ],
                    sourceClientId: memberClientId,
                }),
            ),
        );
        controller.roomController.dispatch(
            new MultiplayerControllerMessageEvent(
                memberClientId,
                createActionsMessage({
                    actions: [
                        'ignored-action',
                    ],
                    sourceClientId: memberClientId,
                }),
            ),
        );
        controller.setRoomConnectionForTest(undefined);
        controller.roomController.dispatch(
            new MultiplayerControllerMessageEvent(
                memberClientId,
                createActionsMessage({
                    actions: [
                        'missing-connection-action',
                    ],
                    sourceClientId: memberClientId,
                }),
            ),
        );

        assert.deepEquals(
            {
                clientEvents: state.clientEvents,
                connectionEvents: state.connectionEvents,
                frames: state.frames,
                onlyOneClientMessages: fakeConnection.onlyOneClientMessages,
                roomListEvents: state.roomListEvents,
                sentMessages: fakeConnection.sentMessages,
            },
            {
                clientEvents: [
                    {
                        newMember: memberClientId,
                    },
                ],
                connectionEvents: [
                    {
                        api: MultiplayerConnectionState.Connected,
                        room: MultiplayerConnectionState.Connected,
                    },
                ],
                frames: [
                    [
                        {
                            sourceClientId: fakeConnection.clientId,
                            packet: 'host-action',
                        },
                        {
                            sourceClientId: memberClientId,
                            packet: 'member-action',
                        },
                    ],
                ],
                onlyOneClientMessages: [
                    {
                        clientId: memberClientId,
                        message: {
                            packets: [],
                            isSynchronizationFrame: true,
                            type: P2pLockStepMessageType.Frame,
                        },
                    },
                ],
                roomListEvents: [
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
                        packets: [
                            {
                                sourceClientId: fakeConnection.clientId,
                                packet: 'host-action',
                            },
                            {
                                sourceClientId: memberClientId,
                                packet: 'member-action',
                            },
                        ],
                        type: P2pLockStepMessageType.Frame,
                    },
                ],
            },
        );
    });

    it('sends member actions after receiving frames', () => {
        const controller = createController();
        const fakeConnection = createFakeConnection({
            host: false,
        });
        const hostClientId = createMultiplayerId.client();
        const state: {
            frames: ReadonlyArray<ReadonlyArray<MultiplayerFramePacket<string>>>;
        } = {
            frames: [],
        };

        controller.listen(MultiplayerControllerFrameEvent, ({detail}) => {
            state.frames = [
                ...state.frames,
                detail.packets,
            ];
        });

        controller.setRoomConnectionForTest(fakeConnection);
        controller.act([
            'member-one',
            'member-two',
        ]);
        controller.roomController.dispatch(
            new MultiplayerControllerMessageEvent(
                hostClientId,
                createFrameMessage([
                    {
                        sourceClientId: hostClientId,
                        packet: 'host-frame',
                    },
                ]),
            ),
        );
        controller.roomController.dispatch(
            new MultiplayerControllerMessageEvent(
                hostClientId,
                createActionsMessage({
                    actions: [
                        'ignored-member-input',
                    ],
                    sourceClientId: hostClientId,
                }),
            ),
        );

        assert.deepEquals(
            {
                frames: state.frames,
                sentMessages: fakeConnection.sentMessages,
            },
            {
                frames: [
                    [
                        {
                            sourceClientId: hostClientId,
                            packet: 'host-frame',
                        },
                    ],
                ],
                sentMessages: [
                    {
                        actions: [
                            'member-one',
                            'member-two',
                        ],
                        sourceClientId: fakeConnection.clientId,
                        type: P2pLockStepMessageType.Actions,
                    },
                ],
            },
        );
    });

    it('drops the host once it stops sending frames', async () => {
        const controller = createController();
        const fakeConnection = createFakeConnection({
            host: false,
        });
        const hostClientId = createMultiplayerId.client();

        controller.attachRoomConnectionForTest(fakeConnection, {
            milliseconds: 1500,
        });
        const frameIntervalId = globalThis.setInterval(() => {
            controller.roomController.dispatch(
                new MultiplayerControllerMessageEvent(hostClientId, createFrameMessage([])),
            );
        }, 100);
        await wait({
            milliseconds: 2500,
        });
        const droppedWhileSendingFrames = fakeConnection.droppedHostCount();
        globalThis.clearInterval(frameIntervalId);

        await waitUntil.isTruthy(() => fakeConnection.droppedHostCount(), {
            timeout: {
                seconds: 5,
            },
        });
        controller.destroy();

        assert.strictEquals(droppedWhileSendingFrames, 0);
    });

    it('sends reported host state hashes with the next frame without holding frames', () => {
        const controller = createController({
            desyncCheckInterval: {
                milliseconds: 2,
            },
        });
        const memberClientId = createMultiplayerId.client();
        const fakeConnection = createFakeConnection({
            connectedClientIds: [
                memberClientId,
            ],
        });
        const frameEvents: MultiplayerControllerFrameEvent<string>[] = [];

        controller.listen(MultiplayerControllerFrameEvent, (event) => {
            frameEvents.push(event);
        });
        controller.setFrameMsForTest(0);
        controller.setRoomConnectionForTest(fakeConnection);
        controller.roomController.dispatch(
            new MultiplayerControllerMessageEvent(
                memberClientId,
                createActionsMessage({
                    actions: [],
                    sourceClientId: memberClientId,
                }),
            ),
        );
        controller.runFrame();
        controller.runFrame();
        controller.reportStateHash({
            frameEvent: assertWrap.isDefined(frameEvents[1]),
            stateHash: 7,
        });
        controller.runFrame();
        controller.runFrame();
        controller.runFrame();
        /** Stale: a newer check frame has already been sent. */
        controller.reportStateHash({
            frameEvent: assertWrap.isDefined(frameEvents[3]),
            stateHash: 9,
        });
        controller.runFrame();

        assert.deepEquals(fakeConnection.sentMessages, [
            {
                packets: [],
                type: P2pLockStepMessageType.Frame,
            },
            {
                packets: [],
                shouldReportNextFrameHash: true,
                type: P2pLockStepMessageType.Frame,
            },
            {
                packets: [],
                type: P2pLockStepMessageType.Frame,
            },
            {
                packets: [],
                shouldReportNextFrameHash: true,
                stateHash: 7,
                type: P2pLockStepMessageType.Frame,
            },
            {
                packets: [],
                type: P2pLockStepMessageType.Frame,
            },
            {
                packets: [],
                shouldReportNextFrameHash: true,
                type: P2pLockStepMessageType.Frame,
            },
            {
                packets: [],
                type: P2pLockStepMessageType.Frame,
            },
        ]);
        controller.destroy();
    });

    it('compares host state hashes against reported client hashes and emits desyncs', () => {
        const controller = createController();
        const fakeConnection = createFakeConnection({
            host: false,
        });
        const frameEvents: MultiplayerControllerFrameEvent<string>[] = [];
        const desyncs: MultiplayerDesync[] = [];

        controller.listen(MultiplayerControllerFrameEvent, (event) => {
            frameEvents.push(event);
        });
        controller.listen(MultiplayerControllerDesyncEvent, (event) => {
            desyncs.push(event.detail);
        });
        controller.setRoomConnectionForTest(fakeConnection);

        function receiveFrame(
            frameMessage: PartialWithUndefined<{
                shouldReportNextFrameHash: boolean;
                stateHash: number;
            }>,
        ) {
            controller.roomController.dispatch(
                new MultiplayerControllerMessageEvent<P2pLockStepMessage<string>>(
                    createMultiplayerId.client(),
                    {
                        ...frameMessage,
                        packets: [],
                        type: P2pLockStepMessageType.Frame,
                    },
                ),
            );
            return assertWrap.isDefined(frameEvents.at(-1));
        }

        const checkFrameEvent = receiveFrame({
            shouldReportNextFrameHash: true,
        });
        controller.checkStateHash(checkFrameEvent);
        controller.reportStateHash({
            frameEvent: checkFrameEvent,
            stateHash: 5,
        });
        controller.checkStateHash(
            receiveFrame({
                stateHash: 5,
            }),
        );
        controller.checkStateHash(
            receiveFrame({
                stateHash: 6,
            }),
        );

        assert.deepEquals(
            {
                desyncs,
                shouldReportNextFrameHashFlags: frameEvents.map((event) => {
                    return event.detail.shouldReportNextFrameHash;
                }),
            },
            {
                desyncs: [
                    {
                        hostStateHash: 6,
                        localStateHash: 5,
                    },
                ],
                shouldReportNextFrameHashFlags: [
                    true,
                    undefined,
                    undefined,
                ],
            },
        );
        controller.destroy();
    });

    it('pauses host frames until the state sync for a new member is sent to every client', () => {
        const controller = createController({
            enableStateSync: true,
        });
        const memberClientId = createMultiplayerId.client();
        const fakeConnection = createFakeConnection({
            connectedClientIds: [
                memberClientId,
            ],
        });
        const shouldSendStateSyncFlags: Array<boolean | undefined> = [];

        controller.listen(MultiplayerControllerFrameEvent, (event) => {
            shouldSendStateSyncFlags.push(event.detail.shouldSendStateSync);
        });
        controller.setFrameMsForTest(0);
        controller.setRoomConnectionForTest(fakeConnection);
        controller.roomController.dispatch(
            new MultiplayerControllerMessageEvent(
                memberClientId,
                createActionsMessage({
                    actions: [],
                    sourceClientId: memberClientId,
                }),
            ),
        );
        controller.roomController.dispatch(
            new MultiplayerControllerClientStatusEvent({
                detail: {
                    newMember: memberClientId,
                },
            }),
        );
        controller.runFrame();
        /** Paused: the state sync hasn't been sent yet. */
        controller.runFrame();
        const sentFramesWhilePaused = fakeConnection.sentMessages.length;
        controller.countAppliedFrame();
        controller.countAppliedFrame();
        controller.sendStateSync({
            count: 3,
        });

        assert.deepEquals(
            {
                messagesAfterPause: fakeConnection.sentMessages.slice(sentFramesWhilePaused),
                onlyOneClientMessages: fakeConnection.onlyOneClientMessages,
                sentFramesWhilePaused,
                shouldSendStateSyncFlags,
            },
            {
                messagesAfterPause: [
                    {
                        frameCount: 2,
                        isSynchronizationFrame: true,
                        packets: [],
                        stateSync: {
                            count: 3,
                        },
                        type: P2pLockStepMessageType.Frame,
                    },
                    {
                        packets: [],
                        type: P2pLockStepMessageType.Frame,
                    },
                ],
                onlyOneClientMessages: [],
                sentFramesWhilePaused: 2,
                shouldSendStateSyncFlags: [
                    undefined,
                    true,
                    undefined,
                ],
            },
        );
        controller.destroy();
    });

    it('requests a state sync on desync and ignores hashes until it is loaded', () => {
        const controller = createController({
            enableStateSync: true,
            resyncOnDesync: true,
        });
        const fakeConnection = createFakeConnection({
            host: false,
        });
        const frameEvents: MultiplayerControllerFrameEvent<string>[] = [];
        const stateSyncs: JsonCompatibleValue[] = [];
        let desyncCount = 0;

        controller.listen(MultiplayerControllerFrameEvent, (event) => {
            frameEvents.push(event);
        });
        controller.listen(MultiplayerControllerStateSyncEvent, (event) => {
            stateSyncs.push(event.detail.stateSync);
        });
        controller.listen(MultiplayerControllerDesyncEvent, () => {
            desyncCount++;
        });
        controller.setRoomConnectionForTest(fakeConnection);

        function receiveFrame(
            frameMessage: PartialWithUndefined<{
                frameCount: number;
                isSynchronizationFrame: boolean;
                shouldReportNextFrameHash: boolean;
                stateHash: number;
                stateSync: JsonCompatibleValue;
            }>,
        ) {
            controller.roomController.dispatch(
                new MultiplayerControllerMessageEvent<P2pLockStepMessage<string>>(
                    createMultiplayerId.client(),
                    {
                        ...frameMessage,
                        packets: [],
                        type: P2pLockStepMessageType.Frame,
                    },
                ),
            );
            return frameEvents.at(-1);
        }

        const checkFrameEvent = assertWrap.isDefined(
            receiveFrame({
                shouldReportNextFrameHash: true,
            }),
        );
        controller.reportStateHash({
            frameEvent: checkFrameEvent,
            stateHash: 5,
        });
        controller.checkStateHash(
            assertWrap.isDefined(
                receiveFrame({
                    stateHash: 6,
                }),
            ),
        );
        const isAwaitingAfterDesync = controller.awaitingStateSync;
        /** Ignored because a state sync request is already pending. */
        controller.requestStateSync();
        /** Ignored while waiting for the host's state. */
        controller.reportStateHash({
            frameEvent: checkFrameEvent,
            stateHash: 8,
        });
        controller.checkStateHash(
            assertWrap.isDefined(
                receiveFrame({
                    stateHash: 7,
                }),
            ),
        );
        controller.countAppliedFrame();
        receiveFrame({
            frameCount: 42,
            isSynchronizationFrame: true,
            stateSync: 'host state',
        });
        controller.finishStateSync();

        assert.deepEquals(
            {
                frameCount: controller.frameCount,
                desyncCount,
                isAwaitingAfterDesync,
                isAwaitingAfterSync: controller.awaitingStateSync,
                stateSyncRequests: fakeConnection.sentMessages.filter((message) => {
                    return message.type === P2pLockStepMessageType.StateSyncRequest;
                }),
                stateSyncs,
            },
            {
                frameCount: 42,
                desyncCount: 1,
                isAwaitingAfterDesync: true,
                isAwaitingAfterSync: false,
                stateSyncRequests: [
                    {
                        type: P2pLockStepMessageType.StateSyncRequest,
                    },
                ],
                stateSyncs: [
                    'host state',
                ],
            },
        );
        controller.destroy();
    });

    it('queues a state sync when a member requests one', () => {
        const controller = createController({
            enableStateSync: true,
        });
        const memberClientId = createMultiplayerId.client();
        const fakeConnection = createFakeConnection({
            connectedClientIds: [
                memberClientId,
            ],
        });
        const shouldSendStateSyncFlags: Array<boolean | undefined> = [];

        controller.listen(MultiplayerControllerFrameEvent, (event) => {
            shouldSendStateSyncFlags.push(event.detail.shouldSendStateSync);
        });
        controller.setFrameMsForTest(0);
        controller.setRoomConnectionForTest(fakeConnection);
        controller.roomController.dispatch(
            new MultiplayerControllerMessageEvent(
                memberClientId,
                createActionsMessage({
                    actions: [],
                    sourceClientId: memberClientId,
                }),
            ),
        );
        controller.roomController.dispatch(
            new MultiplayerControllerMessageEvent<P2pLockStepMessage<string>>(memberClientId, {
                type: P2pLockStepMessageType.StateSyncRequest,
            }),
        );
        /** Ignored because this member's state sync is already queued. */
        controller.roomController.dispatch(
            new MultiplayerControllerMessageEvent<P2pLockStepMessage<string>>(memberClientId, {
                type: P2pLockStepMessageType.StateSyncRequest,
            }),
        );
        controller.runFrame();

        assert.deepEquals(shouldSendStateSyncFlags, [
            undefined,
            true,
        ]);
        controller.destroy();
    });

    it('does not emit a frame event for synchronization frames', () => {
        const controller = createController();
        const fakeConnection = createFakeConnection({
            host: false,
        });
        let frameEventCount = 0;

        controller.listen(MultiplayerControllerFrameEvent, () => {
            frameEventCount++;
        });
        controller.setRoomConnectionForTest(fakeConnection);
        controller.roomController.dispatch(
            new MultiplayerControllerMessageEvent<P2pLockStepMessage<string>>(
                createMultiplayerId.client(),
                {
                    packets: [],
                    isSynchronizationFrame: true,
                    type: P2pLockStepMessageType.Frame,
                },
            ),
        );

        assert.deepEquals(
            {
                frameEventCount,
                sentMessages: fakeConnection.sentMessages,
            },
            {
                frameEventCount: 0,
                sentMessages: [
                    {
                        actions: [],
                        sourceClientId: fakeConnection.clientId,
                        type: P2pLockStepMessageType.Actions,
                    },
                ],
            },
        );
    });

    it('restarts frame production after becoming the host', () => {
        const controller = createController();
        const fakeConnection = createFakeConnection({
            host: false,
        });
        controller.setFrameMsForTest(0);
        controller.setRoomConnectionForTest(fakeConnection);
        fakeConnection.setHost(true);

        controller.roomController.dispatch(
            new MultiplayerControllerClientStatusEvent({
                detail: {
                    newHost: controller.localClientIdForTest,
                },
            }),
        );

        assert.deepEquals(fakeConnection.sentMessages, [
            {
                packets: [],
                type: P2pLockStepMessageType.Frame,
            },
        ]);
        controller.destroy();
    });

    it('stops producing frames and awaits a state sync once replaced as host', () => {
        const controller = createController({
            enableStateSync: true,
        });
        controller.hasManualClocksForTest = true;
        const fakeConnection = createFakeConnection({
            host: true,
        });
        controller.setRoomConnectionForTest(fakeConnection);
        controller.roomController.dispatch(
            new MultiplayerControllerClientStatusEvent({
                detail: {
                    newHost: controller.localClientIdForTest,
                },
            }),
        );
        const hadFrameClock = controller.getNextFrameTimeForTest() != undefined;

        controller.roomController.dispatch(
            new MultiplayerControllerClientStatusEvent({
                detail: {
                    lostHost: controller.localClientIdForTest,
                },
            }),
        );

        assert.deepEquals(
            {
                hadFrameClock,
                hasFrameClock: controller.getNextFrameTimeForTest() != undefined,
                awaitingStateSync: controller.awaitingStateSync,
            },
            {
                hadFrameClock: true,
                hasFrameClock: false,
                awaitingStateSync: true,
            },
        );
        controller.destroy();
    });

    it('keeps awaiting frames when a member loses its host', () => {
        const controller = createController({
            enableStateSync: true,
        });
        controller.setRoomConnectionForTest(
            createFakeConnection({
                host: false,
            }),
        );
        controller.roomController.dispatch(
            new MultiplayerControllerClientStatusEvent({
                detail: {
                    lostHost: controller.localClientIdForTest,
                },
            }),
        );

        assert.isFalse(controller.awaitingStateSync);
        controller.destroy();
    });

    it('sends readiness actions again after reconnecting to a host', () => {
        const controller = createController();
        const fakeConnection = createFakeConnection({
            host: false,
        });
        controller.setRoomConnectionForTest(fakeConnection);
        controller.roomController.dispatch(
            new MultiplayerControllerClientStatusEvent({
                detail: {
                    connectedToHost: createMultiplayerId.client(),
                },
            }),
        );

        assert.deepEquals(fakeConnection.sentMessages, [
            {
                actions: [],
                sourceClientId: fakeConnection.clientId,
                type: P2pLockStepMessageType.Actions,
            },
        ]);
        controller.destroy();
    });

    it('produces every due frame from a fixed-step clock, skipping long gaps', () => {
        const controller = createController();
        controller.hasManualClocksForTest = true;
        controller.setFrameMsForTest(10);
        const frameCounts: number[] = [];
        const counter = {
            frames: 0,
        };
        controller.listen(MultiplayerControllerFrameEvent, () => {
            counter.frames++;
        });

        controller.startSingleplayer();
        const startTime = assertWrap.isDefined(controller.getNextFrameTimeForTest()) - 10;
        frameCounts.push(counter.frames);
        controller.runClocksForTest(startTime + 5);
        frameCounts.push(counter.frames);
        controller.runClocksForTest(startTime + 35);
        frameCounts.push(counter.frames);
        controller.runClocksForTest(startTime + 10_035);
        frameCounts.push(counter.frames);

        assert.deepEquals(
            frameCounts,
            [
                /** The first frame starts the session. */
                1,
                1,
                4,
                /** Gaps longer than the catch-up limit are skipped instead of produced in full. */
                30,
            ],
        );
        controller.destroy();
    });

    it('applies buffered member frames one frame duration apart', () => {
        const controller = createController({
            bufferedFrameCount: 1,
        });
        controller.hasManualClocksForTest = true;
        controller.setFrameMsForTest(10);
        const fakeConnection = createFakeConnection({
            host: false,
        });
        const hostClientId = createMultiplayerId.client();
        const appliedFrames: string[] = [];
        const appliedFrameHistory: string[][] = [];
        controller.listen(MultiplayerControllerFrameEvent, ({detail}) => {
            appliedFrames.push(...detail.packets.map(({packet}) => packet));
        });
        controller.setRoomConnectionForTest(fakeConnection);

        function receiveFrame(packet: string) {
            controller.roomController.dispatch(
                new MultiplayerControllerMessageEvent(
                    hostClientId,
                    createFrameMessage([
                        {
                            sourceClientId: hostClientId,
                            packet,
                        },
                    ]),
                ),
            );
        }

        function runClocks(now: number) {
            controller.runClocksForTest(now);
            appliedFrameHistory.push([
                ...appliedFrames,
            ]);
        }

        receiveFrame('a');
        runClocks(1000);
        receiveFrame('b');
        runClocks(1000);
        runClocks(1005);
        receiveFrame('c');
        runClocks(1010);
        runClocks(1020);
        /** A due frame with nothing buffered restarts buffering. */
        runClocks(1030);
        receiveFrame('d');
        runClocks(1031);
        /** Frames that piled up are applied at once, down to the buffer size. */
        receiveFrame('e');
        receiveFrame('f');
        receiveFrame('g');
        receiveFrame('h');
        runClocks(1032);

        assert.deepEquals(
            {
                appliedFrameHistory,
                sentMessageCount: fakeConnection.sentMessages.length,
            },
            {
                appliedFrameHistory: [
                    [],
                    [
                        'a',
                    ],
                    [
                        'a',
                    ],
                    [
                        'a',
                        'b',
                    ],
                    [
                        'a',
                        'b',
                        'c',
                    ],
                    [
                        'a',
                        'b',
                        'c',
                    ],
                    [
                        'a',
                        'b',
                        'c',
                    ],
                    [
                        'a',
                        'b',
                        'c',
                        'd',
                        'e',
                        'f',
                    ],
                ],
                /** Actions go back to the host as soon as each frame arrives. */
                sentMessageCount: 8,
            },
        );
        controller.destroy();
    });

    it('does not produce frames on members', () => {
        const controller = createController();
        const fakeConnection = createFakeConnection({
            host: false,
        });
        const counter = {
            frames: 0,
        };
        controller.listen(MultiplayerControllerFrameEvent, () => {
            counter.frames++;
        });
        controller.setRoomConnectionForTest(fakeConnection);

        controller.sendStateSync({});

        assert.strictEquals(counter.frames, 0);
        controller.destroy();
    });

    it('applies the oldest buffered frames when playback stalls and frames keep arriving', () => {
        const controller = createController({
            bufferedFrameCount: 1,
        });
        controller.hasManualClocksForTest = true;
        controller.setFrameMsForTest(10);
        const hostClientId = createMultiplayerId.client();
        const appliedFrames: string[] = [];
        const receivedFrames = createArray(100, (index) => `frame-${index}`);
        controller.listen(MultiplayerControllerFrameEvent, ({detail}) => {
            appliedFrames.push(...detail.packets.map(({packet}) => packet));
        });
        controller.setRoomConnectionForTest(
            createFakeConnection({
                host: false,
            }),
        );

        receivedFrames.forEach((packet) => {
            controller.roomController.dispatch(
                new MultiplayerControllerMessageEvent(
                    hostClientId,
                    createFrameMessage([
                        {
                            sourceClientId: hostClientId,
                            packet,
                        },
                    ]),
                ),
            );
        });

        const bufferedFrameCount = 1;
        const frameMs = 10;
        const maxCatchUpMilliseconds = 250;
        const appliedFrameCount =
            receivedFrames.length -
            (bufferedFrameCount + 1 + Math.ceil(maxCatchUpMilliseconds / frameMs));

        assert.deepEquals(appliedFrames, receivedFrames.slice(0, appliedFrameCount));
    });

    it('applies buffered member frames before producing frames as the new host', () => {
        const controller = createController({
            bufferedFrameCount: 1,
        });
        controller.hasManualClocksForTest = true;
        const fakeConnection = createFakeConnection({
            host: false,
        });
        const hostClientId = createMultiplayerId.client();
        const appliedFrames: string[][] = [];
        controller.listen(MultiplayerControllerFrameEvent, ({detail}) => {
            appliedFrames.push(detail.packets.map(({packet}) => packet));
        });
        controller.setRoomConnectionForTest(fakeConnection);
        controller.roomController.dispatch(
            new MultiplayerControllerMessageEvent(
                hostClientId,
                createFrameMessage([
                    {
                        sourceClientId: hostClientId,
                        packet: 'from-old-host',
                    },
                ]),
            ),
        );
        const appliedBeforeNewHost = [
            ...appliedFrames,
        ];

        fakeConnection.setHost(true);
        controller.roomController.dispatch(
            new MultiplayerControllerClientStatusEvent({
                detail: {
                    newHost: controller.localClientIdForTest,
                },
            }),
        );

        assert.deepEquals(
            {
                appliedBeforeNewHost,
                appliedFrames,
            },
            {
                appliedBeforeNewHost: [],
                appliedFrames: [
                    [
                        'from-old-host',
                    ],
                    [],
                ],
            },
        );
        controller.destroy();
    });

    it('runs manual frames when automatic frame duration is disabled', () => {
        const controller = createController();
        const state: {
            frames: ReadonlyArray<ReadonlyArray<MultiplayerFramePacket<string>>>;
        } = {
            frames: [],
        };

        controller.listen(MultiplayerControllerFrameEvent, ({detail}) => {
            if (detail.packets.length) {
                state.frames = [
                    ...state.frames,
                    detail.packets,
                ];
            }
        });
        controller.startSingleplayer();
        const clientId = assertWrap.isDefined(controller.getClientId());
        controller.setFrameMsForTest(0);
        controller.runFrame([
            'manual',
        ]);
        controller.runFrame();

        assert.deepEquals(state.frames, [
            [
                {
                    sourceClientId: clientId,
                    packet: 'manual',
                },
            ],
        ]);
    });

    it('calculates fps across elapsed time windows', () => {
        const controller = createController();

        controller.calculateFpsForTest();
        controller.setLastFpsCalculationForTest({
            frameCount: 4,
            timestamp: Date.now() - 2000,
        });
        controller.calculateFpsForTest();

        assert.isAbove(controller.getFps(), 0);
    });

    it('uses unknown client fallback in debug logs', async () => {
        const singleplayerController = createController({
            debugMultiplayer: true,
        });
        singleplayerController.forceUndefinedClientIdForTest = true;
        singleplayerController.startSingleplayer();
        assert.deepEquals(
            {
                clientId: singleplayerController.getClientId(),
                isConnected: singleplayerController.isConnected(),
                isHost: singleplayerController.isHost(),
            },
            {
                clientId: undefined,
                isConnected: true,
                isHost: true,
            },
        );
        singleplayerController.destroy();
        assert.isFalse(singleplayerController.isConnected());

        const multiplayerController = createController({
            debugMultiplayer: true,
        });
        multiplayerController.forceUndefinedClientIdForTest = true;
        multiplayerController.roomController.joinOrCreateRoom = () => Promise.resolve();
        multiplayerController.roomController.currentConnection = createFakeConnection();

        await multiplayerController.joinOrCreateRoom(createNewRoom());

        assert.deepEquals(
            {
                clientId: multiplayerController.getClientId(),
                isConnected: multiplayerController.isConnected(),
                isHost: multiplayerController.isHost(),
            },
            {
                clientId: undefined,
                isConnected: true,
                isHost: true,
            },
        );
        multiplayerController.destroy();
        assert.isFalse(multiplayerController.isConnected());
    });

    it('joins rooms as host and member', async () => {
        await withMockPeerConnection(async () => {
            const room = createNewRoom({
                roomName: 'Lock Step Room',
            });
            const apiClient = createMockRoomHandlerServerApiClient();
            const host = createController({
                gameId: 'joined-lock-step-test',
                acceptConnection() {
                    return true;
                },
            });
            const member = createController({
                gameId: 'joined-lock-step-test',
            });
            const state: {
                hostFrames: ReadonlyArray<ReadonlyArray<MultiplayerFramePacket<string>>>;
                memberFrames: ReadonlyArray<ReadonlyArray<MultiplayerFramePacket<string>>>;
            } = {
                hostFrames: [],
                memberFrames: [],
            };

            host.listen(MultiplayerControllerFrameEvent, ({detail}) => {
                state.hostFrames = [
                    ...state.hostFrames,
                    detail.packets,
                ];
            });
            member.listen(MultiplayerControllerFrameEvent, ({detail}) => {
                state.memberFrames = [
                    ...state.memberFrames,
                    detail.packets,
                ];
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
            const hostClientId = assertWrap.isDefined(host.getClientId());
            const memberClientId = assertWrap.isDefined(member.getClientId());

            host.setFrameTickReadyForTest(true);
            host.roomController.dispatch(
                new MultiplayerControllerMessageEvent(
                    memberClientId,
                    createActionsMessage({
                        actions: [
                            'member-action',
                        ],
                        sourceClientId: memberClientId,
                    }),
                ),
            );
            member.roomController.dispatch(
                new MultiplayerControllerMessageEvent(
                    hostClientId,
                    createFrameMessage([
                        {
                            sourceClientId: memberClientId,
                            packet: 'member-action',
                        },
                    ]),
                ),
            );

            assert.deepEquals(
                {
                    hostAllClientIds: host.getAllClientIds().toSorted(),
                    hostConnectedClientIds: host.getConnectedClientIds(),
                    hostIsHost: host.isHost(),
                    memberAllClientIds: member.getAllClientIds().toSorted(),
                    memberFrames: state.memberFrames,
                    memberIsHost: member.isHost(),
                    memberRoomId: member.roomId,
                },
                {
                    hostAllClientIds: [
                        hostClientId,
                        memberClientId,
                    ].toSorted(),
                    hostConnectedClientIds: [
                        memberClientId,
                    ],
                    hostIsHost: true,
                    memberAllClientIds: [
                        hostClientId,
                        memberClientId,
                    ].toSorted(),
                    memberFrames: [
                        [
                            {
                                sourceClientId: memberClientId,
                                packet: 'member-action',
                            },
                        ],
                    ],
                    memberIsHost: false,
                    memberRoomId: room.roomId,
                },
            );
            assert.isLengthAtLeast(state.hostFrames, 1);

            host.destroy();
            member.destroy();
        });
    });

    it('resets frame state when joining another room while connected', async () => {
        const controller = createController();
        const previousConnection = createFakeConnection();
        const nextConnection = createFakeConnection({
            host: false,
        });

        controller.setRoomConnectionForTest(previousConnection);
        controller.setFrameTickReadyForTest(false);
        controller.countAppliedFrame();
        controller.roomController.joinOrCreateRoom = () => {
            controller.roomController.currentConnection = nextConnection;

            return Promise.resolve();
        };

        await controller.joinOrCreateRoom(createNewRoom());

        assert.deepEquals(
            {
                frameCount: controller.frameCount,
                nextConnectionMessages: nextConnection.sentMessages,
                roomConnection: controller.roomConnectionForTest,
            },
            {
                frameCount: 0,
                nextConnectionMessages: [
                    {
                        actions: [],
                        sourceClientId: nextConnection.clientId,
                        type: P2pLockStepMessageType.Actions,
                    },
                ],
                roomConnection: nextConnection,
            },
        );
    });

    it('resets the frame count when singleplayer starts', () => {
        const controller = createController();

        controller.countAppliedFrame();
        controller.startSingleplayer();

        assert.strictEquals(controller.frameCount, 0);
        controller.destroy();
    });

    it('preserves room connection on join failures while connected', async () => {
        const disconnectedController = createController();
        const connectedController = createController();
        const previousConnection = createFakeConnection();

        disconnectedController.roomController.joinOrCreateRoom = () => Promise.resolve();

        await assert.throws(() => disconnectedController.joinOrCreateRoom(createNewRoom()), {
            matchMessage: 'room connection is missing',
        });

        assert.isUndefined(disconnectedController.roomConnectionForTest);

        connectedController.roomController.joinOrCreateRoom = () => Promise.resolve();
        connectedController.setRoomConnectionForTest(previousConnection);

        await assert.throws(() => connectedController.joinOrCreateRoom(createNewRoom()), {
            matchMessage: 'room connection is missing',
        });

        assert.strictEquals(connectedController.roomConnectionForTest, previousConnection);
    });

    it('passes through room rejection errors', async () => {
        await withMockPeerConnection(async () => {
            const room = createNewRoom({
                roomName: 'Rejected Lock Step Room',
            });
            const apiClient = createMockRoomHandlerServerApiClient();
            const host = createController({
                gameId: 'rejected-lock-step-test',
                acceptConnection() {
                    return false;
                },
            });
            const member = createController({
                gameId: 'rejected-lock-step-test',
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

            assert.instanceOf(
                member.roomConnectionState,
                P2pLockStepMultiplayerController.knownErrors.RoomRejectionError,
            );

            host.destroy();
            member.destroy();
        });
    });
});
