// cspell:words koffi
import {check} from '@augment-vir/assert';
import {getObjectTypedEntries, mapObjectValues, type SelectFrom} from '@augment-vir/common';
import {OperatingSystem} from '@augment-vir/node';
import type * as Koffi from 'koffi';
import {type NativeInteger} from './steamworks-functions.js';

/**
 * Every field type besides byte arrays, text, and nested structs.
 *
 * @category Internal
 */
export type NativeFieldTypes = {
    bool: boolean;
    float: number;
    int32: number;
    int64: NativeInteger;
    pointer: bigint | null;
    /** Same as `uint64`, but a C++ class that Steam packs without any alignment. */
    steamId: NativeInteger;
    uint8: number;
    uint16: number;
    uint32: number;
    uint64: NativeInteger;
};

/**
 * The type of one field in a C struct.
 *
 * @category Internal
 */
export type NativeField =
    | keyof NativeFieldTypes
    | {
          byteCount: number;
      }
    | {
          /** The size of a `char` array that holds text ending in a null character. */
          textByteCount: number;
      }
    | {
          struct: NativeStruct;
      };

/**
 * A C struct's fields, in order.
 *
 * @category Internal
 */
export type NativeStruct = {
    [FieldName in string]: NativeField;
};

/**
 * What one field of a struct decodes to.
 *
 * @category Internal
 */
export type NativeFieldValue<Field> = Field extends keyof NativeFieldTypes
    ? NativeFieldTypes[Field]
    : Field extends {struct: infer Struct}
      ? NativeStructData<Struct>
      : Field extends {byteCount: number}
        ? Uint8Array
        : string;

/**
 * What a struct's fields decode to.
 *
 * @category Internal
 */
export type NativeStructData<Struct> = {
    [FieldName in keyof Struct]: NativeFieldValue<Struct[FieldName]>;
};

/** `SteamNetworkingIdentity`, for a player. */
const networkingIdentity = {
    /** Its type and its size. */
    header: {
        byteCount: 8,
    },
    userId: 'steamId',
    rest: {
        byteCount: 120,
    },
} as const satisfies NativeStruct;

/**
 * Structs that Steam fills in when asked, from Steamworks SDK 1.65's headers.
 *
 * @category Internal
 */
export const steamworksStructs = {
    /** `CallbackMsg_t` */
    CallbackMessage: {
        userHandle: 'int32',
        callbackId: 'int32',
        data: 'pointer',
        dataByteCount: 'int32',
    },
    /** `LeaderboardEntry_t` */
    LeaderboardEntry: {
        userId: 'steamId',
        globalRank: 'int32',
        score: 'int32',
        detailCount: 'int32',
        fileId: 'uint64',
    },
    /** `SteamNetworkingMessage_t` */
    NetworkingMessage: {
        data: 'pointer',
        dataByteCount: 'int32',
        connectionId: 'uint32',
        sender: {
            struct: networkingIdentity,
        },
    },
    /** `SteamUGCDetails_t` */
    WorkshopItemDetails: {
        itemId: 'uint64',
        result: 'int32',
        fileType: 'int32',
        creatorAppId: 'uint32',
        consumerAppId: 'uint32',
        title: {
            textByteCount: 129,
        },
        description: {
            textByteCount: 8000,
        },
        ownerId: 'uint64',
        createdAtSeconds: 'uint32',
        updatedAtSeconds: 'uint32',
        addedToListAtSeconds: 'uint32',
        visibility: 'int32',
        isBanned: 'bool',
        isAcceptedForUse: 'bool',
        areTagsCutOff: 'bool',
        /** Separated with commas. */
        tags: {
            textByteCount: 1025,
        },
        fileId: 'uint64',
        previewFileId: 'uint64',
        fileName: {
            textByteCount: 260,
        },
        fileByteCount: 'int32',
        previewFileByteCount: 'int32',
        url: {
            textByteCount: 256,
        },
        upVoteCount: 'uint32',
        downVoteCount: 'uint32',
        score: 'float',
        childCount: 'uint32',
        totalFilesByteCount: 'uint64',
    },
} as const satisfies Record<string, NativeStruct>;

/**
 * The callbacks and call results this package reads, from Steamworks SDK 1.65's headers. Each is
 * named like its C struct, without the `_t`.
 *
 * @category Internal
 */
export const steamworksCallbacks = {
    AvatarImageLoaded: {
        id: 334,
        fields: {
            userId: 'steamId',
            imageId: 'int32',
            width: 'int32',
            height: 'int32',
        },
    },
    CreateItemResult: {
        id: 3403,
        fields: {
            result: 'int32',
            itemId: 'uint64',
            needsLegalAgreement: 'bool',
        },
    },
    DeleteItemResult: {
        id: 3417,
        fields: {
            result: 'int32',
            itemId: 'uint64',
        },
    },
    DlcInstalled: {
        id: 1005,
        fields: {
            appId: 'uint32',
        },
    },
    DownloadItemResult: {
        id: 3406,
        fields: {
            appId: 'uint32',
            itemId: 'uint64',
            result: 'int32',
        },
    },
    GameLobbyJoinRequested: {
        id: 333,
        fields: {
            lobbyId: 'steamId',
            friendId: 'steamId',
        },
    },
    GameOverlayActivated: {
        id: 331,
        fields: {
            isOpen: 'uint8',
            isUserInitiated: 'bool',
            appId: 'uint32',
            overlayProcessId: 'uint32',
        },
    },
    GameRichPresenceJoinRequested: {
        id: 337,
        fields: {
            friendId: 'steamId',
            connect: {
                textByteCount: 256,
            },
        },
    },
    GamepadTextInputDismissed: {
        id: 714,
        fields: {
            isSubmitted: 'bool',
            textByteCount: 'uint32',
            appId: 'uint32',
        },
    },
    GetTicketForWebApiResponse: {
        id: 168,
        fields: {
            ticketId: 'uint32',
            result: 'int32',
            ticketByteCount: 'int32',
            ticket: {
                byteCount: 2560,
            },
        },
    },
    ItemInstalled: {
        id: 3405,
        fields: {
            appId: 'uint32',
            itemId: 'uint64',
            legacyContentId: 'uint64',
            manifestId: 'uint64',
        },
    },
    LeaderboardFindResult: {
        id: 1104,
        fields: {
            leaderboardId: 'uint64',
            isFound: 'uint8',
        },
    },
    LeaderboardScoresDownloaded: {
        id: 1105,
        fields: {
            leaderboardId: 'uint64',
            entriesId: 'uint64',
            entryCount: 'int32',
        },
    },
    LeaderboardScoreUploaded: {
        id: 1106,
        fields: {
            isSuccess: 'uint8',
            leaderboardId: 'uint64',
            score: 'int32',
            isScoreChanged: 'uint8',
            globalRank: 'int32',
            previousGlobalRank: 'int32',
        },
    },
    LobbyChatUpdate: {
        id: 506,
        fields: {
            lobbyId: 'uint64',
            changedUserId: 'uint64',
            changingUserId: 'uint64',
            change: 'uint32',
        },
    },
    LobbyCreated: {
        id: 513,
        fields: {
            result: 'int32',
            lobbyId: 'uint64',
        },
    },
    LobbyDataUpdate: {
        id: 505,
        fields: {
            lobbyId: 'uint64',
            memberId: 'uint64',
            isSuccess: 'uint8',
        },
    },
    LobbyEnter: {
        id: 504,
        fields: {
            lobbyId: 'uint64',
            chatPermissions: 'uint32',
            isLocked: 'bool',
            response: 'uint32',
        },
    },
    LobbyKicked: {
        id: 512,
        fields: {
            lobbyId: 'uint64',
            adminId: 'uint64',
            isFromDisconnect: 'uint8',
        },
    },
    LobbyMatchList: {
        id: 510,
        fields: {
            lobbyCount: 'uint32',
        },
    },
    NewUrlLaunchParameters: {
        id: 1014,
        fields: {
            /** C++ gives an empty struct one byte, and koffi doesn't allow empty ones. */
            empty: 'uint8',
        },
    },
    PersonaStateChange: {
        id: 304,
        fields: {
            userId: 'uint64',
            changeFlags: 'int32',
        },
    },
    RemoteStorageSubscribePublishedFileResult: {
        id: 1313,
        fields: {
            result: 'int32',
            itemId: 'uint64',
        },
    },
    RemoteStorageUnsubscribePublishedFileResult: {
        id: 1315,
        fields: {
            result: 'int32',
            itemId: 'uint64',
        },
    },
    SetUserItemVoteResult: {
        id: 3408,
        fields: {
            itemId: 'uint64',
            result: 'int32',
            isUpVote: 'bool',
        },
    },
    /** Says that the result of an earlier call is ready to be read. */
    SteamAPICallCompleted: {
        id: 703,
        fields: {
            callId: 'uint64',
            callbackId: 'int32',
            dataByteCount: 'uint32',
        },
    },
    /** Its C struct is named `SteamNetConnectionStatusChangedCallback_t`. */
    SteamNetConnectionStatusChanged: {
        id: 1221,
        fields: {
            connectionId: 'uint32',
            info: {
                struct: {
                    peer: {
                        struct: networkingIdentity,
                    },
                    userData: 'int64',
                    listenSocketId: 'uint32',
                    remoteAddress: {
                        byteCount: 18,
                    },
                    padding: 'uint16',
                    remoteDataCenterId: 'uint32',
                    relayDataCenterId: 'uint32',
                    state: 'int32',
                    endReasonCode: 'int32',
                    endReason: {
                        textByteCount: 128,
                    },
                    description: {
                        textByteCount: 128,
                    },
                    flags: 'int32',
                    reserved: {
                        byteCount: 252,
                    },
                },
            },
            oldState: 'int32',
        },
    },
    SteamUGCQueryCompleted: {
        id: 3401,
        fields: {
            queryId: 'uint64',
            result: 'int32',
            returnedCount: 'uint32',
            totalCount: 'uint32',
            isCached: 'bool',
            nextCursor: {
                textByteCount: 256,
            },
        },
    },
    SubmitItemUpdateResult: {
        id: 3404,
        fields: {
            result: 'int32',
            needsLegalAgreement: 'bool',
            itemId: 'uint64',
        },
    },
    UserStatsStored: {
        id: 1102,
        fields: {
            gameId: 'uint64',
            result: 'int32',
        },
    },
} as const satisfies Record<string, {id: number; fields: NativeStruct}>;

/**
 * The names in {@link steamworksStructs}.
 *
 * @category Internal
 */
export type SteamworksStructName = keyof typeof steamworksStructs;

/**
 * The names in {@link steamworksCallbacks}.
 *
 * @category Internal
 */
export type SteamworksCallbackName = keyof typeof steamworksCallbacks;

/**
 * What one of {@link steamworksCallbacks} decodes to.
 *
 * @category Internal
 */
export type SteamworksCallbackData<Name extends SteamworksCallbackName> = NativeStructData<
    (typeof steamworksCallbacks)[Name]['fields']
>;

/** Steam's headers set `#pragma pack` to 4 outside Windows. */
const maxAlignments: Record<OperatingSystem, number> = {
    [OperatingSystem.Linux]: 4,
    [OperatingSystem.Mac]: 4,
    [OperatingSystem.Windows]: 8,
};

type KoffiLibrary = SelectFrom<typeof Koffi, {alignof: true; array: true; struct: true}>;

/** The C type, and an alignment for the ones that don't use their natural one. */
const nativeFieldTypes: Record<
    keyof NativeFieldTypes,
    {type: string; alignment?: number | undefined}
> = {
    bool: {
        type: 'bool',
    },
    float: {
        type: 'float',
    },
    int32: {
        type: 'int32',
    },
    int64: {
        type: 'int64',
    },
    pointer: {
        type: 'void *',
    },
    steamId: {
        type: 'uint64',
        alignment: 1,
    },
    uint8: {
        type: 'uint8',
    },
    uint16: {
        type: 'uint16',
    },
    uint32: {
        type: 'uint32',
    },
    uint64: {
        type: 'uint64',
    },
};

function createKoffiFieldType(
    koffi: KoffiLibrary,
    {field, maxAlignment}: Readonly<{field: NativeField; maxAlignment: number}>,
): [
    alignment: number,
    type: Parameters<KoffiLibrary['alignof']>[0],
] {
    if (check.isString(field)) {
        const {alignment, type} = nativeFieldTypes[field];
        return [
            Math.min(alignment ?? koffi.alignof(type), maxAlignment),
            type,
        ];
    } else if ('struct' in field) {
        const type = createKoffiStruct(koffi, {
            fields: field.struct,
            maxAlignment,
        });
        return [
            koffi.alignof(type),
            type,
        ];
    } else {
        return [
            1,
            'byteCount' in field
                ? koffi.array('uint8', field.byteCount)
                : koffi.array('char', field.textByteCount, 'String'),
        ];
    }
}

/** Return type needed for recursion. */
function createKoffiStruct(
    koffi: KoffiLibrary,
    {fields, maxAlignment}: Readonly<{fields: NativeStruct; maxAlignment: number}>,
): Koffi.TypeObject {
    return koffi.struct(
        mapObjectValues(fields, (fieldName, field) => {
            return createKoffiFieldType(koffi, {
                field,
                maxAlignment,
            });
        }),
    );
}

/**
 * Creates koffi types for every struct and callback, laid out the way Steam's library for the given
 * operating system lays them out.
 *
 * @category Internal
 */
export function createSteamworksStructTypes(koffi: KoffiLibrary, operatingSystem: OperatingSystem) {
    const maxAlignment = maxAlignments[operatingSystem];

    return {
        callbacks: mapObjectValues(steamworksCallbacks, (name, {fields}) => {
            return createKoffiStruct(koffi, {
                fields,
                maxAlignment,
            });
        }),
        structs: mapObjectValues(steamworksStructs, (name, fields) => {
            return createKoffiStruct(koffi, {
                fields,
                maxAlignment,
            });
        }),
    };
}

const callbackNamesById = new Map<number, SteamworksCallbackName>(
    getObjectTypedEntries(steamworksCallbacks).map(
        ([
            name,
            {id},
        ]) => {
            return [
                id,
                name,
            ];
        },
    ),
);

/**
 * Finds the callback with an id. Steam sends plenty of callbacks this package has no use for.
 *
 * @category Internal
 */
export function findCallbackName(callbackId: number) {
    return callbackNamesById.get(callbackId);
}
