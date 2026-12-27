/* node:coverage disable: this only calls Steam. */
import {
    type SteamApi,
    SteamEventType,
    type SteamLobby,
    SteamLobbyAccess,
    SteamLobbyDistance,
    type SteamLobbyId,
    type SteamUserId,
} from '@antha/steam';
import {assert} from '@augment-vir/assert';
import {arrayToObject, createArray, getObjectTypedEntries, PromiseQueue} from '@augment-vir/common';
import {findLaunchLobbyId} from '../find-launch-lobby-id.js';
import {readNativeText} from '../native-buffers.js';
import {
    type SteamMethodImplementations,
    type SteamworksContext,
} from '../steam-method-implementations.js';
import {assertSteamSuccess} from '../steam-result.js';
import {toSteamUser} from '../steam-users.js';
import {type NativeInteger} from '../steamworks-functions.js';

/** Steam's `ELobbyType`. */
const accessNumbers: Readonly<Record<SteamLobbyAccess, number>> = {
    [SteamLobbyAccess.Private]: 0,
    [SteamLobbyAccess.FriendsOnly]: 1,
    [SteamLobbyAccess.Public]: 2,
};

/** Steam's `ELobbyDistanceFilter`. */
const distanceNumbers: Readonly<Record<SteamLobbyDistance, number>> = {
    [SteamLobbyDistance.SameRegion]: 0,
    [SteamLobbyDistance.NearbyRegions]: 1,
    [SteamLobbyDistance.HalfTheWorld]: 2,
    [SteamLobbyDistance.Worldwide]: 3,
};

/** Steam's `k_ELobbyComparisonEqual`. */
const equalComparison = 0;

/** Steam's `k_EChatRoomEnterResponseSuccess`. */
const enterSuccess = 1;
/** Steam's `EChatRoomEnterResponse`. */
const enterFailureReasons: Readonly<Record<number, string>> = {
    2: 'it no longer exists',
    3: 'joining is not allowed',
    4: 'it is full',
    5: 'Steam had an error',
    6: 'the player is banned from it',
    7: 'limited Steam accounts cannot join',
    8: 'it is locked or disabled',
    9: 'the player has a community ban',
    10: 'a member blocked the player',
    11: 'the player blocked a member',
    15: 'the player tried to join too many times',
};

/** Steam's `k_nMaxLobbyKeyLength` and `k_cubChatMetadataMax`, each with a null character. */
const maxKeyByteCount = 256;
const maxValueByteCount = 8193;

/** Steam's `k_EPersonaChangeName` and `k_EPersonaChangeNameFirstSet`. */
const nameChangeFlags = 0x4_01;

/**
 * Implements `steam.lobbies`.
 *
 * @category Internal
 */
export function createLobbyMethods(
    context: Readonly<SteamworksContext>,
): SteamMethodImplementations<SteamApi['lobbies']> {
    const {SteamFriends, SteamMatchmaking} = context.steamworks.functions;
    const joinedLobbyIds = new Set<SteamLobbyId>();
    /** Steam keeps only the latest search's results. */
    const searchQueue = new PromiseQueue();

    function readLobby(lobbyId: NativeInteger): SteamLobby {
        const isJoined = joinedLobbyIds.has(String(lobbyId) as SteamLobbyId);
        const memberCount = SteamMatchmaking.GetNumLobbyMembers(lobbyId);

        return {
            lobbyId: String(lobbyId) as SteamLobbyId,
            ownerId: isJoined
                ? (String(SteamMatchmaking.GetLobbyOwner(lobbyId)) as SteamUserId)
                : undefined,
            members: isJoined
                ? createArray(memberCount, (index) => {
                      return toSteamUser(
                          context,
                          SteamMatchmaking.GetLobbyMemberByIndex(lobbyId, index),
                      );
                  })
                : [],
            memberCount,
            maxMemberCount: SteamMatchmaking.GetLobbyMemberLimit(lobbyId),
            data: arrayToObject(
                createArray(SteamMatchmaking.GetLobbyDataCount(lobbyId), (index) => index),
                (index) => {
                    const key = Buffer.alloc(maxKeyByteCount);
                    const value = Buffer.alloc(maxValueByteCount);
                    SteamMatchmaking.GetLobbyDataByIndex(
                        lobbyId,
                        index,
                        key,
                        key.length,
                        value,
                        value.length,
                    );
                    return {
                        key: readNativeText(key),
                        value: readNativeText(value),
                    };
                },
            ),
        };
    }

    function sendLobbyUpdate(lobbyId: NativeInteger) {
        if (joinedLobbyIds.has(String(lobbyId) as SteamLobbyId)) {
            context.sendEvent({
                type: SteamEventType.LobbyUpdated,
                data: {
                    lobby: readLobby(lobbyId),
                },
            });
        }
    }

    context.dispatcher.on('LobbyDataUpdate', ({lobbyId}) => {
        sendLobbyUpdate(lobbyId);
    });
    context.dispatcher.on('LobbyChatUpdate', ({lobbyId}) => {
        sendLobbyUpdate(lobbyId);
    });
    /** Steam loads the names of members who aren't friends after they join. */
    context.dispatcher.on('PersonaStateChange', ({changeFlags, userId}) => {
        if (changeFlags & nameChangeFlags) {
            joinedLobbyIds.forEach((lobbyId) => {
                const isMember = readLobby(BigInt(lobbyId)).members.some((member) => {
                    return member.userId === String(userId);
                });

                if (isMember) {
                    sendLobbyUpdate(BigInt(lobbyId));
                }
            });
        }
    });
    context.dispatcher.on('LobbyKicked', ({lobbyId}) => {
        if (joinedLobbyIds.delete(String(lobbyId) as SteamLobbyId)) {
            context.sendEvent({
                type: SteamEventType.LobbyDisconnected,
                data: {
                    lobbyId: String(lobbyId) as SteamLobbyId,
                },
            });
        }
    });
    context.dispatcher.on('GameLobbyJoinRequested', ({friendId, lobbyId}) => {
        context.sendEvent({
            type: SteamEventType.LobbyJoinRequested,
            data: {
                lobbyId: String(lobbyId) as SteamLobbyId,
                /** Zero when it didn't come from a friend. */
                friendId: friendId ? (String(friendId) as SteamUserId) : undefined,
            },
        });
    });

    return {
        async create({access, maxMemberCount}) {
            const {lobbyId, result} = await context.dispatcher.waitForCall(
                SteamMatchmaking.CreateLobby(accessNumbers[access], maxMemberCount),
                'LobbyCreated',
            );
            assertSteamSuccess(result, 'Steam failed to create a lobby');
            joinedLobbyIds.add(String(lobbyId) as SteamLobbyId);

            return readLobby(lobbyId);
        },
        async join({lobbyId}) {
            const {response} = await context.dispatcher.waitForCall(
                SteamMatchmaking.JoinLobby(BigInt(lobbyId)),
                'LobbyEnter',
            );
            const responseName = enterFailureReasons[response] || `response ${response}`;
            assert.strictEquals(
                response,
                enterSuccess,
                `Failed to join the lobby: ${responseName}.`,
            );
            joinedLobbyIds.add(lobbyId);

            return readLobby(BigInt(lobbyId));
        },
        leave({lobbyId}) {
            SteamMatchmaking.LeaveLobby(BigInt(lobbyId));
            joinedLobbyIds.delete(lobbyId);
        },
        async find({data = {}, distance, maxResultCount}) {
            return await searchQueue.add(async () => {
                SteamMatchmaking.AddRequestLobbyListDistanceFilter(distanceNumbers[distance]);
                getObjectTypedEntries(data).forEach(
                    ([
                        key,
                        value,
                    ]) => {
                        SteamMatchmaking.AddRequestLobbyListStringFilter(
                            key,
                            value,
                            equalComparison,
                        );
                    },
                );
                if (maxResultCount) {
                    SteamMatchmaking.AddRequestLobbyListResultCountFilter(maxResultCount);
                }

                const {lobbyCount} = await context.dispatcher.waitForCall(
                    SteamMatchmaking.RequestLobbyList(),
                    'LobbyMatchList',
                );

                return createArray(lobbyCount, (index) => {
                    return readLobby(SteamMatchmaking.GetLobbyByIndex(index));
                });
            });
        },
        getLobby({lobbyId}) {
            assert.isTrue(joinedLobbyIds.has(lobbyId), 'The player is not in that lobby.');
            return readLobby(BigInt(lobbyId));
        },
        setData({key, lobbyId, value}) {
            assert.isTrue(
                SteamMatchmaking.SetLobbyData(BigInt(lobbyId), key, value),
                `Steam refused the '${key}' lobby data. Only the lobby's owner can set it.`,
            );
        },
        setJoinable({isJoinable, lobbyId}) {
            assert.isTrue(
                SteamMatchmaking.SetLobbyJoinable(BigInt(lobbyId), isJoinable),
                "Steam refused to change who can join. Only the lobby's owner can.",
            );
        },
        openInviteDialog({lobbyId}) {
            SteamFriends.ActivateGameOverlayInviteDialog(BigInt(lobbyId));
        },
        inviteUser({lobbyId, userId}) {
            assert.isTrue(
                SteamMatchmaking.InviteUserToLobby(BigInt(lobbyId), BigInt(userId)),
                'Steam failed to send the lobby invite.',
            );
        },
        getLaunchLobbyId() {
            return findLaunchLobbyId(context.launchArgs);
        },
    };
}
