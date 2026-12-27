import {type SteamLobby} from './api/steam-lobbies.api.js';
import {type SteamConnectionState} from './api/steam-networking.api.js';
import {
    type SteamConnectionId,
    type SteamLobbyId,
    type SteamUserId,
    type SteamWorkshopItemId,
} from './steam-id.js';

/**
 * Everything Steam tells a game without being asked. Listen with `steam.listen`.
 *
 * @category Main
 */
export enum SteamEventType {
    /** The overlay opened or closed. Single-player games usually pause while it is open. */
    OverlayToggled = 'overlay-toggled',
    /** A friend's "Join Game" button, or `steam://` link, targeted this running game. */
    JoinRequested = 'join-requested',
    /** The player accepted a lobby invite while the game was running. Nothing is joined yet. */
    LobbyJoinRequested = 'lobby-join-requested',
    /** A joined lobby's members, owner, or data changed. */
    LobbyUpdated = 'lobby-updated',
    /** The player was dropped from a lobby because they lost their connection to Steam. */
    LobbyDisconnected = 'lobby-disconnected',
    /** A peer-to-peer connection came in, connected, or ended. */
    ConnectionChanged = 'connection-changed',
    MessageReceived = 'message-received',
    DlcInstalled = 'dlc-installed',
    /** A Workshop item finished installing or updating. */
    WorkshopItemInstalled = 'workshop-item-installed',
}

/**
 * The data each {@link SteamEventType} comes with.
 *
 * @category Internal
 */
export type SteamEventData = {
    [SteamEventType.OverlayToggled]: {
        isOpen: boolean;
    };
    [SteamEventType.JoinRequested]: {
        /** The friend's `connect` presence value. Anyone can send one, so don't trust it. */
        connect: string;
        friendId: SteamUserId | undefined;
    };
    [SteamEventType.LobbyJoinRequested]: {
        lobbyId: SteamLobbyId;
        friendId: SteamUserId | undefined;
    };
    [SteamEventType.LobbyUpdated]: {
        lobby: SteamLobby;
    };
    [SteamEventType.LobbyDisconnected]: {
        lobbyId: SteamLobbyId;
    };
    [SteamEventType.ConnectionChanged]: {
        connectionId: SteamConnectionId;
        /** The player on the other end. */
        userId: SteamUserId;
        state: SteamConnectionState;
        /** Whether the other player started it. */
        isIncoming: boolean;
        /** Why it ended. Missing while it hasn't. */
        endReason: string | undefined;
    };
    [SteamEventType.MessageReceived]: {
        connectionId: SteamConnectionId;
        userId: SteamUserId;
        data: Uint8Array;
    };
    [SteamEventType.DlcInstalled]: {
        appId: number;
    };
    [SteamEventType.WorkshopItemInstalled]: {
        itemId: SteamWorkshopItemId;
    };
};

/**
 * Any one Steam event, with its data typed to match its type.
 *
 * @category Internal
 */
export type SteamEvent<Type extends SteamEventType = SteamEventType> = {
    [SpecificType in Type]: {
        type: SpecificType;
        data: SteamEventData[SpecificType];
    };
}[Type];
