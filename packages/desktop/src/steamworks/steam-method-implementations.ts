import {
    type SteamEvent,
    type SteamMethodDefinition,
    type SteamMethodParams,
    type SteamMethodResult,
} from '@antha/steam';
import {type MaybePromise} from '@augment-vir/common';
import {type SteamworksConnection} from './connect-steamworks.js';
import {type SteamworksDispatcher} from './steamworks-dispatcher.js';

/**
 * What every group of Steam methods is built from.
 *
 * @category Internal
 */
export type SteamworksContext = {
    dispatcher: SteamworksDispatcher;
    /** The app's command line arguments, without the executable's path. */
    launchArgs: ReadonlyArray<string>;
    /** Runs after every time Steam's callbacks are handled. */
    onPoll: (listener: () => void) => void;
    /** Sends an event to the game page. */
    sendEvent: (event: SteamEvent) => void;
    steamworks: SteamworksConnection;
};

/**
 * Implementations of one group of Steam methods, such as `SteamApi['stats']`.
 *
 * @category Internal
 */
export type SteamMethodImplementations<
    Group extends Readonly<Record<string, SteamMethodDefinition>>,
> = {
    [Method in keyof Group]: (
        params: Readonly<SteamMethodParams<Group[Method]>>,
    ) => MaybePromise<SteamMethodResult<Group[Method]>>;
};
