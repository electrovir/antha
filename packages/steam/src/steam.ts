import {type SteamBridge, steamBridgeGlobalKey} from './steam-bridge.js';
import {createSteamClient} from './steam-client.js';

const steamBridge = (
    globalThis satisfies object as Partial<Record<typeof steamBridgeGlobalKey, SteamBridge>>
)[steamBridgeGlobalKey];

/**
 * The Steam client, or `undefined` whenever Steam isn't available: in a normal browser, when Steam
 * isn't running, and on platforms Valve has no library for. A game should keep working without it.
 *
 * Importing this never pulls in Electron or Node code, so browser game code can use it.
 *
 * @category Main
 */
/* c8 ignore next 2: web-test-runner counts a top-level branch as missed when only some of the test files take it. */
export const steam = steamBridge && createSteamClient(steamBridge);
