/* node:coverage disable: this only calls Steam. */
import {type SteamUser, type SteamUserId} from '@antha/steam';
import {type SelectFrom} from '@augment-vir/common';
import {type SteamworksContext} from './steam-method-implementations.js';
import {type NativeInteger} from './steamworks-functions.js';

/**
 * Builds a user from what this machine already knows. The name is empty or a placeholder for a
 * player Steam hasn't loaded yet.
 *
 * @category Internal
 */
export function toSteamUser(
    {steamworks}: Readonly<SelectFrom<SteamworksContext, {steamworks: true}>>,
    userId: NativeInteger,
): SteamUser {
    return {
        userId: String(userId) as SteamUserId,
        name: steamworks.functions.SteamFriends.GetFriendPersonaName(userId) || '',
    };
}

/**
 * Makes Steam load a player that isn't a friend, for {@link toSteamUser} and for avatars. Gives up
 * quietly when Steam doesn't answer, because everything still works with a placeholder name.
 *
 * @category Internal
 */
export async function loadSteamUser(
    {
        dispatcher,
        steamworks,
    }: Readonly<SelectFrom<SteamworksContext, {dispatcher: true; steamworks: true}>>,
    {
        isAvatarNeeded,
        userId,
    }: Readonly<{
        isAvatarNeeded: boolean;
        userId: NativeInteger;
    }>,
) {
    if (steamworks.functions.SteamFriends.RequestUserInformation(userId, !isAvatarNeeded)) {
        await dispatcher.waitForCallback({
            name: 'PersonaStateChange',
            isMatch(change) {
                return BigInt(change.userId) === BigInt(userId);
            },
            timeout: {
                seconds: 5,
            },
        });
    }
}
