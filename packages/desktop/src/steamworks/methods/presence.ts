/* node:coverage disable: this only calls Steam. */
import {type SteamApi, SteamEventType, type SteamUserId} from '@antha/steam';
import {assert} from '@augment-vir/assert';
import {
    type SteamMethodImplementations,
    type SteamworksContext,
} from '../steam-method-implementations.js';

/**
 * Implements `steam.presence`.
 *
 * @category Internal
 */
export function createPresenceMethods({
    dispatcher,
    sendEvent,
    steamworks: {
        functions: {SteamFriends},
    },
}: Readonly<SteamworksContext>): SteamMethodImplementations<SteamApi['presence']> {
    dispatcher.on('GameRichPresenceJoinRequested', ({connect, friendId}) => {
        sendEvent({
            type: SteamEventType.JoinRequested,
            data: {
                connect,
                /** Zero when it didn't come from a friend. */
                friendId: friendId ? (String(friendId) as SteamUserId) : undefined,
            },
        });
    });

    return {
        set({key, value}) {
            assert.isTrue(
                SteamFriends.SetRichPresence(key, value),
                `Steam refused the '${key}' presence value. It may be too long.`,
            );
        },
        clear() {
            SteamFriends.ClearRichPresence();
        },
    };
}
