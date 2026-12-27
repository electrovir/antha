# @antha/multiplayer-lan

LAN multiplayer for web games that run in the [`@antha/desktop`](https://www.npmjs.com/package/@antha/desktop) app. Players on the same local network find each other's rooms with no server and no internet connection. Built for [Antha](https://www.npmjs.com/package/@antha/engine) games but works with any web game.

It plugs into `MultiplayerRoomController` from [`@antha/multiplayer-core`](https://www.npmjs.com/package/@antha/multiplayer-core), so the game's room and message code stays the same as with other multiplayer providers.

## Install

```sh
npm i @antha/multiplayer-lan @antha/multiplayer-core
```

Then set `enableLan: true` in your [desktop config](https://www.npmjs.com/package/@antha/desktop#lan-multiplayer). Browsers can't open the sockets this needs, so it only works in the desktop app.

## Usage

<!-- example-link: src/readme-examples/lan-multiplayer.example.ts -->

```TypeScript
import {createNewRoom, MultiplayerRoomController} from '@antha/multiplayer-core';
import {lanBridge, type LanHost, LanMultiplayer} from '@antha/multiplayer-lan';

const gameId = 'my-game';
/** An address the player typed in. */
declare const typedAddress: string;

/**
 * `lanBridge` is `undefined` in a normal browser and when the desktop config doesn't set
 * `enableLan`.
 */
if (lanBridge) {
    const lan = new LanMultiplayer({
        bridge: lanBridge,
        gameId,
        protocolVersion: 1,
        summary: {
            map: 'desert',
            maxPlayers: 4,
        },
    });
    const controller = new MultiplayerRoomController({
        gameId,
    });
    await controller.initMultiplayer(lan.providers);

    /** Browse: each room poll broadcasts a query to the local networks. */
    controller.startRoomUpdates(() => {
        /** Every host found, including ones this build can't join, with their summaries. */
        console.info(lan.getHosts());
    });

    /** Join a host that browsing or `findHost` found, such as when the player picks it. */
    async function joinHost(host: Readonly<LanHost>) {
        await controller.joinOrCreateRoom({
            roomId: host.roomId,
            roomName: host.roomName,
            roomPassword: '',
        });
    }

    /** Ask one address directly, for networks that block broadcasts. */
    const manualHost = await lan.findHost({
        address: typedAddress,
    });

    if (manualHost && !manualHost.incompatibility) {
        await joinHost(manualHost);
    } else {
        /** Or host a new room. */
        await controller.joinOrCreateRoom(
            createNewRoom({
                roomName: 'My room',
            }),
        );
    }
}
```

-   Discovery only runs while room updates are on. Stop them with `controller.stopRoomUpdates()` once players are in a room.
-   Room lists from the controller only include rooms this build can join. `lan.getHosts()` includes every host, with a `LanIncompatibility` saying why the rest can't be joined: a different `gameId`, `protocolVersion`, or `contentVersion`.
-   Hosts that stop answering drop out of the list after a few room polls.
-   Joins the host refuses reject with a `LanRoomRejectionError`, whose `reason` is a `LanRejectionReason`.
-   Members reconnect on their own when the connection drops. The member's controller fires `lostHost`, then `connectedToHost` once it's back. The host's controller fires `lostMember`, then `newMember` with the same client ID, so hold a lost member's game state for a while instead of removing it right away.
-   `controller.sendMessage` is reliable. For unreliable messages, such as positions that are sent again every frame, use `controller.currentConnection.sendMessage(message, MessageDelivery.Unreliable)`.
-   Unreliable messages that can't go over UDP, because they're too big for one packet or the UDP route to that peer isn't set up yet, go over the room's TCP connection instead. While that connection is backed up, each one replaces the last one still waiting, whatever its kind, so only the newest gets through. That one can arrive after messages sent later, so drop unreliable messages older than ones already received. Send anything that must arrive, such as a full snapshot, as reliable.
-   `lan.setSummary` updates what the hosted room tells browsers. Summaries and room names are visible to anyone on the network, so never put player names or other personal information in them.

## Network use

Discovery sends a small UDP query to each local network's broadcast address, on port `47623`, at most once per room poll. Hosts answer only the device that asked. Nothing scans addresses or ports. Room connections use a TCP port the operating system picks, plus UDP for unreliable messages. Operating systems may ask the player to let the game through their firewall.

LAN traffic is neither encrypted nor authenticated, room passwords included. Anyone on the network can read it, and a device can pretend to be a host. Room passwords keep out casual joiners, not attackers on the same network.
