import {enumShape, optionalShape, recordShape} from 'object-shape-tester';
import {
    type SteamLobbyId,
    steamLobbyIdShape,
    type SteamUserId,
    steamUserIdShape,
} from '../steam-id.js';
import {defineSteamMethod} from '../steam-method.js';
import {type SteamUser} from './steam-user.api.js';

/**
 * Who can find and join a lobby.
 *
 * @category Internal
 */
export enum SteamLobbyAccess {
    /** Invited players only. */
    Private = 'private',
    /** Friends can join without an invite. */
    FriendsOnly = 'friends-only',
    /** Anyone can join, and `find` returns it. */
    Public = 'public',
}

/**
 * How far away a lobby's host may be, judged by ping regions.
 *
 * @category Internal
 */
export enum SteamLobbyDistance {
    SameRegion = 'same-region',
    NearbyRegions = 'nearby-regions',
    HalfTheWorld = 'half-the-world',
    Worldwide = 'worldwide',
}

/**
 * A lobby: a group of players who found each other through Steam, before or during a game.
 *
 * @category Internal
 */
export type SteamLobby = {
    lobbyId: SteamLobbyId;
    /** Known only while the current player is in the lobby. */
    ownerId: SteamUserId | undefined;
    /** Known only while the current player is in the lobby. Empty otherwise. */
    members: SteamUser[];
    memberCount: number;
    maxMemberCount: number;
    /** Everything set with `setData`. */
    data: Record<string, string>;
};

/**
 * Definitions for `steam.lobbies`. A lobby only groups players. Send game traffic between them with
 * `steam.networking`.
 *
 * @category Internal
 */
export const steamLobbiesApi = {
    /** Creates a lobby and joins it as its owner. */
    create: defineSteamMethod<SteamLobby>()({
        access: enumShape(SteamLobbyAccess),
        /** At most 250. */
        maxMemberCount: 0,
    }),
    join: defineSteamMethod<SteamLobby>()({
        lobbyId: steamLobbyIdShape,
    }),
    /** When the owner leaves, Steam makes another member the owner. */
    leave: defineSteamMethod<void>()({
        lobbyId: steamLobbyIdShape,
    }),
    /** Finds public lobbies with a free slot, closest first. */
    find: defineSteamMethod<SteamLobby[]>()({
        distance: enumShape(SteamLobbyDistance),
        /** Only lobbies whose data has all of these exact values. */
        data: optionalShape(
            recordShape({
                keys: '',
                values: '',
            }),
            {
                alsoUndefined: true,
            },
        ),
        maxResultCount: optionalShape(0, {
            alsoUndefined: true,
        }),
    }),
    /** What this machine currently knows about a lobby the player is in. */
    getLobby: defineSteamMethod<SteamLobby>()({
        lobbyId: steamLobbyIdShape,
    }),
    /** Only the lobby's owner can do this. */
    setData: defineSteamMethod<void>()({
        lobbyId: steamLobbyIdShape,
        key: '',
        value: '',
    }),
    /** Closes or reopens a lobby to new members. Only the lobby's owner can do this. */
    setJoinable: defineSteamMethod<void>()({
        lobbyId: steamLobbyIdShape,
        isJoinable: false,
    }),
    /** Opens the overlay's invite window. */
    openInviteDialog: defineSteamMethod<void>()({
        lobbyId: steamLobbyIdShape,
    }),
    /** Invites a player without the overlay. */
    inviteUser: defineSteamMethod<void>()({
        lobbyId: steamLobbyIdShape,
        userId: steamUserIdShape,
    }),
    /**
     * The lobby whose invite started the game, for joining it at startup. Invites accepted while
     * the game is already running arrive as `LobbyJoinRequested` events instead.
     */
    getLaunchLobbyId: defineSteamMethod<SteamLobbyId | undefined>()({}),
};
