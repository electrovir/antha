/* node:coverage disable: this needs Valve's library and a running Steam client. */
import {type SteamBridge, type SteamEvent} from '@antha/steam';
import {convertDuration} from 'date-vir';
import {callSteamMethod, type SteamApiImplementation} from './call-steam-method.js';
import {connectSteamworks} from './connect-steamworks.js';
import {createAchievementMethods} from './methods/achievements.js';
import {createAppMethods} from './methods/apps.js';
import {createCloudMethods} from './methods/cloud.js';
import {createLeaderboardMethods} from './methods/leaderboards.js';
import {createLobbyMethods} from './methods/lobbies.js';
import {createNetworkingMethods} from './methods/networking.js';
import {createOverlayMethods} from './methods/overlay.js';
import {createPresenceMethods} from './methods/presence.js';
import {createStatMethods} from './methods/stats.js';
import {createTextInputMethods} from './methods/text-input.js';
import {createUserMethods} from './methods/user.js';
import {createWorkshopMethods} from './methods/workshop.js';
import {type SteamworksContext} from './steam-method-implementations.js';
import {createSteamworksDispatcher} from './steamworks-dispatcher.js';

/**
 * Connects to the running Steam client and keeps handling its callbacks until `stop` is called.
 * Rejects when Steam isn't running and when the player doesn't own the app.
 *
 * @category Internal
 */
export async function startSteamworks({
    appId,
    launchArgs,
    libraryPath,
    onError,
}: Readonly<{
    appId: number;
    /** The app's command line arguments, without the executable's path. */
    launchArgs: ReadonlyArray<string>;
    /** Absolute path to Valve's library for this machine. */
    libraryPath: string;
    /** Gets errors that no method call can reject with. */
    onError: (error: unknown) => void;
}>) {
    const steamworks = await connectSteamworks({
        appId,
        libraryPath,
    });
    const dispatcher = createSteamworksDispatcher({
        onListenerError: onError,
        source: steamworks.callbackSource,
    });
    const eventListeners = new Set<(event: SteamEvent) => void>();
    const pollListeners = new Set<() => void>();
    const abortController = new AbortController();

    const context: SteamworksContext = {
        dispatcher,
        launchArgs,
        onPoll(listener) {
            pollListeners.add(listener);
        },
        sendEvent(event) {
            eventListeners.forEach((listener) => {
                listener(event);
            });
        },
        steamworks,
    };
    const implementation: SteamApiImplementation = {
        achievements: createAchievementMethods(context),
        apps: createAppMethods(context),
        cloud: createCloudMethods(context),
        leaderboards: createLeaderboardMethods(context),
        lobbies: createLobbyMethods(context),
        networking: createNetworkingMethods(context),
        overlay: createOverlayMethods(context),
        presence: createPresenceMethods(context),
        stats: createStatMethods(context),
        textInput: createTextInputMethods(context),
        user: createUserMethods(context),
        workshop: createWorkshopMethods(context),
    };

    function stop() {
        if (!abortController.signal.aborted) {
            const reason = new Error('Steam was stopped.');
            clearInterval(intervalId);
            abortController.abort(reason);
            /**
             * This doesn't call `SteamAPI_Shutdown`, which freezes the app for several seconds once
             * a game has listened for connections. Steam disconnects when the process exits.
             */
            dispatcher.stop(reason);
        }
    }

    const intervalId = setInterval(
        () => {
            try {
                steamworks.runFrame();
                dispatcher.dispatchCallbacks();
                pollListeners.forEach((listener) => {
                    listener();
                });
            } catch (error) {
                /** The next run would most likely fail the same way, over a hundred times a second. */
                stop();
                onError(error);
            }
        },
        convertDuration(
            {
                /** Shorter than a frame, so a networked game never waits a frame for a message. */
                milliseconds: 8,
            },
            {
                milliseconds: true,
            },
        ).milliseconds,
    );

    return {
        /** Checks and runs one call from the game page. Rejects after `stop`. */
        async call(steamCall) {
            /** Nothing handles Steam's callbacks anymore, so most calls would never finish. */
            abortController.signal.throwIfAborted();
            return await callSteamMethod(implementation, steamCall);
        },
        /** Listeners can't be removed. They stop hearing anything after `stop`. */
        onEvent(listener) {
            eventListeners.add(listener);
        },
        /** Safe to call more than once. */
        stop,
    } satisfies SteamBridge & {stop: () => void};
}
