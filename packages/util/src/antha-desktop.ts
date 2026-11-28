/**
 * What the `@antha/desktop` app gives the game page. Read it through {@link anthaDesktop}.
 *
 * @category Internal
 */
export type AnthaDesktopApi = {
    /** Closes the game window and exits the desktop app. */
    quit: () => void;
};

/**
 * The `window` property the `@antha/desktop` preload script puts {@link AnthaDesktopApi} on.
 *
 * @category Internal
 */
export const anthaDesktopGlobalKey = 'antha-desktop';

/**
 * The IPC channel each {@link AnthaDesktopApi} method sends on, from the game page to the Electron
 * main process.
 *
 * @category Internal
 */
export const anthaDesktopIpcChannels = {
    quit: 'antha-desktop:quit',
} as const satisfies Record<keyof AnthaDesktopApi, string>;

/**
 * The `@antha/desktop` app's API inside its game window, `undefined` everywhere else (such as a
 * normal browser tab or a dev server opened outside the app). Checking it for `undefined` is how a
 * game tells whether it is running in the desktop app.
 *
 * Importing this never pulls in Electron or Node code, so browser game code can use it.
 *
 * @category Util
 */
export const anthaDesktop = (
    globalThis satisfies object as Partial<Record<typeof anthaDesktopGlobalKey, AnthaDesktopApi>>
)[anthaDesktopGlobalKey];
