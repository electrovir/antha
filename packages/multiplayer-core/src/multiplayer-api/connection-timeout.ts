import {
    ensureError,
    type PartialWithUndefined,
    wrapInTry,
    wrapPromiseInTimeout,
} from '@augment-vir/common';
import {type AnyDuration, convertDuration} from 'date-vir';

/**
 * Timeout option accepted by every multiplayer connection method.
 *
 * @category Internal
 */
export type MultiplayerConnectionTimeoutOptions = PartialWithUndefined<{
    /**
     * Max duration for the whole connection attempt. When it elapses, the attempt rejects and every
     * fetch it started is aborted. Without it, the attempt still gives up if a WebRTC connection
     * takes longer than `connectionOpenTimeout` to open.
     *
     * @default no overall timeout
     */
    timeout: AnyDuration;
}>;

/**
 * Same as `AbortSignal.timeout` but accepts a duration object. Returns `undefined` when no timeout
 * is given.
 *
 * @category Internal
 */
export function createTimeoutSignal(timeout: Readonly<AnyDuration> | undefined) {
    return timeout
        ? AbortSignal.timeout(
              convertDuration(timeout, {
                  milliseconds: true,
              }).milliseconds,
          )
        : undefined;
}

/**
 * Skip unavailable diagnostics so a failed connection can still be cleaned up.
 *
 * @category Internal
 */
export async function collectConnectionDiagnostics(
    describe: () => Promise<string | undefined>,
    abortSignal?: AbortSignal | undefined,
) {
    if (abortSignal?.aborted) {
        return undefined;
    }
    return await wrapInTry(
        () => {
            return rejectOnAbort(
                wrapPromiseInTimeout(
                    {
                        milliseconds: 250,
                    },
                    describe(),
                ),
                abortSignal,
            );
        },
        {
            fallbackValue: undefined,
        },
    );
}

/**
 * Same as awaiting `promise` but rejects with `abortSignal.reason` as soon as `abortSignal` aborts.
 * The original promise keeps running.
 *
 * @category Internal
 */
export async function rejectOnAbort<T>(promise: Promise<T>, abortSignal: AbortSignal | undefined) {
    if (!abortSignal) {
        return await promise;
    }

    abortSignal.throwIfAborted();

    return await new Promise<T>((resolve, reject) => {
        const listenerCleanup = new AbortController();

        abortSignal.addEventListener(
            'abort',
            () => {
                reject(ensureError(abortSignal.reason));
            },
            {
                once: true,
                signal: listenerCleanup.signal,
            },
        );

        promise.then(resolve, reject).finally(() => {
            listenerCleanup.abort();
        });
    });
}
