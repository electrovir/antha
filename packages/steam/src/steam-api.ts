import {steamAchievementsApi} from './api/steam-achievements.api.js';
import {steamAppsApi} from './api/steam-apps.api.js';
import {steamCloudApi} from './api/steam-cloud.api.js';
import {steamLeaderboardsApi} from './api/steam-leaderboards.api.js';
import {steamLobbiesApi} from './api/steam-lobbies.api.js';
import {steamNetworkingApi} from './api/steam-networking.api.js';
import {steamOverlayApi} from './api/steam-overlay.api.js';
import {steamPresenceApi} from './api/steam-presence.api.js';
import {steamStatsApi} from './api/steam-stats.api.js';
import {steamTextInputApi} from './api/steam-text-input.api.js';
import {steamUserApi} from './api/steam-user.api.js';
import {steamWorkshopApi} from './api/steam-workshop.api.js';
import {type SteamApiDefinition} from './steam-method.js';

/**
 * Every Steam method a game can call. The page's client, the desktop app's param checks, and the
 * desktop app's implementations are all derived from this.
 *
 * @category Internal
 */
export const steamApi = {
    achievements: steamAchievementsApi,
    apps: steamAppsApi,
    cloud: steamCloudApi,
    leaderboards: steamLeaderboardsApi,
    lobbies: steamLobbiesApi,
    networking: steamNetworkingApi,
    overlay: steamOverlayApi,
    presence: steamPresenceApi,
    stats: steamStatsApi,
    textInput: steamTextInputApi,
    user: steamUserApi,
    workshop: steamWorkshopApi,
} as const satisfies SteamApiDefinition;

/**
 * Type of {@link steamApi}.
 *
 * @category Internal
 */
export type SteamApi = typeof steamApi;
