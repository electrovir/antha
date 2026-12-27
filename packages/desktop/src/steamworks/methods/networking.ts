/* node:coverage disable: this only calls Steam. */
// cspell:words nagle
import {
    type SteamApi,
    type SteamConnectionId,
    SteamConnectionState,
    SteamEventType,
    type SteamUserId,
} from '@antha/steam';
import {assert} from '@augment-vir/assert';
import {
    type SteamMethodImplementations,
    type SteamworksContext,
} from '../steam-method-implementations.js';
import {assertSteamSuccess} from '../steam-result.js';

/**
 * Steam's `ESteamNetworkingConnectionState`. The states missing here are either internal to Steam
 * or a reply to this side closing the connection.
 */
const connectionStates: Readonly<
    Record<
        number,
        {
            state: SteamConnectionState;
            isEnded: boolean;
        }
    >
> = {
    1: {
        state: SteamConnectionState.Connecting,
        isEnded: false,
    },
    2: {
        state: SteamConnectionState.FindingRoute,
        isEnded: false,
    },
    3: {
        state: SteamConnectionState.Connected,
        isEnded: false,
    },
    4: {
        state: SteamConnectionState.ClosedByPeer,
        isEnded: true,
    },
    5: {
        state: SteamConnectionState.Failed,
        isEnded: true,
    },
};

/** Any number works, as long as both players use the same one. */
const virtualPort = 0;

/** Steam's `k_ESteamNetConnectionEnd_App_Generic`. */
const genericEndReason = 1000;

/**
 * Steam's `k_nSteamNetworkingSend_NoNagle`, which sends right away instead of waiting to group
 * small messages together, with and without `k_nSteamNetworkingSend_Reliable`.
 */
const unreliableSendFlags = 1;
const reliableSendFlags = 9;

/** `SteamNetworkingIdentity`, with `k_ESteamNetworkingIdentityType_SteamID` as its type. */
function createPlayerIdentity(userId: SteamUserId) {
    const identity = Buffer.alloc(136);
    identity.writeInt32LE(16, 0);
    identity.writeInt32LE(8, 4);
    identity.writeBigUInt64LE(BigInt(userId), 8);
    return identity;
}

/**
 * Implements `steam.networking`.
 *
 * @category Internal
 */
export function createNetworkingMethods({
    dispatcher,
    onPoll,
    sendEvent,
    steamworks,
}: Readonly<SteamworksContext>): SteamMethodImplementations<SteamApi['networking']> {
    const connections = new Map<
        number,
        {
            userId: SteamUserId;
            isIncoming: boolean;
        }
    >();
    const pollGroupId = steamworks.functions.SteamNetworkingSockets.CreatePollGroup();
    /** Holds at most one listen socket. */
    const listenSocketIds = new Set<number>();

    function forwardReceivedMessages() {
        const messages = steamworks.takeMessages(pollGroupId);

        messages.forEach(({connectionId, data}) => {
            const connection = connections.get(connectionId);

            if (connection) {
                sendEvent({
                    type: SteamEventType.MessageReceived,
                    data: {
                        connectionId: String(connectionId) as SteamConnectionId,
                        userId: connection.userId,
                        data,
                    },
                });
            }
        });

        return messages.length;
    }

    function forwardAllReceivedMessages() {
        while (forwardReceivedMessages()) {
            /** `forwardReceivedMessages` does all the work. */
        }
    }

    function closeConnection(connectionId: number, reason: string) {
        if (connections.delete(connectionId)) {
            steamworks.functions.SteamNetworkingSockets.CloseConnection(
                connectionId,
                genericEndReason,
                reason,
                true,
            );
        }
    }

    onPoll(forwardAllReceivedMessages);
    dispatcher.on('SteamNetConnectionStatusChanged', ({connectionId, info}) => {
        const newState = connectionStates[info.state];

        if (!newState) {
            return;
        }

        const isIncoming = !!info.listenSocketId;
        const userId = String(info.peer.userId) as SteamUserId;

        if (newState.isEnded) {
            /** Closing the connection throws away messages that arrived before it ended. */
            forwardAllReceivedMessages();
        } else if (
            connections.has(connectionId) ||
            /**
             * Only an incoming connection's first callback adds it, so a later callback that was
             * queued before this side closed it, or stopped listening, can't bring it back.
             */
            (newState.state === SteamConnectionState.Connecting &&
                listenSocketIds.has(info.listenSocketId))
        ) {
            connections.set(connectionId, {
                userId,
                isIncoming,
            });
        }

        /** Unknown connections were already closed from this side. */
        if (connections.has(connectionId)) {
            sendEvent({
                type: SteamEventType.ConnectionChanged,
                data: {
                    connectionId: String(connectionId) as SteamConnectionId,
                    userId,
                    state: newState.state,
                    isIncoming,
                    endReason: newState.isEnded ? info.endReason : undefined,
                },
            });
        }

        if (newState.isEnded) {
            /** Steam keeps an ended connection's memory until this side closes it too. */
            closeConnection(connectionId, '');
        }
    });

    return {
        startListening() {
            if (!listenSocketIds.size) {
                const listenSocketId =
                    steamworks.functions.SteamNetworkingSockets.CreateListenSocketP2P(
                        virtualPort,
                        0,
                        undefined,
                    );
                assert.isTruthy(listenSocketId, 'Steam failed to listen for connections.');
                listenSocketIds.add(listenSocketId);
            }
        },
        stopListening() {
            connections.forEach(({isIncoming}, connectionId) => {
                if (isIncoming) {
                    closeConnection(connectionId, '');
                }
            });
            listenSocketIds.forEach((listenSocketId) => {
                steamworks.functions.SteamNetworkingSockets.CloseListenSocket(listenSocketId);
            });
            listenSocketIds.clear();
        },
        connect({userId}) {
            const connectionId = steamworks.functions.SteamNetworkingSockets.ConnectP2P(
                createPlayerIdentity(userId),
                virtualPort,
                0,
                undefined,
            );
            assert.isTruthy(connectionId, 'Steam failed to start connecting.');
            steamworks.functions.SteamNetworkingSockets.SetConnectionPollGroup(
                connectionId,
                pollGroupId,
            );
            connections.set(connectionId, {
                userId,
                isIncoming: false,
            });

            return String(connectionId) as SteamConnectionId;
        },
        accept({connectionId}) {
            assertSteamSuccess(
                steamworks.functions.SteamNetworkingSockets.AcceptConnection(Number(connectionId)),
                'Steam failed to accept the connection',
            );
            steamworks.functions.SteamNetworkingSockets.SetConnectionPollGroup(
                Number(connectionId),
                pollGroupId,
            );
        },
        close({connectionId, reason}) {
            closeConnection(Number(connectionId), reason || '');
        },
        send({connectionId, data, isReliable}) {
            assertSteamSuccess(
                steamworks.functions.SteamNetworkingSockets.SendMessageToConnection(
                    Number(connectionId),
                    data,
                    data.length,
                    isReliable ? reliableSendFlags : unreliableSendFlags,
                    undefined,
                ),
                'Steam failed to send the message',
            );
        },
    };
}
