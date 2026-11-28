import {defineShape, enumShape} from 'object-shape-tester';

/**
 * Which edge or corner of the hero banner Steam pins a game's logo to. These are the only positions
 * Steam's own "Adjust Logo Position" editor offers.
 *
 * @category Main
 */
export enum SteamLogoPin {
    UpperLeft = 'UpperLeft',
    UpperCenter = 'UpperCenter',
    CenterCenter = 'CenterCenter',
    BottomLeft = 'BottomLeft',
    BottomCenter = 'BottomCenter',
}

/**
 * Shape definition for {@link SteamLogoPosition}.
 *
 * @category Internal
 */
export const steamLogoPositionShape = defineShape({
    pin: enumShape(SteamLogoPin),
    /** The largest share of the hero's width the logo may fill, from 1 to 100. */
    widthPercent: 0,
    /** The largest share of the hero's height the logo may fill, from 1 to 100. */
    heightPercent: 0,
});

/**
 * Where Steam draws a game's logo over its hero banner. Without one, Steam pins a non-Steam game's
 * logo to the bottom left.
 *
 * @category Main
 */
export type SteamLogoPosition = typeof steamLogoPositionShape.runtimeType;

/**
 * Throws when Steam would ignore the position. Steam drops a position file whose percentages are 0
 * or above 100.
 *
 * @category Internal
 */
export function assertValidSteamLogoPosition(logoPosition: Readonly<SteamLogoPosition>) {
    [
        logoPosition.widthPercent,
        logoPosition.heightPercent,
    ].forEach((percent) => {
        if (!(percent > 0 && percent <= 100)) {
            throw new Error(
                `Steam logo position percentages must be above 0 and at most 100, got ${percent}.`,
            );
        }
    });
}

/**
 * The contents Steam expects in a game's `<appid>.json` logo position file in its `grid` directory,
 * the same file its "Adjust Logo Position" editor writes.
 *
 * @category Internal
 */
export function toSteamLogoPositionFile(logoPosition: Readonly<SteamLogoPosition>) {
    assertValidSteamLogoPosition(logoPosition);

    return JSON.stringify({
        nVersion: 1,
        logoPosition: {
            pinnedPosition: logoPosition.pin,
            nWidthPct: logoPosition.widthPercent,
            nHeightPct: logoPosition.heightPercent,
        },
    });
}
