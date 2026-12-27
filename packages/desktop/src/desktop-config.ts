import {OperatingSystem} from '@augment-vir/node';
import {defineShape, nullableShape} from 'object-shape-tester';
import {SteamImage} from './steam/steam-image.js';
import {steamLogoPositionShape} from './steam/steam-logo-position.js';

/**
 * Re-exported so a game's desktop config needs no `@augment-vir/node` dependency of its own.
 *
 * @category Main
 */
export {OperatingSystem} from '@augment-vir/node';

/**
 * Shape definition for {@link DesktopConfig}.
 *
 * @category Internal
 */
export const desktopConfigShape = defineShape({
    /** Reverse-DNS app id, like `'io.github.my-name.my-game'`. */
    appId: '',
    /** The app's display name. */
    productName: '',
    /**
     * The game's web build output (the directory containing its `index.html`), relative to the
     * project directory.
     */
    webDir: '',
    /** Where packaged apps are written, relative to the project directory. */
    outputDir: '',
    /**
     * The game's Vite config, relative to the project directory. When set, the dev command starts a
     * Vite dev server with it and opens the desktop window on whatever port that server gets, so
     * hot reloading works. Otherwise the dev command loads the built `webDir`.
     */
    viteConfigPath: nullableShape(''),
    /**
     * A module bundled into the Electron main process and evaluated before the app starts, relative
     * to the project directory. Its default export must satisfy `DesktopMainProcessModule`. Use it
     * to forward `game.log` entries to an error tracker, or to initialize one that needs the main
     * process, like `@sentry/electron/main`.
     */
    mainProcessModulePath: nullableShape(''),
    /**
     * The app's icon on each platform, as `.png` paths relative to the project directory. The macOS
     * icon shows in the Dock and Finder and should be at least 512×512. macOS draws it as given,
     * without rounding its corners. The Windows icon shows on the `.exe` and in the taskbar, and
     * should be at least 256×256. The Linux icon is the window's icon. Steam shows its own icon
     * image instead of any of these.
     */
    appIcons: nullableShape({
        [OperatingSystem.Linux]: '',
        [OperatingSystem.Mac]: '',
        [OperatingSystem.Windows]: '',
    }),
    steam: nullableShape({
        /**
         * Library artwork, as `.png` or `.jpg` paths relative to the project directory. They are
         * bundled into the app, which installs any the user's Steam lacks each time it starts from
         * Steam. The app's `add-to-steam` command installs them up front.
         */
        images: {
            [SteamImage.Cover]: nullableShape(''),
            [SteamImage.WideCover]: nullableShape(''),
            [SteamImage.Hero]: nullableShape(''),
            [SteamImage.Logo]: nullableShape(''),
            [SteamImage.Icon]: nullableShape(''),
        },
        /**
         * Where Steam draws the logo image over the hero image. Steam pins it to the bottom left
         * when this is omitted. Players can still move it with Steam's "Adjust Logo Position".
         * Launching the game never replaces a position they picked, but `add-to-steam` does.
         */
        logoPosition: nullableShape(steamLogoPositionShape),
    }),
    /**
     * Connects the game to Steam, so that `steam` from `@antha/steam` works. The app still runs
     * without Steam, and `steam` is `undefined` then.
     */
    steamworks: nullableShape({
        /** The game's app ID from the Steamworks site. */
        appId: 0,
        /**
         * An unzipped copy of Valve's Steamworks SDK, relative to the project directory. Valve only
         * offers it to Steamworks partners at https://partner.steamgames.com/downloads/list. The
         * packaged app ships the SDK's library files.
         */
        sdkDirPath: '',
        /**
         * Draws the whole app from one process, which Steam's overlay needs to show up over the
         * game. It can cost performance, and a graphics crash takes the whole app down.
         */
        enableOverlay: nullableShape(false),
    }),
    /**
     * Lets the game open LAN sockets, so that `lanBridge` from `@antha/multiplayer-lan` works.
     * Operating systems may ask the player to allow the app through their firewall.
     */
    enableLan: nullableShape(false),
});

/**
 * Config for packaging a web game as a desktop app. Config files for the `antha-desktop` CLI export
 * this as their default export.
 *
 * @category Main
 */
export type DesktopConfig = typeof desktopConfigShape.runtimeType;
