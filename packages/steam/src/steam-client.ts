import {getOrSetFromMap, mapObjectValues} from '@augment-vir/common';
import {type SteamApi, steamApi} from './steam-api.js';
import {type SteamBridge} from './steam-bridge.js';
import {type SteamEvent, type SteamEventData, type SteamEventType} from './steam-event.js';
import {
    type SteamApiDefinition,
    type SteamMethodDefinition,
    type SteamMethodParams,
    type SteamMethodResult,
} from './steam-method.js';

/**
 * A callable version of a method definition. Methods without params take no argument.
 *
 * @category Internal
 */
export type SteamClientMethod<Method extends SteamMethodDefinition> = (
    ...args: keyof SteamMethodParams<Method> extends never
        ? []
        : [params: Readonly<SteamMethodParams<Method>>]
) => Promise<SteamMethodResult<Method>>;

/**
 * Callable versions of every method in a definition.
 *
 * @category Internal
 */
export type SteamClientMethods<Api extends SteamApiDefinition> = {
    [Group in keyof Api]: {
        [Method in keyof Api[Group]]: SteamClientMethod<Api[Group][Method]>;
    };
};

/**
 * Everything a game can do with Steam.
 *
 * @category Internal
 */
export type SteamClient = SteamClientMethods<SteamApi> & {
    /**
     * Listens to one type of Steam event.
     *
     * @returns A function that removes the listener.
     */
    listen: <const Type extends SteamEventType>(
        type: Type,
        listener: (data: SteamEventData[Type]) => void,
    ) => () => void;
};

/**
 * Creates a typed client on top of a bridge. Games use the ready-made `steam` instead. Tests can
 * use this with a fake bridge.
 *
 * @category Util
 */
export function createSteamClient(bridge: Readonly<SteamBridge>): SteamClient {
    const listeners = new Map<SteamEventType, Set<(data: SteamEvent['data']) => void>>();

    bridge.onEvent(({data, type}) => {
        listeners.get(type)?.forEach((listener) => {
            listener(data);
        });
    });

    return {
        ...(mapObjectValues(steamApi satisfies SteamApiDefinition, (group, methods) => {
            return mapObjectValues(methods, (method) => {
                return (params: unknown = {}) => {
                    return bridge.call({
                        group,
                        method,
                        params,
                    });
                };
            });
        }) as unknown as SteamClientMethods<SteamApi>),
        listen(type, listener) {
            const typeListeners = getOrSetFromMap(listeners, type, () => new Set());
            /** Wrapped so that removing one registration of a listener keeps its others. */
            function callListener(data: SteamEvent['data']) {
                listener(data as Parameters<typeof listener>[0]);
            }

            typeListeners.add(callListener);

            return () => {
                typeListeners.delete(callListener);
            };
        },
    };
}
