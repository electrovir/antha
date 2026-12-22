import {
    createMultiplayerRoomHandler,
    multiplayerApi,
    multiplayerConnectWebSocket,
    multiplayerGameIdHeader,
    multiplayerHealthEndpoint,
    multiplayerRoomsEndpoint,
    multiplayerRootEndpoint,
    type MultiplayerRoomHandler,
} from '@antha/multiplayer-core';
import {check} from '@augment-vir/assert';
import {callAsynchronously, ensureArray} from '@augment-vir/common';
import {
    AnyOrigin,
    checkOriginRequirement,
    HttpMethod,
    HttpStatus,
    originRequirementShape,
    type BaseSearchParams,
} from '@rest-vir/api';
import {
    createApiImplementor,
    defaultServerLogger,
    implementApi,
    silentServerLogger,
    type ServerLogger,
} from '@rest-vir/host';
import {
    defineShape,
    nullableShape,
    optionalShape,
    recordShape,
    unionShape,
    unsafeShape,
} from 'object-shape-tester';

/**
 * Shape definition for {@link MultiplayerServerOptions}.
 *
 * @category Internal
 */
export const multiplayerServerOptionsShape = defineShape({
    /**
     * The Multiplayer server's logger.
     *
     * For help setting this, see any of the following from `@rest-vir/host`:
     *
     * - `silentServerLogger`
     * - `defaultServerLogger`
     * - `createServerLogger`
     */
    logger: nullableShape(
        unsafeShape<ServerLogger>({
            error: defaultServerLogger.error,
            info: silentServerLogger.info,
        }),
    ),
    backendOrigin: nullableShape(''),
    /** The server's supported list of games. */
    games: unionShape(
        {
            /**
             * Allow specific games by id. If a game id is not matched, the below `default`
             * requirement is checked. If no game id is matched and there is no specified `default`
             * requirement, the request is blocked.
             *
             * If a game id's origin requirement is `undefined`, it is not considered a match.
             */
            byId: recordShape({
                keys: '',
                values: originRequirementShape,
            }),
            /**
             * The default requirement for all unmatched game ids. If this is omitted or
             * `undefined`, all unmatched game ids are blocked.
             */
            default: optionalShape(originRequirementShape, {
                alsoUndefined: true,
            }),
        },
        {
            byId: optionalShape(
                recordShape({
                    keys: '',
                    values: originRequirementShape,
                }),
                {
                    alsoUndefined: true,
                },
            ),
            default: originRequirementShape,
        },
    ),
});

/**
 * Multiplayer server options.
 *
 * @category Internal
 */
export type MultiplayerServerOptions = typeof multiplayerServerOptionsShape.runtimeType;

/**
 * Internal state for the multiplayer server.
 *
 * @category Internal
 */
export type MultiplayerServerState = {
    roomHandler: MultiplayerRoomHandler;
    logger: ServerLogger;
};

/**
 * The default logger for {@link ImplementedMultiplayerApi}.
 *
 * @category Internal
 */
export const defaultMultiplayerApiLogger: ServerLogger = {
    error: defaultServerLogger.error,
    info: silentServerLogger.info,
};

/**
 * Per-request host context derived from the multiplayer API request.
 *
 * @category Internal
 */
export type MultiplayerHostContext = {
    /** Game id associated with the request or WebSocket connection. */
    gameId: string;
};

/**
 * The implemented API returned from {@link implementMultiplayerApi}.
 *
 * @category Internal
 */
export type ImplementedMultiplayerApi = ReturnType<typeof implementMultiplayerApi>['api'];

/**
 * Implements the multiplayer API.
 *
 * @category Internal
 */
export function implementMultiplayerApi(
    /** Server options. Any external mutations made to this object will be picked up by the server. */
    options: Readonly<MultiplayerServerOptions>,
) {
    const logger = options.logger || defaultMultiplayerApiLogger;
    const roomHandler = createMultiplayerRoomHandler({
        logger,
    });

    const serverState: MultiplayerServerState = {
        roomHandler,
        logger,
    };
    const implementor = createApiImplementor<MultiplayerHostContext>()(multiplayerApi);

    const api = implementApi<MultiplayerHostContext>()(multiplayerApi, {
        serverLogger: serverState.logger,
        customHeaders: [
            multiplayerGameIdHeader,
        ],
        clientOriginRequirement: AnyOrigin,
        async createHostContext({
            searchParams,
            endpointDefinition,
            webSocketDefinition,
            requestHeaders,
        }) {
            const definition = endpointDefinition || webSocketDefinition;

            if (!definition) {
                return {
                    reject: {
                        statusCode: HttpStatus.NotFound,
                    },
                };
            }

            const gameId = extractGameId(searchParams);
            const isOriginAccepted =
                gameId &&
                (await checkOriginRequirement(
                    extractOrigin(requestHeaders),
                    /** An inherited key like `constructor` would run as an origin requirement. */
                    (options.games.byId &&
                        Object.hasOwn(options.games.byId, gameId) &&
                        options.games.byId[gameId]) ||
                        options.games.default,
                ));

            if (
                multiplayerRootEndpoint.path === definition.path ||
                multiplayerHealthEndpoint.path === definition.path
            ) {
                return {
                    context: {
                        gameId: isOriginAccepted ? gameId : '',
                    },
                };
            } else if (!gameId) {
                serverState.logger.error(new TypeError(`Invalid game ID: '${gameId}'`));
                return {
                    reject: {
                        statusCode: HttpStatus.Unauthorized,
                    },
                };
            } else if (isOriginAccepted) {
                return {
                    context: {
                        gameId,
                    },
                };
            } else {
                serverState.logger.error(
                    new TypeError(`Origin check failed for game: '${gameId}'`),
                );
                return {
                    reject: {
                        statusCode: HttpStatus.Unauthorized,
                    },
                };
            }
        },
        endpoints: [
            implementor.implementEndpoint(multiplayerRootEndpoint, {
                [HttpMethod.Get]() {
                    return {
                        [HttpStatus.Ok]: {
                            responseData: 'ok',
                        },
                    };
                },
            }),
            implementor.implementEndpoint(multiplayerHealthEndpoint, {
                [HttpMethod.Get]({context}) {
                    return {
                        [HttpStatus.Ok]: {
                            headers: context.gameId
                                ? {
                                      [multiplayerGameIdHeader]: encodeURIComponent(context.gameId),
                                  }
                                : {},
                            responseData: 'ok',
                        },
                    };
                },
            }),
            implementor.implementEndpoint(multiplayerRoomsEndpoint, {
                [HttpMethod.Get]({context}) {
                    return {
                        [HttpStatus.Ok]: {
                            responseData: roomHandler.getRoomsForFetching(context.gameId),
                        },
                    };
                },
            }),
        ],
        webSockets: [
            implementor.implementWebSocket(multiplayerConnectWebSocket, {
                message({message, webSocket, context}) {
                    roomHandler.enqueueMessage({
                        gameId: context.gameId,
                        message,
                        transport: webSocket,
                    });
                    void callAsynchronously(() => roomHandler.processQueue());
                },
                close({context}) {
                    roomHandler.updateRoomsForFetching(context.gameId);
                },
            }),
        ],
    });

    return {
        serverState,
        api,
    };
}

function extractGameId({gameId}: Readonly<BaseSearchParams>): string | undefined {
    const firstGameId = ensureArray(gameId)[0];

    return check.isString(firstGameId) ? firstGameId : undefined;
}

function extractOrigin({
    origin,
}: Readonly<Record<string, string | string[] | undefined>>): string | undefined {
    const firstOrigin = ensureArray(origin)[0];

    return check.isString(firstOrigin) ? firstOrigin : undefined;
}
