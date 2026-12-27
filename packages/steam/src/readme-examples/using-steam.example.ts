import {steam, SteamEventType, SteamLobbyAccess} from '@antha/steam';

/** `steam` is `undefined` in a normal browser and when Steam isn't running. */
if (steam) {
    await steam.achievements.unlock({
        name: 'FIRST_WIN',
    });

    const lobby = await steam.lobbies.create({
        access: SteamLobbyAccess.FriendsOnly,
        maxMemberCount: 4,
    });
    await steam.lobbies.openInviteDialog({
        lobbyId: lobby.lobbyId,
    });

    steam.listen(SteamEventType.LobbyUpdated, ({lobby: updatedLobby}) => {
        console.info(updatedLobby.members.map(({name}) => name));
    });
}
