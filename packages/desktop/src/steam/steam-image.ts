/**
 * Steam library artwork for a non-Steam game. Sizes are the ones Steam's own artwork uses.
 *
 * @category Main
 */
export enum SteamImage {
    /** Portrait cover shown in the library grid, 600×900. */
    Cover = 'cover',
    /** Landscape cover shown in recently played games, 920×430. */
    WideCover = 'wideCover',
    /** Banner across the top of the game's library page, 3840×1240. */
    Hero = 'hero',
    /** Transparent logo drawn over the hero banner. */
    Logo = 'logo',
    /** Square icon shown in lists and the game's shortcut. */
    Icon = 'icon',
}

/**
 * What Steam appends to a game's app id to name each image in its `grid` directory.
 *
 * @category Internal
 */
export const steamGridFileSuffixes: Record<SteamImage, string> = {
    [SteamImage.Cover]: 'p',
    [SteamImage.WideCover]: '',
    [SteamImage.Hero]: '_hero',
    [SteamImage.Logo]: '_logo',
    [SteamImage.Icon]: '_icon',
};
