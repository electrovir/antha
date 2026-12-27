import {MessageDelivery} from '@antha/multiplayer-core';
import {assertWrap, check} from '@augment-vir/assert';
import {
    ensureError,
    getObjectTypedValues,
    type JsonCompatibleValue,
    type PartialWithUndefined,
    randomString,
    removeDuplicates,
    type SelectFrom,
    wrapInTry,
} from '@augment-vir/common';
import {type AnyDuration, convertDuration} from 'date-vir';
import {type createSocket, type RemoteInfo, type Socket as UdpSocket} from 'node:dgram';
import {type connect, type createServer, type Server, type Socket} from 'node:net';
import {type networkInterfaces} from 'node:os';
import {
    defineShape,
    exactShape,
    parseJsonWithShape,
    type Shape,
    unionShape,
    unknownShape,
} from 'object-shape-tester';
import {dispatchByType} from './dispatch-by-type.js';
import {type LanBridge, type LanEvent, LanEventType} from './lan-bridge.js';
import {
    type LanAdvertisement,
    lanDiscoveryPort,
    type LanPacket,
    lanPacketFormat,
    LanPacketType,
    lanPeerPacketShape,
    lanQueryPacketShape,
    maxLanDatagramByteCount,
    maxLanQueryIdLength,
} from './lan-protocol.js';

/**
 * Kinds of frames sent over a LAN connection's TCP socket.
 *
 * @category Internal
 */
export enum LanFrameType {
    /** Sent by the host first: the token and UDP port for unreliable messages. */
    Key = 'key',
    Heartbeat = 'heartbeat',
    Data = 'data',
}

/**
 * Shape definition for {@link LanFrame}.
 *
 * @category Internal
 */
export const lanFrameShape = defineShape(
    unionShape(
        {
            type: exactShape(LanFrameType.Key),
            token: '',
            udpPort: 0,
        },
        {
            type: exactShape(LanFrameType.Heartbeat),
        },
        {
            type: exactShape(LanFrameType.Data),
            data: unknownShape<JsonCompatibleValue>(),
        },
    ),
);

/**
 * A frame sent over a LAN connection's TCP socket.
 *
 * @category Internal
 */
export type LanFrame = typeof lanFrameShape.runtimeType;

/** Frames are newline-terminated JSON, and a peer that sends a longer one is cut off. */
const maxFrameLength = 1_048_576;

/** Bounds the memory and file handles that other devices on the network can make a host use. */
const maxHostedConnectionCount = 64;

/**
 * A {@link LanService} connection, in either direction.
 *
 * @category Internal
 */
export type LanConnection = {
    socket: Socket;
    /** The address this side connected to. `undefined` for connections to the hosted room. */
    outgoingAddress: string | undefined;
    /** Identifies the connection's UDP packets, once the host has sent it. */
    token: string | undefined;
    /** Where to send unreliable messages, once known. */
    udpTarget: SelectFrom<RemoteInfo, {address: true; port: true}> | undefined;
    lastHeardAt: number;
    /** Text after the last complete frame. */
    partialFrame: string;
    /**
     * The newest unreliable message that fell back to TCP while the socket was backed up. It's sent
     * once the socket drains, unless a newer one replaces it first.
     */
    waitingUnreliableLine: string | undefined;
    heartbeatIntervalId: ReturnType<typeof setInterval>;
};

/**
 * The sockets of a {@link LanService} while it hosts.
 *
 * @category Internal
 */
export type LanHosting = {
    gamePort: number;
    discoverySocket: UdpSocket;
    server: Server;
};

/**
 * The Node.js functions {@link LanService} uses.
 *
 * @category Internal
 */
export type LanServiceNodeApis = {
    createSocket: typeof createSocket;
    createServer: typeof createServer;
    connect: typeof connect;
    networkInterfaces: typeof networkInterfaces;
};

/**
 * Options for {@link LanService}.
 *
 * @category Internal
 */
export type LanServiceParams = {
    /**
     * Passed in instead of imported, so that importing this package never loads Node.js modules in
     * a browser.
     */
    nodeApis: Readonly<LanServiceNodeApis>;
} & PartialWithUndefined<{
    /** Must match on every device. Defaults to {@link lanDiscoveryPort}. */
    discoveryPort: number;
    /** How often each side of a connection tells the other that it's still there. */
    heartbeatInterval: AnyDuration;
    /**
     * How long a connection may go without hearing from its peer before it closes, and how long
     * connecting may take.
     */
    connectionTimeout: AnyDuration;
    /** Socket failures that no call can reject with, such as a query that couldn't be sent. */
    onError: (error: Error) => void;
}>;

function bindUdpSocket({socket, port}: Readonly<{socket: UdpSocket; port: number}>) {
    return new Promise<void>((resolve, reject) => {
        socket.once('error', reject);
        socket.bind(port, () => {
            socket.off('error', reject);
            resolve();
        });
    });
}

function convertIpv4ToInteger(address: string) {
    return address.split('.').reduce((total, octet) => total * 256 + Number(octet), 0);
}

function findBroadcastAddress({address, netmask}: Readonly<{address: string; netmask: string}>) {
    const broadcast = (convertIpv4ToInteger(address) | ~convertIpv4ToInteger(netmask)) >>> 0;
    return [
        24,
        16,
        8,
        0,
    ]
        .map((shift) => (broadcast >>> shift) & 255)
        .join('.');
}

/** Strips the IPv4-mapped IPv6 prefix that dual-stack TCP servers give IPv4 peers. */
function normalizeAddress(address: string | undefined) {
    return address?.replace(/^::ffff:/, '');
}

function parseLanJson<const CurrentShape extends Shape>({
    json,
    shape,
}: Readonly<{json: string; shape: CurrentShape}>): CurrentShape['runtimeType'] | undefined {
    return wrapInTry(() => parseJsonWithShape(json, shape), {
        fallbackValue: undefined,
    });
}

/**
 * The LAN sockets behind {@link LanBridge}, for Node.js. `@antha/desktop` runs one in its main
 * process for each game window.
 *
 * Discovery uses one UDP port shared by every host on a device. Each room connection is a TCP
 * socket for reliable messages, plus UDP packets between the two sides' own UDP sockets for
 * unreliable ones.
 *
 * @category Main
 */
export class LanService implements LanBridge {
    protected readonly connections = new Map<number, LanConnection>();
    protected readonly connectionIdsByToken = new Map<string, number>();
    /** Added by `onEvent`. */
    protected readonly listeners: ((event: LanEvent) => void)[] = [];
    protected nextConnectionId = 1;
    protected advertisement: LanAdvertisement | undefined;
    protected hosting: Promise<LanHosting> | undefined;
    protected readonly udpSocket: UdpSocket;
    protected udpPort: Promise<number> | undefined;
    protected readonly discoveryPort: number;
    protected readonly connectionTimeout: AnyDuration;
    protected isDestroyed = false;

    constructor(protected readonly params: Readonly<LanServiceParams>) {
        this.discoveryPort = params.discoveryPort ?? lanDiscoveryPort;
        this.connectionTimeout = params.connectionTimeout || {
            seconds: 5,
        };
        this.udpSocket = params.nodeApis.createSocket({
            type: 'udp4',
        });
        this.udpSocket.on('error', (error) => {
            this.reportError(error);
        });
        this.udpSocket.on('message', (message, remote) => {
            this.receivePeerPacket({
                message,
                remote,
            });
        });
    }

    public onEvent(listener: (event: LanEvent) => void) {
        this.listeners.push(listener);
    }

    public async host({advertisement}: Parameters<LanBridge['host']>[0]) {
        const replyByteCount = Buffer.byteLength(
            JSON.stringify({
                format: lanPacketFormat,
                type: LanPacketType.Reply,
                queryId: 'x'.repeat(maxLanQueryIdLength),
                gamePort: 65_535,
                advertisement,
            } satisfies LanPacket),
        );
        if (replyByteCount > maxLanDatagramByteCount) {
            throw new Error(
                `This LAN room's advertisement takes ${replyByteCount} bytes, over the limit of ${maxLanDatagramByteCount}. Shorten its room name or summary.`,
            );
        }

        this.advertisement = advertisement;
        this.hosting ||= this.startHosting().catch((error: unknown) => {
            this.hosting = undefined;
            throw error;
        });

        return {
            gamePort: (await this.hosting).gamePort,
        };
    }

    public async stopHosting() {
        const hosting = this.hosting;
        this.hosting = undefined;
        if (!hosting) {
            return;
        }

        const {discoverySocket, server} = await hosting;
        discoverySocket.close();
        server.close();
        this.connections.forEach((connection) => {
            if (connection.outgoingAddress == undefined) {
                connection.socket.end();
            }
        });
    }

    public async query({queryId, address}: Parameters<LanBridge['query']>[0]) {
        await this.openUdpSocket();
        const text = JSON.stringify({
            format: lanPacketFormat,
            type: LanPacketType.Query,
            queryId,
        } satisfies LanPacket);

        (address ? [address] : this.findBroadcastAddresses()).forEach((targetAddress) => {
            this.sendUdp({
                target: {
                    address: targetAddress,
                    port: this.discoveryPort,
                },
                text,
            });
        });
    }

    /** Connects to a host's game port. */
    public async connect({address, port}: Parameters<LanBridge['connect']>[0]) {
        await this.openUdpSocket();
        const socket = this.params.nodeApis.connect({
            host: address,
            port,
        });

        await new Promise<void>((resolve, reject) => {
            const timeoutId = setTimeout(() => {
                reject(new Error(`Timed out connecting to the LAN host at ${address}:${port}.`));
                socket.destroy();
            }, this.convertToMilliseconds(this.connectionTimeout));
            socket.once('connect', () => {
                clearTimeout(timeoutId);
                resolve();
            });
            socket.once('error', (error) => {
                clearTimeout(timeoutId);
                reject(error);
            });
        });

        if (this.isDestroyed) {
            socket.destroy();
            throw new Error('The LAN service was destroyed while connecting.');
        }

        return {
            connectionId: this.addConnection({
                socket,
                outgoingAddress: assertWrap.isDefined(socket.remoteAddress),
            }),
        };
    }

    public send({connectionId, data, delivery}: Parameters<LanBridge['send']>[0]) {
        const connection = this.connections.get(connectionId);
        if (!connection) {
            return;
        }

        const datagram =
            delivery === MessageDelivery.Unreliable && connection.token && connection.udpTarget
                ? {
                      target: connection.udpTarget,
                      text: JSON.stringify({
                          format: lanPacketFormat,
                          type: LanPacketType.Datagram,
                          token: connection.token,
                          data,
                      } satisfies LanPacket),
                  }
                : undefined;

        if (datagram && Buffer.byteLength(datagram.text) <= maxLanDatagramByteCount) {
            this.sendUdp(datagram);
        } else if (delivery === MessageDelivery.Unreliable && connection.socket.writableNeedDrain) {
            const line = this.encodeFrame({
                type: LanFrameType.Data,
                data,
            });
            if (line) {
                if (!connection.waitingUnreliableLine) {
                    connection.socket.once('drain', () => {
                        connection.socket.write(
                            assertWrap.isDefined(connection.waitingUnreliableLine),
                        );
                        connection.waitingUnreliableLine = undefined;
                    });
                }
                connection.waitingUnreliableLine = line;
            }
        } else {
            this.writeFrame({
                connection,
                frame: {
                    type: LanFrameType.Data,
                    data,
                },
            });
        }
    }

    public close({connectionId}: Parameters<LanBridge['close']>[0]) {
        this.connections.get(connectionId)?.socket.end();
    }

    /** Closes every socket and stops sending events. The service can't be used afterwards. */
    public async destroy() {
        this.isDestroyed = true;
        await this.stopHosting();
        this.connections.forEach((connection) => {
            /**
             * Cleared here too, since the socket's close event comes after the UDP socket below
             * closes.
             */
            clearInterval(connection.heartbeatIntervalId);
            connection.socket.destroy();
        });
        this.udpSocket.close();
    }

    /** Passes the error to `onError`. */
    protected reportError(error: unknown) {
        this.params.onError?.(ensureError(error));
    }

    /** Sends the event to every `onEvent` listener. */
    protected emit(event: Readonly<LanEvent>) {
        if (this.isDestroyed) {
            return;
        }
        this.listeners.forEach((listener) => {
            listener(event);
        });
    }

    /** For Node.js timers. */
    protected convertToMilliseconds(duration: Readonly<AnyDuration>) {
        return convertDuration(duration, {
            milliseconds: true,
        }).milliseconds;
    }

    /** Binds the UDP socket on first use. Resolves to its port. */
    protected openUdpSocket() {
        this.udpPort ||= bindUdpSocket({
            socket: this.udpSocket,
            port: 0,
        }).then(() => {
            this.udpSocket.setBroadcast(true);
            return this.udpSocket.address().port;
        });
        return this.udpPort;
    }

    /**
     * Reports send failures to `onError`, including the synchronous throws that `send` makes for a
     * closed socket or an invalid port from the network.
     */
    protected sendUdp({
        socket = this.udpSocket,
        target,
        text,
    }: Readonly<{
        socket?: UdpSocket | undefined;
        target: Readonly<SelectFrom<RemoteInfo, {address: true; port: true}>>;
        text: string;
    }>) {
        try {
            socket.send(text, target.port, target.address, (error) => {
                if (error) {
                    this.reportError(error);
                }
            });
        } catch (error) {
            this.reportError(error);
        }
    }

    /**
     * Each local IPv4 network's broadcast address, or the limited broadcast address when there are
     * none.
     */
    protected findBroadcastAddresses() {
        const addresses = removeDuplicates(
            getObjectTypedValues(this.params.nodeApis.networkInterfaces())
                .flat()
                .filter(check.isDefined)
                .filter((info) => info.family === 'IPv4' && !info.internal)
                .map(findBroadcastAddress),
        );

        return addresses.length
            ? addresses
            : [
                  '255.255.255.255',
              ];
    }

    /** Opens the discovery socket and the game port's server. */
    protected async startHosting(): Promise<LanHosting> {
        const udpPort = await this.openUdpSocket();
        const discoverySocket = this.params.nodeApis.createSocket({
            type: 'udp4',
            reuseAddr: true,
        });
        try {
            await bindUdpSocket({
                socket: discoverySocket,
                port: this.discoveryPort,
            });
        } catch (error) {
            discoverySocket.close();
            throw error;
        }
        discoverySocket.on('error', (error) => {
            this.reportError(error);
        });

        const server = this.params.nodeApis.createServer((socket) => {
            this.addConnection({
                socket,
                hostUdpPort: udpPort,
            });
        });
        server.maxConnections = maxHostedConnectionCount;
        server.on('error', (error) => {
            this.reportError(error);
        });
        const gamePort = await new Promise<number>((resolve, reject) => {
            server.once('error', reject);
            server.listen(0, () => {
                server.off('error', reject);
                resolve(assertWrap.isNotString(assertWrap.isDefined(server.address())).port);
            });
        }).catch((error: unknown) => {
            discoverySocket.close();
            throw error;
        });

        discoverySocket.on('message', (message, remote) => {
            const query = parseLanJson({
                json: message.toString(),
                shape: lanQueryPacketShape,
            });
            if (!query || query.queryId.length > maxLanQueryIdLength) {
                return;
            }

            this.sendUdp({
                socket: discoverySocket,
                target: remote,
                text: JSON.stringify({
                    format: lanPacketFormat,
                    type: LanPacketType.Reply,
                    queryId: query.queryId,
                    gamePort,
                    /** Always set, because only `host` starts hosting. */
                    advertisement: assertWrap.isDefined(this.advertisement),
                } satisfies LanPacket),
            });
        });

        return {
            gamePort,
            discoverySocket,
            server,
        };
    }

    /** Handles a UDP packet on the connection socket. Ignores malformed and unknown ones. */
    protected receivePeerPacket({
        message,
        remote,
    }: Readonly<{message: Readonly<Buffer>; remote: Readonly<RemoteInfo>}>) {
        const packet =
            message.byteLength <= maxLanDatagramByteCount
                ? parseLanJson({
                      json: message.toString(),
                      shape: lanPeerPacketShape,
                  })
                : undefined;
        if (!packet) {
            return;
        }

        /**
         * Points the token's connection's unreliable messages at the packet's sender. Returns the
         * connection's id, or `undefined` when the token is unknown or the packet didn't come from
         * the connection's peer, so a device that overhears a token can't take over the
         * connection.
         */
        const updateUdpTarget = (token: string) => {
            const connectionId = this.connectionIdsByToken.get(token);
            const connection =
                connectionId == undefined ? undefined : this.connections.get(connectionId);
            if (
                !connection ||
                normalizeAddress(remote.address) !==
                    normalizeAddress(connection.socket.remoteAddress)
            ) {
                return undefined;
            }
            connection.udpTarget = {
                address: remote.address,
                port: remote.port,
            };
            return connectionId;
        };

        dispatchByType(packet, {
            [LanPacketType.Reply]: ({queryId, gamePort, advertisement}) => {
                this.emit({
                    type: LanEventType.HostFound,
                    queryId,
                    address: remote.address,
                    gamePort,
                    advertisement,
                });
            },
            [LanPacketType.Hello]({token}) {
                updateUdpTarget(token);
            },
            [LanPacketType.Datagram]: ({token, data}) => {
                const connectionId = updateUdpTarget(token);
                if (connectionId != undefined) {
                    this.emit({
                        type: LanEventType.MessageReceived,
                        connectionId,
                        data,
                    });
                }
            },
        });
    }

    /** Tracks a connected socket and starts its heartbeat. Returns the new connection's id. */
    protected addConnection({
        socket,
        hostUdpPort,
        outgoingAddress,
    }: Readonly<
        {socket: Socket} & PartialWithUndefined<{hostUdpPort: number; outgoingAddress: string}>
    >) {
        const connectionId = this.nextConnectionId;
        this.nextConnectionId++;
        const timeout = this.convertToMilliseconds(this.connectionTimeout);

        const connection: LanConnection = {
            socket,
            outgoingAddress,
            token: undefined,
            udpTarget: undefined,
            lastHeardAt: Date.now(),
            partialFrame: '',
            waitingUnreliableLine: undefined,
            heartbeatIntervalId: setInterval(
                () => {
                    if (Date.now() - connection.lastHeardAt > timeout) {
                        socket.destroy();
                        return;
                    }
                    this.writeFrame({
                        connection,
                        frame: {
                            type: LanFrameType.Heartbeat,
                        },
                    });
                    /** Repeated in case an earlier one was lost. */
                    this.sendHello(connection);
                },
                this.convertToMilliseconds(
                    this.params.heartbeatInterval || {
                        seconds: 1,
                    },
                ),
            ),
        };
        this.connections.set(connectionId, connection);

        socket.setNoDelay(true);
        socket.setEncoding('utf8');
        socket.on('data', (text: string) => {
            this.receiveText({
                connectionId,
                connection,
                text,
            });
        });
        socket.on('error', (error) => {
            this.reportError(error);
        });
        socket.on('close', () => {
            clearInterval(connection.heartbeatIntervalId);
            this.connections.delete(connectionId);
            if (connection.token) {
                this.connectionIdsByToken.delete(connection.token);
            }
            this.emit({
                type: LanEventType.ConnectionClosed,
                connectionId,
            });
        });

        if (hostUdpPort != undefined) {
            connection.token = randomString(32);
            this.connectionIdsByToken.set(connection.token, connectionId);
            this.writeFrame({
                connection,
                frame: {
                    type: LanFrameType.Key,
                    token: connection.token,
                    udpPort: hostUdpPort,
                },
            });
            this.emit({
                type: LanEventType.ConnectionOpened,
                connectionId,
            });
        }

        return connectionId;
    }

    /** Only members send hellos: the host learns their UDP address from them. */
    protected sendHello(connection: Readonly<LanConnection>) {
        if (connection.outgoingAddress != undefined && connection.token && connection.udpTarget) {
            this.sendUdp({
                target: connection.udpTarget,
                text: JSON.stringify({
                    format: lanPacketFormat,
                    type: LanPacketType.Hello,
                    token: connection.token,
                } satisfies LanPacket),
            });
        }
    }

    /** Reports frames over the size limit to `onError` and returns `undefined` for them. */
    protected encodeFrame(frame: Readonly<LanFrame>) {
        const text = JSON.stringify(frame);
        if (text.length > maxFrameLength) {
            this.reportError(
                new Error(
                    `A LAN message of ${text.length} characters is over the limit of ${maxFrameLength}.`,
                ),
            );
            return undefined;
        }
        return `${text}\n`;
    }

    /** Reports frames over the size limit to `onError` instead of sending them. */
    protected writeFrame({
        connection,
        frame,
    }: Readonly<{connection: Readonly<LanConnection>; frame: Readonly<LanFrame>}>) {
        const line = this.encodeFrame(frame);
        if (line && connection.socket.writable) {
            connection.socket.write(line);
        }
    }

    /**
     * Handles TCP data, which can split or join frames anywhere. Cuts off a peer that sends
     * malformed frames.
     */
    protected receiveText({
        connectionId,
        connection,
        text,
    }: Readonly<{connectionId: number; connection: LanConnection; text: string}>) {
        const lines = `${connection.partialFrame}${text}`.split('\n');
        connection.partialFrame = assertWrap.isDefined(lines.at(-1));
        const frames = lines.slice(0, -1).map((line) => {
            return parseLanJson({
                json: line,
                shape: lanFrameShape,
            });
        });

        if (connection.partialFrame.length > maxFrameLength || !frames.every(check.isDefined)) {
            connection.socket.destroy();
            return;
        }

        frames.forEach((frame) => {
            connection.lastHeardAt = Date.now();
            dispatchByType(frame, {
                [LanFrameType.Key]: ({token, udpPort}) => {
                    if (
                        connection.outgoingAddress == undefined ||
                        !check.isInBounds(udpPort, {
                            min: 1,
                            max: 65_535,
                        })
                    ) {
                        connection.socket.destroy();
                        return;
                    }
                    connection.token = token;
                    connection.udpTarget = {
                        address: connection.outgoingAddress,
                        port: udpPort,
                    };
                    this.connectionIdsByToken.set(token, connectionId);
                    this.sendHello(connection);
                },
                [LanFrameType.Heartbeat]() {},
                [LanFrameType.Data]: ({data}) => {
                    this.emit({
                        type: LanEventType.MessageReceived,
                        connectionId,
                        data,
                    });
                },
            });
        });
    }
}
