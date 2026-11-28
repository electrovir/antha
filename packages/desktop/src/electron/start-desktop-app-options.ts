import {type PartialWithUndefined} from '@augment-vir/common';
import {type SteamImage} from '../steam/steam-image.js';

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
}> & {
    /** Relative to the Electron app's own directory. */
    webDirPath: string;
};
