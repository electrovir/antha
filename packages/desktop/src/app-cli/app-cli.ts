import {check} from '@augment-vir/assert';
import {mapObjectValues, type PartialWithUndefined, type SelectFrom} from '@augment-vir/common';
import {parseArgs} from 'cli-vir';
import {dirname, resolve} from 'node:path';
import {type SteamClient} from '../steam/steam-client.js';
import {type SteamImage} from '../steam/steam-image.js';
import {type SteamLogoPosition} from '../steam/steam-logo-position.js';
import {addGameToSteam} from '../steam/steam-shortcut.js';

/**
 * Commands a packaged app runs instead of opening the game, like `./my-game add-to-steam`.
 *
 * @category Internal
 */
export enum AppCliCommand {
    AddToSteam = 'add-to-steam',
}

/**
 * Options serialized into a packaged app's CLI script.
 *
 * @category Internal
 */
export type AppCliOptions = PartialWithUndefined<{
    /** Relative to the CLI script's directory. */
    steamImagePaths: Partial<Record<SteamImage, string>>;
    steamLogoPosition: SteamLogoPosition;
}> & {
    /** The game's name in Steam. */
    productName: string;
};

const appCliCommands: Record<
    AppCliCommand,
    (
        params: Readonly<
            SelectFrom<AppCliOptions, {productName: true; steamLogoPosition: true}> & {
                homeDirPath: string;
                imagePaths: Partial<Record<SteamImage, string>>;
                launcherPath: string | undefined;
                steamClient: Readonly<SteamClient>;
            }
        >,
    ) => Promise<string>
> = {
    async [AppCliCommand.AddToSteam]({
        homeDirPath,
        imagePaths,
        launcherPath,
        productName,
        steamClient,
        steamLogoPosition,
    }) {
        if (!launcherPath) {
            throw new Error(
                `'${AppCliCommand.AddToSteam}' only works through the packaged app's launcher.`,
            );
        }

        const {isLaunched, shortcuts} = await addGameToSteam({
            appName: productName,
            exePath: launcherPath,
            homeDirPath,
            imagePaths,
            logoPosition: steamLogoPosition,
            steamClient,
        });

        return [
            ...shortcuts.map(({isNewShortcut, personaName, userId, writtenImagePaths}) => {
                const account = personaName ? `'${personaName}'` : userId;

                return [
                    isNewShortcut
                        ? `Added '${productName}' to Steam account ${account}`
                        : `'${productName}' was already in Steam account ${account}`,
                    ` with ${writtenImagePaths.length} ${writtenImagePaths.length === 1 ? 'image' : 'images'}.`,
                ].join('');
            }),
            isLaunched
                ? `Launched '${productName}' through Steam so it shows in Recently played.`
                : shortcuts.some((shortcut) => shortcut.isNewShortcut)
                  ? `'${productName}' shows in Steam's Recently played after its first launch from Steam.`
                  : undefined,
        ]
            .filter(check.isTruthy)
            .join('\n');
    },
};

/**
 * Parses a packaged app's CLI args and runs the command.
 *
 * @category Internal
 * @returns A message describing what the command did.
 */
export async function runAppCli({
    args,
    homeDirPath,
    importMeta,
    launcherPath,
    productName,
    steamImagePaths,
    steamLogoPosition,
    steamClient,
}: Readonly<
    AppCliOptions & {
        args: ReadonlyArray<string>;
        homeDirPath: string;
        /** The bundled CLI script's. Steam image paths are relative to its directory. */
        importMeta: Readonly<SelectFrom<ImportMeta, {filename: true}>>;
        /** The path the packaged app's launcher exports, which Steam shortcuts launch. */
        launcherPath: string | undefined;
        /** Finds and restarts Steam on the platform this runs on. */
        steamClient: Readonly<SteamClient>;
    }
>) {
    const {command} = parseArgs(
        args,
        {
            command: {
                position: 0,
                required: true,
                type: AppCliCommand,
                description: `'${AppCliCommand.AddToSteam}' adds the game to Steam with its artwork. A running Steam is restarted and then launches the game once.`,
            },
        },
        {
            binName: undefined,
            importMeta,
            packageJsonPath: undefined,
            /** Callers may pass Electron switches such as `--no-sandbox`. */
            allowUnexpectedArgs: true,
        },
    );

    return await appCliCommands[command]({
        homeDirPath,
        imagePaths: mapObjectValues(steamImagePaths || {}, (image, imagePath) => {
            return resolve(dirname(importMeta.filename), imagePath);
        }),
        launcherPath,
        productName,
        steamClient,
        steamLogoPosition,
    });
}
