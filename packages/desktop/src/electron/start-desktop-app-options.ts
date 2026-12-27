import {type PartialWithUndefined} from '@augment-vir/common';
import {type SteamImage} from '../steam/steam-image.js';
import {type SteamLogoPosition} from '../steam/steam-logo-position.js';

/**
 * Options for `startDesktopApp`, serialized into the bundled Electron main script.
 *
 * @category Internal
 */
export type StartDesktopAppOptions = PartialWithUndefined<{
    devServerUrl: string;
    /** Absolute, or relative to the packaged app's resources directory. */
    windowIconPath: string;
    /** Absolute. A packaged macOS app doesn't need it, because it shows its `.app` bundle's icon. */
    dockIconPath: string;
    /** Relative to the packaged app's resources directory. */
    steamImagePaths: Partial<Record<SteamImage, string>>;
    steamLogoPosition: SteamLogoPosition;
    enableLan: boolean;
    steamworks: {
        /** The game's Steam app ID. */
        appId: number;
        enableOverlay: boolean;
        /**
         * Holds Valve's libraries, laid out like the SDK's own libraries directory. Absolute, or
         * relative to the packaged app's resources directory.
         */
        libraryDirPath: string;
    };
}> & {
    /** Relative to the Electron app's own directory. */
    webDirPath: string;
};
