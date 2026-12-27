import {type SteamEvent} from './steam-event.js';

/**
 * A call from the game page to the process that talks to Steam.
 *
 * @category Internal
 */
export type SteamCall = {
    group: string;
    method: string;
    params: unknown;
};

/**
 * The untyped connection between the game page and the process that talks to Steam. Use `steam`
 * instead, which adds the types.
 *
 * @category Internal
 */
export type SteamBridge = {
    /** Rejections keep the original error's message but not its class. */
    call: (call: Readonly<SteamCall>) => Promise<unknown>;
    /** Every kind of event goes to every listener. */
    onEvent: (listener: (event: SteamEvent) => void) => void;
};

/**
 * The `window` property the `@antha/desktop` preload script puts {@link SteamBridge} on, only while
 * Steam is running.
 *
 * @category Internal
 */
export const steamBridgeGlobalKey = 'antha-steam';

/**
 * The IPC channel each {@link SteamBridge} method uses.
 *
 * @category Internal
 */
export const steamBridgeIpcChannels = {
    call: 'antha-steam:call',
    onEvent: 'antha-steam:event',
} as const satisfies Record<keyof SteamBridge, string>;
