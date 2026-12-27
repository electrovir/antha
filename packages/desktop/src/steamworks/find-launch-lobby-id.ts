import {type SteamLobbyId} from '@antha/steam';

/** What Steam adds to the command line when an accepted invite starts the game. */
const launchLobbyArg = '+connect_lobby';

/**
 * Finds the lobby whose accepted invite started the game.
 *
 * @category Internal
 */
export function findLaunchLobbyId(launchArgs: ReadonlyArray<string>) {
    const argIndex = launchArgs.indexOf(launchLobbyArg);
    const lobbyId = argIndex < 0 ? undefined : launchArgs[argIndex + 1];

    return lobbyId && /^\d+$/.test(lobbyId) ? (lobbyId as SteamLobbyId) : undefined;
}
