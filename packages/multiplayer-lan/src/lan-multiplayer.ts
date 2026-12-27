import {
    type MultiplayerClientRooms,
    type MultiplayerProviders,
    type MultiplayerTransportParams,
    type RoomId,
} from '@antha/multiplayer-core';
import {
    type JsonCompatibleValue,
    type PartialWithUndefined,
    randomString,
    wait,
} from '@augment-vir/common';
import {type AnyDuration} from 'date-vir';
import {dispatchByType} from './dispatch-by-type.js';
import {type LanBridge, LanEventType} from './lan-bridge.js';
import {LanHostConnection} from './lan-host-connection.js';
import {LanMemberConnection} from './lan-member-connection.js';
import {
    findLanIncompatibility,
    type LanAdvertisement,
    type LanIncompatibility,
    type LanSummary,
} from './lan-protocol.js';
import {type LanRoomContext} from './lan-room-frames.js';

/** Spreads out queries from devices that start browsing at the same moment. */
const maxQueryJitter = {
    milliseconds: 250,
} as const satisfies AnyDuration;

/** Hosts that miss this many room polls in a row are dropped. */
const maxMissedPolls = 3;

/**
 * A LAN host found by browsing or by {@link LanMultiplayer.findHost}.
 *
 * @category Internal
 */
export type LanHost = LanAdvertisement & {
    address: string;
    gamePort: number;
    /** `undefined` when this game build can join. */
    incompatibility: LanIncompatibility | undefined;
};

/**
 * Options for {@link LanMultiplayer}.
 *
 * @category Internal
 */
export type LanMultiplayerParams = {
    /** Usually `lanBridge`, which is `undefined` outside `@antha/desktop`. */
    bridge: LanBridge;
    /** Must match the `gameId` given to `MultiplayerRoomController`. */
    gameId: string;
    /**
     * Change it whenever the game's network messages change, so old and new builds can't join each
     * other.
     */
    protocolVersion: number;
} & PartialWithUndefined<{
    /** Joiners must also have the same content version, such as a mod list or data version. */
    contentVersion: string;
    /** See {@link LanSummary}. */
    summary: LanSummary;
    /** How long each room poll waits for hosts to answer. */
    replyWindow: AnyDuration;
}>;

/**
 * LAN multiplayer for `MultiplayerRoomController`: pass {@link LanMultiplayer.providers} to its
 * `initMultiplayer`. Room polls (`startRoomUpdates`) broadcast discovery queries to the local
 * networks. Joining a room that a poll or {@link LanMultiplayer.findHost} found connects to its
 * host. Joining any other room hosts it.
 *
 * Room lists only include hosts this build can join. Use {@link LanMultiplayer.getHosts} for every
 * host, with their summaries and incompatibilities.
 *
 * Members reconnect to their host whenever the connection drops, firing `lostHost` and then
 * `connectedToHost`, until the host rejects them or ends the room.
 *
 * @category Main
 */
export class LanMultiplayer {
    protected readonly hosts = new Map<
        RoomId,
        {
            host: Omit<LanHost, 'incompatibility'>;
            missedPollCount: number;
        }
    >();
    /** The rooms that answered each pending query. */
    protected readonly answersByQueryId = new Map<string, Set<RoomId>>();
    protected readonly manualAddresses = new Set<string>();
    protected readonly context: LanRoomContext;
    protected summary: LanSummary;
    /**
     * Opened rooms that aren't destroyed yet, newest last. Only the newest is advertised and gets
     * new connections. The controller keeps the previous room until a new one finishes joining, so
     * the previous one takes over again if the new one fails.
     */
    protected openHosts: LanHostConnection<any>[] = [];

    /** Room discovery and transport for `MultiplayerRoomController.initMultiplayer`. */
    public readonly providers: MultiplayerProviders;

    constructor(protected readonly params: Readonly<LanMultiplayerParams>) {
        this.summary = params.summary || {};
        this.context = {
            bridge: params.bridge,
            versions: {
                gameId: params.gameId,
                protocolVersion: params.protocolVersion,
                contentVersion: params.contentVersion || '',
            },
            getSummary: () => this.summary,
            routes: new Map(),
            releaseHost: (host) => {
                const wasActive = host === this.getActiveHost();
                this.openHosts = this.openHosts.filter((openHost) => openHost !== host);
                const activeHost = this.getActiveHost();

                if (!wasActive) {
                    return;
                } else if (activeHost) {
                    void activeHost.advertise();
                } else {
                    void params.bridge.stopHosting();
                }
            },
        };
        this.providers = {
            listRooms: async (gameId) => {
                this.assertGameId(gameId);
                await wait({
                    milliseconds: Math.random() * maxQueryJitter.milliseconds,
                });
                const answers = await this.poll([
                    undefined,
                    ...this.manualAddresses,
                ]);
                this.hosts.forEach((entry, roomId) => {
                    if (answers.has(roomId)) {
                        return;
                    }
                    entry.missedPollCount++;
                    if (entry.missedPollCount >= maxMissedPolls) {
                        this.hosts.delete(roomId);
                    }
                });

                return this.getHosts()
                    .filter((host) => !host.incompatibility)
                    .reduce<MultiplayerClientRooms>((rooms, host) => {
                        return {
                            ...rooms,
                            [host.roomId]: {
                                roomId: host.roomId,
                                roomName: host.roomName,
                                clientCount: host.clientCount,
                                hasRoomPassword: host.hasRoomPassword,
                            },
                        };
                    }, {});
            },
            createTransport: <Message extends JsonCompatibleValue>(
                transportParams: Readonly<MultiplayerTransportParams<Message>>,
            ) => {
                this.assertGameId(transportParams.gameId);
                const found = this.hosts.get(transportParams.room.roomId);

                if (found) {
                    const member = new LanMemberConnection<Message>(
                        this.context,
                        transportParams,
                        found.host,
                    );
                    return {
                        connection: member,
                        async open() {
                            await member.join();
                        },
                    };
                }

                const host = new LanHostConnection<Message>(this.context, transportParams);
                return {
                    connection: host,
                    open: async () => {
                        this.openHosts = [
                            ...this.openHosts,
                            host,
                        ];
                        await host.open();
                    },
                };
            },
        };

        params.bridge.onEvent(async (event) => {
            await dispatchByType(event, {
                [LanEventType.HostFound]: ({queryId, address, gamePort, advertisement}) => {
                    const answers = this.answersByQueryId.get(queryId);
                    const known = this.hosts.get(advertisement.roomId)?.host;
                    if (
                        !answers ||
                        this.openHosts.some((host) => host.roomId === advertisement.roomId) ||
                        /**
                         * Anyone on the network can answer with another host's room id, so a listed
                         * room keeps its first address until it expires.
                         */
                        (known && (known.address !== address || known.gamePort !== gamePort))
                    ) {
                        return;
                    }
                    answers.add(advertisement.roomId);
                    this.hosts.set(advertisement.roomId, {
                        host: {
                            ...advertisement,
                            address,
                            gamePort,
                        },
                        missedPollCount: 0,
                    });
                },
                [LanEventType.ConnectionOpened]: ({connectionId}) => {
                    const activeHost = this.getActiveHost();
                    if (activeHost) {
                        activeHost.addJoiningConnection(connectionId);
                    } else {
                        params.bridge.close({
                            connectionId,
                        });
                    }
                },
                [LanEventType.MessageReceived]: async ({connectionId, data}) => {
                    await this.context.routes.get(connectionId)?.onMessage(data);
                },
                [LanEventType.ConnectionClosed]: async ({connectionId}) => {
                    const route = this.context.routes.get(connectionId);
                    this.context.routes.delete(connectionId);
                    await route?.onClose();
                },
            });
        });
    }

    /**
     * Every host that answered a recent room poll or {@link LanMultiplayer.findHost}, including ones
     * this build can't join.
     */
    public getHosts(): LanHost[] {
        return [...this.hosts.values()].map(({host}) => {
            return {
                ...host,
                incompatibility: findLanIncompatibility({
                    local: this.context.versions,
                    remote: host,
                }),
            };
        });
    }

    /**
     * Asks one address directly, for networks that block broadcasts. Resolves to the host that
     * answered, or `undefined` if none did in time. Later room polls keep asking the address too.
     * To join the host, pass its room to `MultiplayerRoomController.joinOrCreateRoom`.
     */
    public async findHost({address}: Readonly<{address: string}>) {
        this.manualAddresses.add(address);
        const answers = await this.poll([
            address,
        ]);
        return this.getHosts().find((host) => answers.has(host.roomId));
    }

    /** Replaces the summary of the hosted room, and of rooms hosted later. */
    public async setSummary(summary: Readonly<LanSummary>) {
        this.summary = summary;
        await this.getActiveHost()?.advertise();
    }

    /** The hosted room that gets new connections. */
    protected getActiveHost() {
        return this.openHosts.at(-1);
    }

    /** Throws when the controller's game id isn't the one this was created for. */
    protected assertGameId(gameId: string) {
        if (gameId !== this.params.gameId) {
            throw new Error(
                `LanMultiplayer was created for game '${this.params.gameId}' but used for '${gameId}'.`,
            );
        }
    }

    /**
     * Queries each address, or the broadcast addresses for `undefined`, and waits for answers.
     * Resolves to the ids of the rooms that answered.
     */
    protected async poll(addresses: ReadonlyArray<string | undefined>) {
        const queryId = randomString(32);
        const answers = new Set<RoomId>();
        this.answersByQueryId.set(queryId, answers);

        await Promise.all(
            addresses.map(async (address) => {
                await this.params.bridge.query({
                    queryId,
                    address,
                });
            }),
        );
        await wait(
            this.params.replyWindow || {
                milliseconds: 750,
            },
        );
        this.answersByQueryId.delete(queryId);

        return answers;
    }
}
