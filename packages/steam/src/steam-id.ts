import {type Branded} from '@augment-vir/common';
import {typedStringShape} from 'object-shape-tester';

/**
 * A player's 64-bit Steam ID as a decimal string, because a JavaScript number can't hold it.
 *
 * @category Internal
 */
export type SteamUserId = Branded<string, 'steam-user-id'>;

/**
 * Shape definition for {@link SteamUserId}.
 *
 * @category Internal
 */
export const steamUserIdShape = typedStringShape<SteamUserId>();

/**
 * A lobby's 64-bit Steam ID as a decimal string.
 *
 * @category Internal
 */
export type SteamLobbyId = Branded<string, 'steam-lobby-id'>;

/**
 * Shape definition for {@link SteamLobbyId}.
 *
 * @category Internal
 */
export const steamLobbyIdShape = typedStringShape<SteamLobbyId>();

/**
 * A Workshop item's 64-bit published file id as a decimal string.
 *
 * @category Internal
 */
export type SteamWorkshopItemId = Branded<string, 'steam-workshop-item-id'>;

/**
 * Shape definition for {@link SteamWorkshopItemId}.
 *
 * @category Internal
 */
export const steamWorkshopItemIdShape = typedStringShape<SteamWorkshopItemId>();

/**
 * One peer-to-peer connection, only meaningful on this machine. The other player's side of the same
 * connection has a different id.
 *
 * @category Internal
 */
export type SteamConnectionId = Branded<string, 'steam-connection-id'>;

/**
 * Shape definition for {@link SteamConnectionId}.
 *
 * @category Internal
 */
export const steamConnectionIdShape = typedStringShape<SteamConnectionId>();
