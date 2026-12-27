import {multiplayerIdShapes} from '@antha/multiplayer-core';
import {getObjectTypedKeys, type JsonCompatibleValue, type SelectFrom} from '@augment-vir/common';
import {defineShape, exactShape, recordShape, unionShape, unknownShape} from 'object-shape-tester';

/**
 * The UDP port every LAN host listens on for discovery queries, the same for every Antha game.
 *
 * @category Internal
 */
export const lanDiscoveryPort = 47_623;

/**
 * Starts every LAN packet, so other software's traffic on the discovery port is ignored.
 *
 * @category Internal
 */
export const lanPacketFormat = 'antha-lan-1';

/**
 * The most bytes a LAN UDP packet may have: small enough to fit in one Ethernet or Wi-Fi frame
 * without IP fragmentation. Larger unreliable messages go over the reliable connection instead.
 *
 * @category Internal
 */
export const maxLanDatagramByteCount = 1200;

/**
 * The most characters a discovery query's id may have, so a host can check that its replies fit in
 * {@link maxLanDatagramByteCount} before it starts hosting.
 *
 * @category Internal
 */
export const maxLanQueryIdLength = 64;

/**
 * Shape definition for {@link LanSummary}.
 *
 * @category Internal
 */
export const lanSummaryShape = defineShape(
    recordShape({
        keys: '',
        values: unionShape('', 0, false),
    }),
);

/**
 * Game-chosen room details that hosts send to everyone browsing, such as the map name or the player
 * limit. Anyone on the network can read them, so never put player names, account ids, or other
 * personal information in them.
 *
 * @category Internal
 */
export type LanSummary = typeof lanSummaryShape.runtimeType;

/**
 * Shape definition for {@link LanAdvertisement}.
 *
 * @category Internal
 */
export const lanAdvertisementShape = defineShape({
    gameId: '',
    /** Also the host's session id: new for every hosted room. */
    roomId: multiplayerIdShapes.room(),
    roomName: '',
    hasRoomPassword: false,
    /** Includes the host. */
    clientCount: 0,
    protocolVersion: 0,
    contentVersion: '',
    summary: lanSummaryShape,
});

/**
 * What a LAN host tells everyone who queries it.
 *
 * @category Internal
 */
export type LanAdvertisement = typeof lanAdvertisementShape.runtimeType;

/**
 * Why a LAN host can't be joined by this game build.
 *
 * @category Internal
 */
export enum LanIncompatibility {
    DifferentGame = 'different-game',
    DifferentProtocolVersion = 'different-protocol-version',
    DifferentContentVersion = 'different-content-version',
}

/**
 * The fields of {@link LanAdvertisement} that two game builds must share to play together.
 *
 * @category Internal
 */
export type LanVersions = SelectFrom<
    LanAdvertisement,
    {gameId: true; protocolVersion: true; contentVersion: true}
>;

const incompatibilityFields = {
    [LanIncompatibility.DifferentGame]: 'gameId',
    [LanIncompatibility.DifferentProtocolVersion]: 'protocolVersion',
    [LanIncompatibility.DifferentContentVersion]: 'contentVersion',
} as const satisfies Record<LanIncompatibility, keyof LanVersions>;

/**
 * Finds the first reason two game builds can't play together, checking the game id first.
 *
 * @category Internal
 */
export function findLanIncompatibility({
    local,
    remote,
}: Readonly<{local: Readonly<LanVersions>; remote: Readonly<LanVersions>}>) {
    return getObjectTypedKeys(incompatibilityFields).find((incompatibility) => {
        return (
            local[incompatibilityFields[incompatibility]] !==
            remote[incompatibilityFields[incompatibility]]
        );
    });
}

/**
 * Kinds of LAN UDP packets.
 *
 * @category Internal
 */
export enum LanPacketType {
    /** A joiner asking hosts to describe themselves. */
    Query = 'query',
    /** A host's answer to a query. */
    Reply = 'reply',
    /** Tells a host where to send a member's unreliable messages. */
    Hello = 'hello',
    /** An unreliable message. */
    Datagram = 'datagram',
}

/**
 * Shape definition for packets to a host's discovery port.
 *
 * @category Internal
 */
export const lanQueryPacketShape = defineShape({
    format: exactShape(lanPacketFormat),
    type: exactShape(LanPacketType.Query),
    queryId: '',
});

/**
 * Shape definition for packets between the UDP sockets that hosts and joiners send from.
 *
 * @category Internal
 */
export const lanPeerPacketShape = defineShape(
    unionShape(
        {
            format: exactShape(lanPacketFormat),
            type: exactShape(LanPacketType.Reply),
            queryId: '',
            gamePort: 0,
            advertisement: lanAdvertisementShape,
        },
        {
            format: exactShape(lanPacketFormat),
            type: exactShape(LanPacketType.Hello),
            /** Identifies the reliable connection this packet belongs to. */
            token: '',
        },
        {
            format: exactShape(lanPacketFormat),
            type: exactShape(LanPacketType.Datagram),
            token: '',
            data: unknownShape<JsonCompatibleValue>(),
        },
    ),
);

/**
 * Any LAN UDP packet.
 *
 * @category Internal
 */
export type LanPacket =
    | typeof lanQueryPacketShape.runtimeType
    | typeof lanPeerPacketShape.runtimeType;
