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
