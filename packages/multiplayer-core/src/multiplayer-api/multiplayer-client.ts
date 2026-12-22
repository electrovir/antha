import {check} from '@augment-vir/assert';
import {findDevServerPort, HttpMethod, RestVirClient, type FindPortOptions} from '@rest-vir/api';
import {buildUrl} from 'url-vir';
import {
    createTimeoutSignal,
    type MultiplayerConnectionTimeoutOptions,
} from './connection-timeout.js';
import {
    defaultMultiplayerApiOrigin,
    multiplayerApi,
    multiplayerGameIdHeader,
    multiplayerHealthEndpoint,
} from './multiplayer-api.js';

/**
 * The output from {@link createMultiplayerApiClient}, regardless of what the given `serverOrigin`
 * is.
 *
 * @category Main
 */
export type MultiplayerApiClient = Awaited<ReturnType<typeof createMultiplayerApiClient>>;

/**
 * Creates an API client for accessing the multiplayer server at the given origin.
 *
 * @category Main
 */
export async function createMultiplayerApiClient({
    backendOrigin,
    gameId,
    portScanOptions,
    timeout,
}: {
    backendOrigin?: string | undefined;
    /**
     * Limit port discovery to servers that accept this game. Browsers send no `Origin` header when
     * the page and the server share an origin, so discovery then only finds servers that accept
     * this game without one.
     */
    gameId?: string | undefined;
    /**
     * Set to `undefined` or `false` to disable port scanning. Set to `true` to enable port
     * scanning. Set to an options object to configure port scanning.
     */
    portScanOptions: undefined | Omit<FindPortOptions, 'startOrigin'> | boolean;
} & MultiplayerConnectionTimeoutOptions) {
    const initialOrigin = backendOrigin || defaultMultiplayerApiOrigin;
    const encodedGameId = gameId && encodeURIComponent(gameId);
    const customPortScanOptions = check.isBoolean(portScanOptions) ? undefined : portScanOptions;
    const abortSignal = createTimeoutSignal(timeout);

    const foundPort = portScanOptions
        ? await findDevServerPort(multiplayerApi, {
              startOrigin: initialOrigin,
              timeout,
              ...customPortScanOptions,
              async fetchOverride(url, requestInit, endpoint) {
                  const probeUrl = encodedGameId
                      ? buildUrl(url, {
                            pathname: multiplayerHealthEndpoint.path,
                            search: {
                                gameId: encodedGameId,
                            },
                        }).href
                      : url;
                  const probeRequestInit: RequestInit = {
                      ...requestInit,
                      /**
                       * The server answers `OPTIONS` without running the endpoint, so only a `GET`
                       * returns the game id header.
                       */
                      ...(encodedGameId
                          ? {
                                method: HttpMethod.Get,
                            }
                          : {}),
                      signal: abortSignal || null,
                  };

                  const response = customPortScanOptions?.fetchOverride
                      ? await customPortScanOptions.fetchOverride(
                            probeUrl,
                            probeRequestInit,
                            encodedGameId ? multiplayerHealthEndpoint : endpoint,
                        )
                      : await globalThis.fetch(probeUrl, probeRequestInit);
                  return encodedGameId &&
                      response.headers.get(multiplayerGameIdHeader) !== encodedGameId
                      ? Response.error()
                      : response;
              },
          })
        : undefined;

    return new RestVirClient(multiplayerApi, foundPort?.origin || initialOrigin);
}
