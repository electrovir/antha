import {type UtcIsoString} from 'date-vir';
import {classShape, enumShape, optionalShape, recordShape} from 'object-shape-tester';
import {type SteamUserId, type SteamWorkshopItemId, steamWorkshopItemIdShape} from '../steam-id.js';
import {defineSteamMethod} from '../steam-method.js';

/**
 * Who can see a Workshop item.
 *
 * @category Internal
 */
export enum SteamWorkshopVisibility {
    Public = 'public',
    FriendsOnly = 'friends-only',
    Private = 'private',
    /** Anyone with a link. */
    Unlisted = 'unlisted',
}

/**
 * Orders for browsing the Workshop.
 *
 * @category Internal
 */
export enum SteamWorkshopSort {
    MostPopular = 'most-popular',
    Newest = 'newest',
    RecentlyUpdated = 'recently-updated',
    MostSubscribed = 'most-subscribed',
    Trending = 'trending',
}

/**
 * A Workshop item's public details.
 *
 * @category Internal
 */
export type SteamWorkshopItem = {
    itemId: SteamWorkshopItemId;
    title: string;
    /** Steam cuts this off when browsing. */
    description: string;
    ownerId: SteamUserId;
    tags: string[];
    visibility: SteamWorkshopVisibility | undefined;
    createdAt: UtcIsoString;
    updatedAt: UtcIsoString;
    upVoteCount: number;
    downVoteCount: number;
    /** From 0 to 1. */
    score: number;
    previewImageUrl: string | undefined;
};

/**
 * One page of Workshop search results.
 *
 * @category Internal
 */
export type SteamWorkshopSearchPage = {
    items: SteamWorkshopItem[];
    /** Across every page. */
    totalItemCount: number;
};

/**
 * An item the player is subscribed to, and its state on this machine.
 *
 * @category Internal
 */
export type SteamWorkshopSubscription = {
    itemId: SteamWorkshopItemId;
    /** Files can only be read once this is `true`. */
    isInstalled: boolean;
    isDownloading: boolean;
    needsUpdate: boolean;
};

const optionalString = optionalShape('', {
    alsoUndefined: true,
});

/**
 * Definitions for `steam.workshop`: mods and levels that players make and share. The Workshop has
 * to be turned on for the game on the Steamworks site.
 *
 * @category Internal
 */
export const steamWorkshopApi = {
    search: defineSteamMethod<SteamWorkshopSearchPage>()({
        sort: enumShape(SteamWorkshopSort),
        /** Counts up from 1. Each page has up to 50 items. */
        page: 1,
        /** Matches titles and descriptions. */
        text: optionalString,
        /** Only items with all of these tags. */
        tags: optionalShape([''], {
            alsoUndefined: true,
        }),
    }),
    /** Items that no longer exist are left out. */
    getItems: defineSteamMethod<SteamWorkshopItem[]>()({
        itemIds: [steamWorkshopItemIdShape],
    }),
    /** Subscribes and starts the download. `WorkshopItemInstalled` says when it is ready. */
    subscribe: defineSteamMethod<void>()({
        itemId: steamWorkshopItemIdShape,
    }),
    /** Steam deletes the item's files after the game exits. */
    unsubscribe: defineSteamMethod<void>()({
        itemId: steamWorkshopItemIdShape,
    }),
    listSubscriptions: defineSteamMethod<SteamWorkshopSubscription[]>()({}),
    /**
     * Installs or updates an item ahead of any other download, and resolves once it is ready. Its
     * files must not be read until then.
     */
    download: defineSteamMethod<void>()({
        itemId: steamWorkshopItemIdShape,
    }),
    /** Paths of an installed item's files, for `readFile`. */
    listFiles: defineSteamMethod<string[]>()({
        itemId: steamWorkshopItemIdShape,
    }),
    readFile: defineSteamMethod<Uint8Array>()({
        itemId: steamWorkshopItemIdShape,
        /** Always separated with `/`. */
        path: '',
    }),
    /** Creates an empty item owned by the player. Fill it in with `updateItem`. */
    createItem: defineSteamMethod<{
        itemId: SteamWorkshopItemId;
        /**
         * The item stays hidden until the player accepts
         * https://steamcommunity.com/sharedfiles/workshoplegalagreement.
         */
        needsLegalAgreement: boolean;
    }>()({}),
    /** Changes only what is given. Resolves once the upload finishes. */
    updateItem: defineSteamMethod<void>()({
        itemId: steamWorkshopItemIdShape,
        title: optionalString,
        description: optionalString,
        tags: optionalShape([''], {
            alsoUndefined: true,
        }),
        visibility: optionalShape(enumShape(SteamWorkshopVisibility), {
            alsoUndefined: true,
        }),
        /** Replaces all of the item's files. Keys are paths like `levels/first.json`. */
        files: optionalShape(
            recordShape({
                keys: '',
                values: classShape(Uint8Array),
            }),
            {
                alsoUndefined: true,
            },
        ),
        /** A JPG, PNG, or GIF under 1 MB. */
        previewImage: optionalShape(classShape(Uint8Array), {
            alsoUndefined: true,
        }),
        changeNote: optionalString,
    }),
    vote: defineSteamMethod<void>()({
        itemId: steamWorkshopItemIdShape,
        isUpVote: false,
    }),
    /** Permanently deletes one of the player's own items. */
    deleteItem: defineSteamMethod<void>()({
        itemId: steamWorkshopItemIdShape,
    }),
};
