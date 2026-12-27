import {assert, assertWrap} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {
    createSteamworksDispatcher,
    type SteamworksCallback,
    type SteamworksCallbackSource,
} from './steamworks-dispatcher.js';

function setupDispatcher(
    readCallResult: (callId: number | bigint) => unknown = () => {
        throw new Error('network failure');
    },
) {
    const queue: ReturnType<SteamworksCallbackSource['takeNextCallback']>[] = [];
    const listenerErrors: unknown[] = [];
    const dispatcher = createSteamworksDispatcher({
        onListenerError(error) {
            listenerErrors.push(error);
        },
        source: {
            readCallResult: readCallResult satisfies (
                callId: number | bigint,
            ) => unknown as SteamworksCallbackSource['readCallResult'],
            takeNextCallback() {
                return queue.shift();
            },
        },
    });

    return {
        dispatcher,
        listenerErrors,
        dispatch(...callbacks: ReadonlyArray<SteamworksCallback | undefined>) {
            queue.push(
                ...callbacks.map((callback) => {
                    return {
                        callback,
                    };
                }),
            );
            dispatcher.dispatchCallbacks();
        },
    };
}

function createDlcCallback(appId: number): SteamworksCallback {
    return {
        name: 'DlcInstalled',
        data: {
            appId,
        },
    };
}

function createCallCompletedCallback(callId: number): SteamworksCallback {
    return {
        name: 'SteamAPICallCompleted',
        data: {
            callId,
            callbackId: 513,
            dataByteCount: 16,
        },
    };
}

describe(createSteamworksDispatcher.name, () => {
    it('sends callbacks to their listeners', () => {
        const {dispatcher, ...queue} = setupDispatcher();
        const appIds: number[] = [];
        const removeListener = dispatcher.on('DlcInstalled', ({appId}) => {
            appIds.push(appId);
        });

        queue.dispatch(createDlcCallback(1), undefined, createDlcCallback(2));
        removeListener();
        queue.dispatch(createDlcCallback(3));

        assert.deepEquals(
            appIds,
            [
                1,
                2,
            ],
        );
    });
    it('keeps going when a listener throws', () => {
        const {dispatcher, listenerErrors, ...queue} = setupDispatcher();
        const appIds: number[] = [];
        const listenerError = new Error('listener failed');
        dispatcher.on('DlcInstalled', () => {
            throw listenerError;
        });
        dispatcher.on('DlcInstalled', ({appId}) => {
            appIds.push(appId);
        });

        queue.dispatch(createDlcCallback(1));

        assert.deepEquals(appIds, [
            1,
        ]);
        assert.strictEquals(assertWrap.isDefined(listenerErrors[0]), listenerError);
    });
    it('resolves a call with its result', async () => {
        const {dispatcher, ...queue} = setupDispatcher((callId) => {
            return {
                callId,
            };
        });
        const result = dispatcher.waitForCall(7n, 'LobbyCreated');

        queue.dispatch(
            createDlcCallback(1),
            createCallCompletedCallback(8),
            createCallCompletedCallback(7),
        );

        assert.deepEquals<unknown, unknown>(await result, {
            callId: 7,
        });
    });
    it('rejects a call that failed', async () => {
        const {dispatcher, ...queue} = setupDispatcher();

        await assert.throws(
            async () => {
                const result = dispatcher.waitForCall(7, 'LobbyCreated');
                queue.dispatch(createCallCompletedCallback(7));
                await result;
            },
            {
                matchMessage: 'network failure',
            },
        );
    });
    it('rejects a call that never started', async () => {
        await assert.throws(setupDispatcher().dispatcher.waitForCall(0, 'LobbyCreated'), {
            matchMessage: 'Steam refused to start a call for LobbyCreated',
        });
    });
    it('waits for a matching callback', async () => {
        const {dispatcher, ...queue} = setupDispatcher();
        const result = dispatcher.waitForCallback({
            isMatch({appId}) {
                return appId === 2;
            },
            name: 'DlcInstalled',
            timeout: undefined,
        });

        queue.dispatch(createDlcCallback(1), createDlcCallback(2));

        assert.deepEquals(await result, {
            appId: 2,
        });
    });
    it('gives up waiting for a callback', async () => {
        assert.isUndefined(
            await setupDispatcher().dispatcher.waitForCallback({
                isMatch() {
                    return true;
                },
                name: 'DlcInstalled',
                timeout: {
                    milliseconds: 1,
                },
            }),
        );
    });
    it('rejects everything still waiting when stopped', async () => {
        const {dispatcher} = setupDispatcher();
        const results = Promise.allSettled([
            dispatcher.waitForCall(7, 'LobbyCreated'),
            dispatcher.waitForCallback({
                isMatch() {
                    return true;
                },
                name: 'DlcInstalled',
                timeout: undefined,
            }),
        ]);
        const reason = new Error('Steam was stopped.');

        dispatcher.stop(reason);
        const lateResults = Promise.allSettled([
            dispatcher.waitForCall(8, 'LobbyCreated'),
            dispatcher.waitForCallback({
                isMatch() {
                    return true;
                },
                name: 'DlcInstalled',
                timeout: undefined,
            }),
        ]);

        assert.deepEquals(
            [
                ...(await results),
                ...(await lateResults),
            ].map((result) => {
                return result.status === 'rejected' && result.reason === reason;
            }),
            [
                true,
                true,
                true,
                true,
            ],
        );
    });
});
