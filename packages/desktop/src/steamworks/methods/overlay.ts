/* node:coverage disable: this only calls Steam. */
// cspell:words friendadd steamid
import {type SteamApi, SteamEventType, SteamOverlayPage, SteamOverlayUserPage} from '@antha/steam';
import {
    type SteamMethodImplementations,
    type SteamworksContext,
} from '../steam-method-implementations.js';

/** The names Steam's `ActivateGameOverlay` takes. */
const overlayPageNames: Readonly<Record<SteamOverlayPage, string>> = {
    [SteamOverlayPage.Achievements]: 'Achievements',
    [SteamOverlayPage.Community]: 'Community',
    [SteamOverlayPage.Friends]: 'Friends',
    [SteamOverlayPage.GameGroup]: 'OfficialGameGroup',
    [SteamOverlayPage.Players]: 'Players',
    [SteamOverlayPage.Settings]: 'Settings',
    [SteamOverlayPage.Stats]: 'Stats',
};

/** The names Steam's `ActivateGameOverlayToUser` takes. */
const overlayUserPageNames: Readonly<Record<SteamOverlayUserPage, string>> = {
    [SteamOverlayUserPage.AddFriend]: 'friendadd',
    [SteamOverlayUserPage.Chat]: 'chat',
    [SteamOverlayUserPage.Profile]: 'steamid',
};

/** Steam's `k_EActivateGameOverlayToWebPageMode_Default`. */
const defaultWebPageMode = 0;
/** Steam's `k_EOverlayToStoreFlag_None`, which doesn't touch the player's cart. */
const openStoreOnly = 0;

/**
 * Implements `steam.overlay`.
 *
 * @category Internal
 */
export function createOverlayMethods({
    dispatcher,
    sendEvent,
    steamworks: {
        appId: gameAppId,
        functions: {SteamFriends, SteamUtils},
    },
}: Readonly<SteamworksContext>): SteamMethodImplementations<SteamApi['overlay']> {
    dispatcher.on('GameOverlayActivated', ({isOpen}) => {
        sendEvent({
            type: SteamEventType.OverlayToggled,
            data: {
                isOpen: !!isOpen,
            },
        });
    });

    return {
        isEnabled() {
            return SteamUtils.IsOverlayEnabled();
        },
        openPage({page}) {
            SteamFriends.ActivateGameOverlay(overlayPageNames[page]);
        },
        openUserPage({page, userId}) {
            SteamFriends.ActivateGameOverlayToUser(overlayUserPageNames[page], BigInt(userId));
        },
        openWebPage({url}) {
            SteamFriends.ActivateGameOverlayToWebPage(url, defaultWebPageMode);
        },
        openStore({appId = gameAppId}) {
            SteamFriends.ActivateGameOverlayToStore(appId, openStoreOnly);
        },
    };
}
