import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {type SteamBridge, type SteamCall} from './steam-bridge.js';
import {createSteamClient} from './steam-client.js';
import {type SteamEvent, SteamEventType} from './steam-event.js';

function setupSteamClient() {
    const calls: SteamCall[] = [];
    const bridgeListeners: Parameters<SteamBridge['onEvent']>[0][] = [];

    return {
        calls,
        sendEvent(event: SteamEvent) {
            bridgeListeners.forEach((listener) => {
                listener(event);
            });
        },
        steamClient: createSteamClient({
            call(steamCall) {
                calls.push(steamCall);
                return Promise.resolve('result');
            },
            onEvent(listener) {
                bridgeListeners.push(listener);
            },
        }),
    };
}

describe(createSteamClient.name, () => {
    it('sends calls over the bridge', async () => {
        const {calls, steamClient} = setupSteamClient();

        assert.deepEquals<unknown, unknown>(
            [
                await steamClient.user.getCurrentUser(),
                await steamClient.cloud.readFile({
                    path: 'save.json',
                }),
            ],
            [
                'result',
                'result',
            ],
        );
        assert.deepEquals(calls, [
            {
                group: 'user',
                method: 'getCurrentUser',
                params: {},
            },
            {
                group: 'cloud',
                method: 'readFile',
                params: {
                    path: 'save.json',
                },
            },
        ]);
    });
    it('types params and results', () => {
        const {steamClient} = setupSteamClient();

        assert
            .tsType<Awaited<ReturnType<typeof steamClient.cloud.readFile>>>()
            .equals<Uint8Array | undefined>();
        assert.tsType<Parameters<typeof steamClient.user.getCurrentUser>>().equals<[]>();
        assert
            .tsType<Parameters<typeof steamClient.cloud.readFile>[0]>()
            .equals<Readonly<{path: string}>>();
    });
    it('sends each event to the listeners for its type', () => {
        const {steamClient, ...bridge} = setupSteamClient();
        const received: boolean[] = [];
        function listener({isOpen}: Readonly<{isOpen: boolean}>) {
            received.push(isOpen);
        }
        const removeFirst = steamClient.listen(SteamEventType.OverlayToggled, listener);
        const removeSecond = steamClient.listen(SteamEventType.OverlayToggled, listener);

        function toggleOverlay(isOpen: boolean) {
            bridge.sendEvent({
                type: SteamEventType.OverlayToggled,
                data: {
                    isOpen,
                },
            });
        }

        bridge.sendEvent({
            type: SteamEventType.DlcInstalled,
            data: {
                appId: 480,
            },
        });
        toggleOverlay(true);
        removeFirst();
        toggleOverlay(false);
        removeSecond();
        toggleOverlay(true);

        assert.deepEquals(received, [
            true,
            true,
            false,
        ]);
    });
});
