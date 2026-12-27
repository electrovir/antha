import {assert} from '@augment-vir/assert';
import {DeferredPromise, getOrSetFromMap} from '@augment-vir/common';
import {type AnyDuration, convertDuration} from 'date-vir';
import {type NativeInteger} from './steamworks-functions.js';
import {type SteamworksCallbackData, type SteamworksCallbackName} from './steamworks-structs.js';

/**
 * One callback from Steam, with its data typed to match its name.
 *
 * @category Internal
 */
export type SteamworksCallback<Name extends SteamworksCallbackName = SteamworksCallbackName> = {
    [SpecificName in Name]: {
        name: SpecificName;
        data: SteamworksCallbackData<SpecificName>;
    };
}[Name];

/**
 * How {@link createSteamworksDispatcher} gets data out of Steam.
 *
 * @category Internal
 */
export type SteamworksCallbackSource = {
    /**
     * Takes the next callback off of Steam's queue. `undefined` once the queue is empty. `callback`
     * is `undefined` for a kind of callback this package doesn't use.
     */
    takeNextCallback: () => {callback: SteamworksCallback | undefined} | undefined;
    /** Reads the result of a completed call. Throws when the call failed. */
    readCallResult: <const Name extends SteamworksCallbackName>(
        callId: NativeInteger,
        name: Name,
    ) => SteamworksCallbackData<Name>;
};

type CallbackListener = (data: any) => void;

/**
 * Turns Steam's queue of callbacks into promises and listeners.
 *
 * @category Internal
 */
export type SteamworksDispatcher = ReturnType<typeof createSteamworksDispatcher>;

/**
 * Creates a {@link SteamworksDispatcher}. Nothing arrives until `dispatchCallbacks` is called, so
 * something must call it regularly.
 *
 * @category Internal
 */
export function createSteamworksDispatcher({
    onListenerError,
    source,
}: Readonly<{
    onListenerError: (error: unknown) => void;
    source: Readonly<SteamworksCallbackSource>;
}>) {
    const listeners = new Map<SteamworksCallbackName, Set<CallbackListener>>();
    const pendingCalls = new Map<
        string,
        {
            deferred: DeferredPromise<any>;
            name: SteamworksCallbackName;
        }
    >();
    const pendingWaits = new Set<DeferredPromise<any>>();
    const stopped: {reason: Error | undefined} = {
        reason: undefined,
    };

    function on<const Name extends SteamworksCallbackName>(
        name: Name,
        listener: (data: SteamworksCallbackData<Name>) => void,
    ) {
        const nameListeners = getOrSetFromMap(listeners, name, () => new Set());
        nameListeners.add(listener);

        return () => {
            nameListeners.delete(listener);
        };
    }

    on('SteamAPICallCompleted', ({callId}) => {
        const pendingCall = pendingCalls.get(String(callId));

        if (pendingCall) {
            pendingCalls.delete(String(callId));
            try {
                pendingCall.deferred.resolve(source.readCallResult(callId, pendingCall.name));
            } catch (error) {
                pendingCall.deferred.reject(error);
            }
        }
    });

    function dispatchNextCallback() {
        const next = source.takeNextCallback();

        if (next?.callback) {
            const {data, name} = next.callback;
            [...(listeners.get(name) || [])].forEach((listener) => {
                try {
                    listener(data);
                } catch (error) {
                    onListenerError(error);
                }
            });
        }

        return !!next;
    }

    return {
        /** Handles everything currently in Steam's queue. */
        dispatchCallbacks() {
            while (dispatchNextCallback()) {
                /** `dispatchNextCallback` does all the work. */
            }
        },
        /**
         * Listens to every callback with the given name.
         *
         * @returns A function that removes the listener.
         */
        on,
        /**
         * Waits for the result of a Steam function that returns a `SteamAPICall_t`.
         *
         * @param name The result's struct, from the function's `STEAM_CALL_RESULT` in Steam's
         *   headers.
         */
        async waitForCall<const Name extends SteamworksCallbackName>(
            callId: NativeInteger,
            name: Name,
        ) {
            /** Steam's `k_uAPICallInvalid`. */
            assert.isTruthy(callId, `Steam refused to start a call for ${name}.`);
            if (stopped.reason) {
                throw stopped.reason;
            }
            const deferred = new DeferredPromise<SteamworksCallbackData<Name>>();
            pendingCalls.set(String(callId), {
                deferred,
                name,
            });
            return await deferred.promise;
        },
        /**
         * Waits for the next callback that matches. Resolves to `undefined` when none arrives in
         * time.
         */
        async waitForCallback<const Name extends SteamworksCallbackName>({
            isMatch,
            name,
            timeout,
        }: Readonly<{
            isMatch: (data: SteamworksCallbackData<Name>) => boolean;
            name: Name;
            /** `undefined` waits forever, for callbacks that the player causes. */
            timeout: Readonly<AnyDuration> | undefined;
        }>) {
            if (stopped.reason) {
                throw stopped.reason;
            }
            const deferred = new DeferredPromise<SteamworksCallbackData<Name> | undefined>();
            pendingWaits.add(deferred);
            const removeListener = on(name, (data) => {
                if (isMatch(data)) {
                    deferred.resolve(data);
                }
            });
            const timeoutId =
                timeout &&
                setTimeout(
                    () => {
                        deferred.resolve(undefined);
                    },
                    convertDuration(timeout, {
                        milliseconds: true,
                    }).milliseconds,
                );

            try {
                return await deferred.promise;
            } finally {
                clearTimeout(timeoutId);
                removeListener();
                pendingWaits.delete(deferred);
            }
        },
        /** Rejects everything still waiting, and every wait started afterward. */
        stop(reason: Readonly<Error>) {
            stopped.reason = reason;
            pendingCalls.forEach(({deferred}) => {
                deferred.reject(reason);
            });
            pendingWaits.forEach((deferred) => {
                deferred.reject(reason);
            });
            pendingCalls.clear();
            listeners.clear();
        },
    };
}
