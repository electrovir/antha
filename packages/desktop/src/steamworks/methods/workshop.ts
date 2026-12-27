/* node:coverage disable: this only calls Steam. */
// cspell:words eugc
import {
    type SteamApi,
    SteamEventType,
    type SteamUserId,
    type SteamWorkshopItem,
    type SteamWorkshopItemId,
    SteamWorkshopSort,
    SteamWorkshopVisibility,
} from '@antha/steam';
import {assert} from '@augment-vir/assert';
import {
    awaitedBlockingMap,
    chunkArray,
    createArray,
    getObjectTypedEntries,
} from '@augment-vir/common';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {epochSecondsToIsoString} from '../../util/epoch-seconds-to-iso-string.js';
import {createOutputBuffer, readNativeText, toUint64Array} from '../native-buffers.js';
import {
    type SteamMethodImplementations,
    type SteamworksContext,
} from '../steam-method-implementations.js';
import {assertSteamSuccess, successResult} from '../steam-result.js';
import {type NativeInteger} from '../steamworks-functions.js';
import {
    getPreviewImageExtension,
    listWorkshopFiles,
    readWorkshopFile,
    writeWorkshopFiles,
} from '../workshop-files.js';

/** Steam's `EUGCQuery`. */
const sortNumbers: Readonly<Record<SteamWorkshopSort, number>> = {
    [SteamWorkshopSort.MostPopular]: 0,
    [SteamWorkshopSort.Newest]: 1,
    [SteamWorkshopSort.RecentlyUpdated]: 19,
    [SteamWorkshopSort.MostSubscribed]: 12,
    [SteamWorkshopSort.Trending]: 3,
};

/** Steam's `ERemoteStoragePublishedFileVisibility`. */
const visibilityNumbers: Readonly<Record<SteamWorkshopVisibility, number>> = {
    [SteamWorkshopVisibility.Public]: 0,
    [SteamWorkshopVisibility.FriendsOnly]: 1,
    [SteamWorkshopVisibility.Private]: 2,
    [SteamWorkshopVisibility.Unlisted]: 3,
};

/** Steam's `k_EUGCMatchingUGCType_Items_ReadyToUse`. */
const readyToUseItems = 2;
/** Steam's `k_EWorkshopFileTypeCommunity`. */
const communityItem = 0;
/** Steam's `kNumUGCResultsPerPage`, which also limits how many items can be looked up at once. */
const itemsPerQuery = 50;
const previewUrlByteCount = 1024;
const installPathByteCount = 4096;

/** Steam's `EItemState` flags. */
const itemStateFlags = {
    installed: 4,
    needsUpdate: 8,
    downloading: 16,
    downloadPending: 32,
} as const;

/**
 * Implements `steam.workshop`.
 *
 * @category Internal
 */
export function createWorkshopMethods({
    dispatcher,
    sendEvent,
    steamworks,
}: Readonly<SteamworksContext>): SteamMethodImplementations<SteamApi['workshop']> {
    function readItem(queryId: NativeInteger, index: number): SteamWorkshopItem | undefined {
        const detailsBuffer = steamworks.createStructBuffer('WorkshopItemDetails');

        if (!steamworks.functions.SteamUGC.GetQueryUGCResult(queryId, index, detailsBuffer)) {
            return undefined;
        }

        const details = steamworks.decodeStruct('WorkshopItemDetails', detailsBuffer);

        if (details.result !== successResult) {
            return undefined;
        }

        const previewUrl = Buffer.alloc(previewUrlByteCount);
        steamworks.functions.SteamUGC.GetQueryUGCPreviewURL(
            queryId,
            index,
            previewUrl,
            previewUrl.length,
        );

        return {
            itemId: String(details.itemId) as SteamWorkshopItemId,
            title: details.title,
            description: details.description,
            ownerId: String(details.ownerId) as SteamUserId,
            tags: details.tags.split(',').filter((tag) => tag),
            visibility: getObjectTypedEntries(visibilityNumbers).find(
                ([
                    ,
                    visibilityNumber,
                ]) => {
                    return visibilityNumber === details.visibility;
                },
            )?.[0],
            createdAt: epochSecondsToIsoString(details.createdAtSeconds),
            updatedAt: epochSecondsToIsoString(details.updatedAtSeconds),
            upVoteCount: details.upVoteCount,
            downVoteCount: details.downVoteCount,
            score: details.score,
            previewImageUrl: readNativeText(previewUrl) || undefined,
        };
    }

    async function runQuery(queryId: NativeInteger) {
        try {
            const {result, returnedCount, totalCount} = await dispatcher.waitForCall(
                steamworks.functions.SteamUGC.SendQueryUGCRequest(queryId),
                'SteamUGCQueryCompleted',
            );
            assertSteamSuccess(result, 'Steam failed to load Workshop items');

            return {
                items: createArray(returnedCount, (index) => {
                    return readItem(queryId, index);
                }).filter((item) => !!item),
                totalItemCount: totalCount,
            };
        } finally {
            steamworks.functions.SteamUGC.ReleaseQueryUGCRequest(queryId);
        }
    }

    function hasState(
        itemId: SteamWorkshopItemId | NativeInteger,
        state: keyof typeof itemStateFlags,
    ) {
        return !!(
            steamworks.functions.SteamUGC.GetItemState(BigInt(itemId)) & itemStateFlags[state]
        );
    }

    function getInstallPath(itemId: SteamWorkshopItemId) {
        const installPath = Buffer.alloc(installPathByteCount);
        assert.isTrue(
            steamworks.functions.SteamUGC.GetItemInstallInfo(
                BigInt(itemId),
                createOutputBuffer('uint64'),
                installPath,
                installPath.length,
                createOutputBuffer('uint32'),
            ),
            'That Workshop item is not installed.',
        );
        return readNativeText(installPath);
    }

    /** Steam also sends this for other games' items. */
    dispatcher.on('ItemInstalled', ({appId, itemId}) => {
        if (appId === steamworks.appId) {
            sendEvent({
                type: SteamEventType.WorkshopItemInstalled,
                data: {
                    itemId: String(itemId) as SteamWorkshopItemId,
                },
            });
        }
    });

    return {
        async search({page, sort, tags, text}) {
            const queryId = steamworks.functions.SteamUGC.CreateQueryAllUGCRequestPage(
                sortNumbers[sort],
                readyToUseItems,
                steamworks.appId,
                steamworks.appId,
                page,
            );
            if (text) {
                steamworks.functions.SteamUGC.SetSearchText(queryId, text);
            }
            tags?.forEach((tag) => {
                steamworks.functions.SteamUGC.AddRequiredTag(queryId, tag);
            });

            return await runQuery(queryId);
        },
        async getItems({itemIds}) {
            return (
                await awaitedBlockingMap(
                    chunkArray(itemIds, {
                        chunkSize: itemsPerQuery,
                    }),
                    async (chunkItemIds) => {
                        const queryId = steamworks.functions.SteamUGC.CreateQueryUGCDetailsRequest(
                            toUint64Array(chunkItemIds),
                            chunkItemIds.length,
                        );
                        steamworks.functions.SteamUGC.SetReturnLongDescription(queryId, true);

                        return (await runQuery(queryId)).items;
                    },
                )
            ).flat();
        },
        async subscribe({itemId}) {
            const {result} = await dispatcher.waitForCall(
                steamworks.functions.SteamUGC.SubscribeItem(BigInt(itemId)),
                'RemoteStorageSubscribePublishedFileResult',
            );
            assertSteamSuccess(result, 'Steam failed to subscribe to the Workshop item');
        },
        async unsubscribe({itemId}) {
            const {result} = await dispatcher.waitForCall(
                steamworks.functions.SteamUGC.UnsubscribeItem(BigInt(itemId)),
                'RemoteStorageUnsubscribePublishedFileResult',
            );
            assertSteamSuccess(result, 'Steam failed to unsubscribe from the Workshop item');
        },
        listSubscriptions() {
            const itemIds = new BigUint64Array(
                steamworks.functions.SteamUGC.GetNumSubscribedItems(false),
            );
            const itemCount = steamworks.functions.SteamUGC.GetSubscribedItems(
                itemIds,
                itemIds.length,
                false,
            );

            return [...itemIds.subarray(0, itemCount)].map((itemId) => {
                return {
                    itemId: String(itemId) as SteamWorkshopItemId,
                    isInstalled: hasState(itemId, 'installed'),
                    isDownloading:
                        hasState(itemId, 'downloading') || hasState(itemId, 'downloadPending'),
                    needsUpdate: hasState(itemId, 'needsUpdate'),
                };
            });
        },
        async download({itemId}) {
            if (hasState(itemId, 'installed') && !hasState(itemId, 'needsUpdate')) {
                return;
            }

            assert.isTrue(
                steamworks.functions.SteamUGC.DownloadItem(BigInt(itemId), true),
                'Steam refused to download the Workshop item.',
            );
            const download = await dispatcher.waitForCallback({
                name: 'DownloadItemResult',
                isMatch(downloadedItem) {
                    return (
                        downloadedItem.appId === steamworks.appId &&
                        String(downloadedItem.itemId) === itemId
                    );
                },
                /** Items can be any size. */
                timeout: undefined,
            });
            assert.isDefined(download);
            assertSteamSuccess(download.result, 'Steam failed to download the Workshop item');
        },
        async listFiles({itemId}) {
            return await listWorkshopFiles(getInstallPath(itemId));
        },
        async readFile({itemId, path}) {
            return await readWorkshopFile({
                installPath: getInstallPath(itemId),
                path,
            });
        },
        async createItem() {
            const {itemId, needsLegalAgreement, result} = await dispatcher.waitForCall(
                steamworks.functions.SteamUGC.CreateItem(steamworks.appId, communityItem),
                'CreateItemResult',
            );
            assertSteamSuccess(result, 'Steam failed to create a Workshop item');

            return {
                itemId: String(itemId) as SteamWorkshopItemId,
                needsLegalAgreement,
            };
        },
        async updateItem({
            changeNote,
            description,
            files,
            itemId,
            previewImage,
            tags,
            title,
            visibility,
        }) {
            const tempDirPath = await mkdtemp(join(tmpdir(), 'antha-workshop-'));

            try {
                const updateId = steamworks.functions.SteamUGC.StartItemUpdate(
                    steamworks.appId,
                    BigInt(itemId),
                );

                if (title != undefined) {
                    assert.isTrue(
                        steamworks.functions.SteamUGC.SetItemTitle(updateId, title),
                        'Steam refused the Workshop item title.',
                    );
                }
                if (description != undefined) {
                    assert.isTrue(
                        steamworks.functions.SteamUGC.SetItemDescription(updateId, description),
                        'Steam refused the Workshop item description.',
                    );
                }
                if (tags) {
                    assert.isTrue(
                        steamworks.functions.SteamUGC.SetItemTags(updateId, tags, false),
                        'Steam refused the Workshop item tags.',
                    );
                }
                if (visibility) {
                    assert.isTrue(
                        steamworks.functions.SteamUGC.SetItemVisibility(
                            updateId,
                            visibilityNumbers[visibility],
                        ),
                        'Steam refused the Workshop item visibility.',
                    );
                }
                if (files) {
                    const filesDirPath = join(tempDirPath, 'files');
                    await mkdir(filesDirPath);
                    await writeWorkshopFiles({
                        dirPath: filesDirPath,
                        files,
                    });
                    assert.isTrue(
                        steamworks.functions.SteamUGC.SetItemContent(updateId, filesDirPath),
                        'Steam refused the Workshop item files.',
                    );
                }
                if (previewImage) {
                    const previewImagePath = join(
                        tempDirPath,
                        `preview${getPreviewImageExtension(previewImage)}`,
                    );
                    await writeFile(previewImagePath, previewImage);
                    assert.isTrue(
                        steamworks.functions.SteamUGC.SetItemPreview(updateId, previewImagePath),
                        'Steam refused the Workshop item preview image.',
                    );
                }

                const {result} = await dispatcher.waitForCall(
                    steamworks.functions.SteamUGC.SubmitItemUpdate(
                        updateId,
                        changeNote || undefined,
                    ),
                    'SubmitItemUpdateResult',
                );
                assertSteamSuccess(result, 'Steam failed to update the Workshop item');
            } finally {
                /** Steam reads the files until the upload finishes. */
                await rm(tempDirPath, {
                    force: true,
                    recursive: true,
                });
            }
        },
        async vote({isUpVote, itemId}) {
            const {result} = await dispatcher.waitForCall(
                steamworks.functions.SteamUGC.SetUserItemVote(BigInt(itemId), isUpVote),
                'SetUserItemVoteResult',
            );
            assertSteamSuccess(result, 'Steam failed to vote on the Workshop item');
        },
        async deleteItem({itemId}) {
            const {result} = await dispatcher.waitForCall(
                steamworks.functions.SteamUGC.DeleteItem(BigInt(itemId)),
                'DeleteItemResult',
            );
            assertSteamSuccess(result, 'Steam failed to delete the Workshop item');
        },
    };
}
