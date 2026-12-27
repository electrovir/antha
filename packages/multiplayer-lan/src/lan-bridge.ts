import {MessageDelivery} from '@antha/multiplayer-core';
import {type JsonCompatibleValue} from '@augment-vir/common';
import {defineShape, enumShape, optionalShape, unknownShape} from 'object-shape-tester';
import {type LanAdvertisement, lanAdvertisementShape} from './lan-protocol.js';

/**
 * Kinds of {@link LanEvent}.
 *
 * @category Internal
 */
export enum LanEventType {
    /** A host answered a query. */
    HostFound = 'host-found',
    /** A joiner connected to the hosted room. Outgoing connections come from `LanBridge.connect`. */
    ConnectionOpened = 'connection-opened',
    MessageReceived = 'message-received',
    /** Fires for every connection, whichever side closed it. */
    ConnectionClosed = 'connection-closed',
}

/**
 * Something that happened on the LAN.
 *
 * @category Internal
 */
export type LanEvent =
    | {
          type: LanEventType.HostFound;
          queryId: string;
          /** The IPv4 address the reply came from. */
          address: string;
          gamePort: number;
          advertisement: LanAdvertisement;
      }
    | {
          type: LanEventType.ConnectionOpened;
          connectionId: number;
      }
    | {
          type: LanEventType.MessageReceived;
          connectionId: number;
          data: JsonCompatibleValue;
      }
    | {
          type: LanEventType.ConnectionClosed;
          connectionId: number;
      };

/**
 * Shape definitions for the params of each {@link LanBridge} method, for checking calls that cross
 * into the process that owns the sockets.
 *
 * @category Internal
 */
export const lanBridgeParamShapes = {
    host: defineShape({
        advertisement: lanAdvertisementShape,
    }),
    query: defineShape({
        queryId: '',
        /** Queries every local network's broadcast address when omitted. */
        address: optionalShape('', {
            alsoUndefined: true,
        }),
    }),
    connect: defineShape({
        address: '',
        port: 0,
    }),
    send: defineShape({
        connectionId: 0,
        data: unknownShape<JsonCompatibleValue>(),
        delivery: enumShape(MessageDelivery),
    }),
    close: defineShape({
        connectionId: 0,
    }),
};

/**
 * The connection between game code and the process that owns the LAN sockets. In `@antha/desktop`
 * this is {@link lanBridge}; in Node.js it is a `LanService`.
 *
 * @category Internal
 */
export type LanBridge = {
    /**
     * Starts answering discovery queries with this advertisement and accepting connections on the
     * returned port. Calling it again while hosting only replaces the advertisement.
     */
    host(params: Readonly<typeof lanBridgeParamShapes.host.runtimeType>): Promise<{
        gamePort: number;
    }>;
    /** Stops answering queries and closes every connection to the hosted room. */
    stopHosting(): Promise<void>;
    /** Answers arrive as {@link LanEventType.HostFound} events. */
    query(params: Readonly<typeof lanBridgeParamShapes.query.runtimeType>): Promise<void>;
    /** Connects to a host's game port, from a {@link LanEventType.HostFound} event. */
    connect(params: Readonly<typeof lanBridgeParamShapes.connect.runtimeType>): Promise<{
        connectionId: number;
    }>;
    /** Does nothing when the connection is already closed. */
    send(params: Readonly<typeof lanBridgeParamShapes.send.runtimeType>): void;
    /** Sends everything already queued first. */
    close(params: Readonly<typeof lanBridgeParamShapes.close.runtimeType>): void;
    /** Every kind of event goes to every listener. */
    onEvent(listener: (event: LanEvent) => void): void;
};

/**
 * The `window` property the `@antha/desktop` preload script puts {@link LanBridge} on, only when the
 * desktop config enables LAN multiplayer.
 *
 * @category Internal
 */
export const lanBridgeGlobalKey = 'antha-lan';

/**
 * The IPC channel each {@link LanBridge} method uses.
 *
 * @category Internal
 */
export const lanBridgeIpcChannels = {
    host: 'antha-lan:host',
    stopHosting: 'antha-lan:stop-hosting',
    query: 'antha-lan:query',
    connect: 'antha-lan:connect',
    send: 'antha-lan:send',
    close: 'antha-lan:close',
    onEvent: 'antha-lan:event',
} as const satisfies Record<keyof LanBridge, string>;

/**
 * The LAN sockets of the `@antha/desktop` app, or `undefined` outside it (browsers can't open UDP
 * sockets) and when its config doesn't set `enableLan`. Importing this never pulls in Electron or
 * Node code.
 *
 * @category Main
 */
export const lanBridge = (
    globalThis satisfies object as Partial<Record<typeof lanBridgeGlobalKey, LanBridge>>
)[lanBridgeGlobalKey];
