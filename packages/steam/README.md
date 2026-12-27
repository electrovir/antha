# @antha/steam

Steam APIs for web games that run in the [`@antha/desktop`](https://www.npmjs.com/package/@antha/desktop) app. Built for [Antha](https://www.npmjs.com/package/@antha/engine) games but works with any web game.

## Install

```sh
npm i @antha/steam
```

Then set `steamworks` in your [desktop config](https://www.npmjs.com/package/@antha/desktop#steam-apis). That needs a copy of Valve's Steamworks SDK, which this package doesn't include.

## Usage

<!-- example-link: src/readme-examples/using-steam.example.ts -->

```TypeScript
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
```

Every method returns a promise, which rejects when Steam refuses or fails. The methods are grouped by feature:

-   `steam.achievements`: unlock achievements and show progress popups.
-   `steam.apps`: game ownership, DLC, language, launch info, and Steam Deck detection.
-   `steam.cloud`: save files that follow the player between machines.
-   `steam.leaderboards`: upload and read scores.
-   `steam.lobbies`: create, find, join, and invite players to lobbies.
-   `steam.networking`: peer-to-peer connections between players, relayed through Valve's servers.
-   `steam.overlay`: open Steam pages, the store, and websites over the game.
-   `steam.presence`: what friends see the player doing.
-   `steam.stats`: numbers that Steam keeps for each player.
-   `steam.textInput`: Steam's on-screen keyboards.
-   `steam.user`: who the player is, their friends, avatars, and tickets that prove their identity to a server.
-   `steam.workshop`: publish, find, install, and read player-made content.

`steam.listen` reports what Steam sends without being asked, such as invites and network messages.
