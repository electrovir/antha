/**
 * A 64-bit integer from Steam, which is only a `bigint` when it is too big for a `number`.
 *
 * @category Internal
 */
export type NativeInteger = number | bigint;

/**
 * What each C type takes as an argument.
 *
 * @category Internal
 */
export type NativeParamTypes = {
    bool: boolean;
    float: number;
    int32: number;
    /** `undefined` is a null pointer. */
    pointer: Uint8Array | BigUint64Array | NativeInteger | undefined;
    /** `undefined` is a null pointer. */
    string: string | undefined;
    stringList: ReadonlyArray<string>;
    uint32: number;
    uint64: NativeInteger;
};

/**
 * What each C type becomes when a function returns it.
 *
 * @category Internal
 */
export type NativeReturnTypes = {
    bool: boolean;
    int32: number;
    /** `null` is a null pointer. */
    string: string | null;
    uint32: number;
    uint64: NativeInteger;
    void: void;
};

/**
 * A C function's signature, using names for the C types that Steam's functions take.
 *
 * @category Internal
 */
export type NativeFunctionDefinition = {
    params: ReadonlyArray<keyof NativeParamTypes>;
    returns: keyof NativeReturnTypes;
};

/**
 * One of Steam's interfaces: the C function that returns a pointer to it, and its own functions.
 *
 * @category Internal
 */
export type SteamworksInterfaceDefinition = {
    accessor: string;
    functions: Readonly<Record<string, NativeFunctionDefinition>>;
};

/**
 * The Steam functions this package calls, from Steamworks SDK 1.65's `steam_api_flat.h`. Each C
 * function is named `SteamAPI_I<interface>_<function>`, and takes the pointer that `accessor`
 * returns as its first argument.
 *
 * @category Internal
 */
export const steamworksInterfaces = {
    SteamApps: {
        accessor: 'SteamAPI_SteamApps_v009',
        functions: {
            BGetDLCDataByIndex: {
                params: [
                    'int32',
                    'pointer',
                    'pointer',
                    'pointer',
                    'int32',
                ],
                returns: 'bool',
            },
            BIsDlcInstalled: {
                params: ['uint32'],
                returns: 'bool',
            },
            BIsSubscribedApp: {
                params: ['uint32'],
                returns: 'bool',
            },
            GetCurrentGameLanguage: {
                params: [],
                returns: 'string',
            },
            GetDLCCount: {
                params: [],
                returns: 'int32',
            },
            GetLaunchCommandLine: {
                params: [
                    'pointer',
                    'int32',
                ],
                returns: 'int32',
            },
            InstallDLC: {
                params: ['uint32'],
                returns: 'void',
            },
        },
    },
    SteamFriends: {
        accessor: 'SteamAPI_SteamFriends_v018',
        functions: {
            ActivateGameOverlay: {
                params: ['string'],
                returns: 'void',
            },
            ActivateGameOverlayInviteDialog: {
                params: ['uint64'],
                returns: 'void',
            },
            ActivateGameOverlayToStore: {
                params: [
                    'uint32',
                    'int32',
                ],
                returns: 'void',
            },
            ActivateGameOverlayToUser: {
                params: [
                    'string',
                    'uint64',
                ],
                returns: 'void',
            },
            ActivateGameOverlayToWebPage: {
                params: [
                    'string',
                    'int32',
                ],
                returns: 'void',
            },
            ClearRichPresence: {
                params: [],
                returns: 'void',
            },
            GetFriendByIndex: {
                params: [
                    'int32',
                    'int32',
                ],
                returns: 'uint64',
            },
            GetFriendCount: {
                params: ['int32'],
                returns: 'int32',
            },
            GetFriendPersonaName: {
                params: ['uint64'],
                returns: 'string',
            },
            GetFriendPersonaState: {
                params: ['uint64'],
                returns: 'int32',
            },
            GetLargeFriendAvatar: {
                params: ['uint64'],
                returns: 'int32',
            },
            GetMediumFriendAvatar: {
                params: ['uint64'],
                returns: 'int32',
            },
            GetSmallFriendAvatar: {
                params: ['uint64'],
                returns: 'int32',
            },
            RequestUserInformation: {
                params: [
                    'uint64',
                    'bool',
                ],
                returns: 'bool',
            },
            SetRichPresence: {
                params: [
                    'string',
                    'string',
                ],
                returns: 'bool',
            },
        },
    },
    SteamMatchmaking: {
        accessor: 'SteamAPI_SteamMatchmaking_v009',
        functions: {
            AddRequestLobbyListDistanceFilter: {
                params: ['int32'],
                returns: 'void',
            },
            AddRequestLobbyListResultCountFilter: {
                params: ['int32'],
                returns: 'void',
            },
            AddRequestLobbyListStringFilter: {
                params: [
                    'string',
                    'string',
                    'int32',
                ],
                returns: 'void',
            },
            CreateLobby: {
                params: [
                    'int32',
                    'int32',
                ],
                returns: 'uint64',
            },
            GetLobbyByIndex: {
                params: ['int32'],
                returns: 'uint64',
            },
            GetLobbyDataByIndex: {
                params: [
                    'uint64',
                    'int32',
                    'pointer',
                    'int32',
                    'pointer',
                    'int32',
                ],
                returns: 'bool',
            },
            GetLobbyDataCount: {
                params: ['uint64'],
                returns: 'int32',
            },
            GetLobbyMemberByIndex: {
                params: [
                    'uint64',
                    'int32',
                ],
                returns: 'uint64',
            },
            GetLobbyMemberLimit: {
                params: ['uint64'],
                returns: 'int32',
            },
            GetLobbyOwner: {
                params: ['uint64'],
                returns: 'uint64',
            },
            GetNumLobbyMembers: {
                params: ['uint64'],
                returns: 'int32',
            },
            InviteUserToLobby: {
                params: [
                    'uint64',
                    'uint64',
                ],
                returns: 'bool',
            },
            JoinLobby: {
                params: ['uint64'],
                returns: 'uint64',
            },
            LeaveLobby: {
                params: ['uint64'],
                returns: 'void',
            },
            RequestLobbyList: {
                params: [],
                returns: 'uint64',
            },
            SetLobbyData: {
                params: [
                    'uint64',
                    'string',
                    'string',
                ],
                returns: 'bool',
            },
            SetLobbyJoinable: {
                params: [
                    'uint64',
                    'bool',
                ],
                returns: 'bool',
            },
        },
    },
    SteamNetworkingSockets: {
        accessor: 'SteamAPI_SteamNetworkingSockets_SteamAPI_v013',
        functions: {
            AcceptConnection: {
                params: ['uint32'],
                returns: 'int32',
            },
            CloseConnection: {
                params: [
                    'uint32',
                    'int32',
                    'string',
                    'bool',
                ],
                returns: 'bool',
            },
            CloseListenSocket: {
                params: ['uint32'],
                returns: 'bool',
            },
            ConnectP2P: {
                params: [
                    'pointer',
                    'int32',
                    'int32',
                    'pointer',
                ],
                returns: 'uint32',
            },
            CreateListenSocketP2P: {
                params: [
                    'int32',
                    'int32',
                    'pointer',
                ],
                returns: 'uint32',
            },
            CreatePollGroup: {
                params: [],
                returns: 'uint32',
            },
            ReceiveMessagesOnPollGroup: {
                params: [
                    'uint32',
                    'pointer',
                    'int32',
                ],
                returns: 'int32',
            },
            SendMessageToConnection: {
                params: [
                    'uint32',
                    'pointer',
                    'uint32',
                    'int32',
                    'pointer',
                ],
                returns: 'int32',
            },
            SetConnectionPollGroup: {
                params: [
                    'uint32',
                    'uint32',
                ],
                returns: 'bool',
            },
        },
    },
    SteamRemoteStorage: {
        accessor: 'SteamAPI_SteamRemoteStorage_v016',
        functions: {
            FileDelete: {
                params: ['string'],
                returns: 'bool',
            },
            FileExists: {
                params: ['string'],
                returns: 'bool',
            },
            FileRead: {
                params: [
                    'string',
                    'pointer',
                    'int32',
                ],
                returns: 'int32',
            },
            FileWrite: {
                params: [
                    'string',
                    'pointer',
                    'int32',
                ],
                returns: 'bool',
            },
            GetFileCount: {
                params: [],
                returns: 'int32',
            },
            GetFileNameAndSize: {
                params: [
                    'int32',
                    'pointer',
                ],
                returns: 'string',
            },
            GetFileSize: {
                params: ['string'],
                returns: 'int32',
            },
            IsCloudEnabledForAccount: {
                params: [],
                returns: 'bool',
            },
            IsCloudEnabledForApp: {
                params: [],
                returns: 'bool',
            },
        },
    },
    SteamUGC: {
        accessor: 'SteamAPI_SteamUGC_v021',
        functions: {
            AddRequiredTag: {
                params: [
                    'uint64',
                    'string',
                ],
                returns: 'bool',
            },
            CreateItem: {
                params: [
                    'uint32',
                    'int32',
                ],
                returns: 'uint64',
            },
            CreateQueryAllUGCRequestPage: {
                params: [
                    'int32',
                    'int32',
                    'uint32',
                    'uint32',
                    'uint32',
                ],
                returns: 'uint64',
            },
            CreateQueryUGCDetailsRequest: {
                params: [
                    'pointer',
                    'uint32',
                ],
                returns: 'uint64',
            },
            DeleteItem: {
                params: ['uint64'],
                returns: 'uint64',
            },
            DownloadItem: {
                params: [
                    'uint64',
                    'bool',
                ],
                returns: 'bool',
            },
            GetItemInstallInfo: {
                params: [
                    'uint64',
                    'pointer',
                    'pointer',
                    'uint32',
                    'pointer',
                ],
                returns: 'bool',
            },
            GetItemState: {
                params: ['uint64'],
                returns: 'uint32',
            },
            GetNumSubscribedItems: {
                params: ['bool'],
                returns: 'uint32',
            },
            GetQueryUGCPreviewURL: {
                params: [
                    'uint64',
                    'uint32',
                    'pointer',
                    'uint32',
                ],
                returns: 'bool',
            },
            GetQueryUGCResult: {
                params: [
                    'uint64',
                    'uint32',
                    'pointer',
                ],
                returns: 'bool',
            },
            GetSubscribedItems: {
                params: [
                    'pointer',
                    'uint32',
                    'bool',
                ],
                returns: 'uint32',
            },
            ReleaseQueryUGCRequest: {
                params: ['uint64'],
                returns: 'bool',
            },
            SendQueryUGCRequest: {
                params: ['uint64'],
                returns: 'uint64',
            },
            SetItemContent: {
                params: [
                    'uint64',
                    'string',
                ],
                returns: 'bool',
            },
            SetItemDescription: {
                params: [
                    'uint64',
                    'string',
                ],
                returns: 'bool',
            },
            SetItemPreview: {
                params: [
                    'uint64',
                    'string',
                ],
                returns: 'bool',
            },
            SetItemTags: {
                params: [
                    'uint64',
                    'stringList',
                    'bool',
                ],
                returns: 'bool',
            },
            SetItemTitle: {
                params: [
                    'uint64',
                    'string',
                ],
                returns: 'bool',
            },
            SetItemVisibility: {
                params: [
                    'uint64',
                    'int32',
                ],
                returns: 'bool',
            },
            SetReturnLongDescription: {
                params: [
                    'uint64',
                    'bool',
                ],
                returns: 'bool',
            },
            SetSearchText: {
                params: [
                    'uint64',
                    'string',
                ],
                returns: 'bool',
            },
            SetUserItemVote: {
                params: [
                    'uint64',
                    'bool',
                ],
                returns: 'uint64',
            },
            StartItemUpdate: {
                params: [
                    'uint32',
                    'uint64',
                ],
                returns: 'uint64',
            },
            SubmitItemUpdate: {
                params: [
                    'uint64',
                    'string',
                ],
                returns: 'uint64',
            },
            SubscribeItem: {
                params: ['uint64'],
                returns: 'uint64',
            },
            UnsubscribeItem: {
                params: ['uint64'],
                returns: 'uint64',
            },
        },
    },
    SteamUser: {
        accessor: 'SteamAPI_SteamUser_v023',
        functions: {
            CancelAuthTicket: {
                params: ['uint32'],
                returns: 'void',
            },
            GetAuthTicketForWebApi: {
                params: ['string'],
                returns: 'uint32',
            },
            GetSteamID: {
                params: [],
                returns: 'uint64',
            },
        },
    },
    SteamUserStats: {
        accessor: 'SteamAPI_SteamUserStats_v013',
        functions: {
            ClearAchievement: {
                params: ['string'],
                returns: 'bool',
            },
            DownloadLeaderboardEntries: {
                params: [
                    'uint64',
                    'int32',
                    'int32',
                    'int32',
                ],
                returns: 'uint64',
            },
            FindLeaderboard: {
                params: ['string'],
                returns: 'uint64',
            },
            FindOrCreateLeaderboard: {
                params: [
                    'string',
                    'int32',
                    'int32',
                ],
                returns: 'uint64',
            },
            GetAchievementAndUnlockTime: {
                params: [
                    'string',
                    'pointer',
                    'pointer',
                ],
                returns: 'bool',
            },
            GetAchievementDisplayAttribute: {
                params: [
                    'string',
                    'string',
                ],
                returns: 'string',
            },
            GetAchievementName: {
                params: ['uint32'],
                returns: 'string',
            },
            GetDownloadedLeaderboardEntry: {
                params: [
                    'uint64',
                    'int32',
                    'pointer',
                    'pointer',
                    'int32',
                ],
                returns: 'bool',
            },
            GetNumAchievements: {
                params: [],
                returns: 'uint32',
            },
            GetStatFloat: {
                params: [
                    'string',
                    'pointer',
                ],
                returns: 'bool',
            },
            GetStatInt32: {
                params: [
                    'string',
                    'pointer',
                ],
                returns: 'bool',
            },
            IndicateAchievementProgress: {
                params: [
                    'string',
                    'uint32',
                    'uint32',
                ],
                returns: 'bool',
            },
            SetAchievement: {
                params: ['string'],
                returns: 'bool',
            },
            SetStatFloat: {
                params: [
                    'string',
                    'float',
                ],
                returns: 'bool',
            },
            SetStatInt32: {
                params: [
                    'string',
                    'int32',
                ],
                returns: 'bool',
            },
            StoreStats: {
                params: [],
                returns: 'bool',
            },
            UploadLeaderboardScore: {
                params: [
                    'uint64',
                    'int32',
                    'int32',
                    'pointer',
                    'int32',
                ],
                returns: 'uint64',
            },
        },
    },
    SteamUtils: {
        accessor: 'SteamAPI_SteamUtils_v011',
        functions: {
            DismissFloatingGamepadTextInput: {
                params: [],
                returns: 'bool',
            },
            GetAPICallFailureReason: {
                params: ['uint64'],
                returns: 'int32',
            },
            GetAppID: {
                params: [],
                returns: 'uint32',
            },
            GetEnteredGamepadTextInput: {
                params: [
                    'pointer',
                    'uint32',
                ],
                returns: 'bool',
            },
            GetEnteredGamepadTextLength: {
                params: [],
                returns: 'uint32',
            },
            GetImageRGBA: {
                params: [
                    'int32',
                    'pointer',
                    'int32',
                ],
                returns: 'bool',
            },
            GetImageSize: {
                params: [
                    'int32',
                    'pointer',
                    'pointer',
                ],
                returns: 'bool',
            },
            IsOverlayEnabled: {
                params: [],
                returns: 'bool',
            },
            IsRunningOnSteamHardware: {
                params: [],
                returns: 'int32',
            },
            IsSteamInBigPictureMode: {
                params: [],
                returns: 'bool',
            },
            ShowFloatingGamepadTextInput: {
                params: [
                    'int32',
                    'int32',
                    'int32',
                    'int32',
                    'int32',
                ],
                returns: 'bool',
            },
            ShowGamepadTextInput: {
                params: [
                    'int32',
                    'int32',
                    'string',
                    'uint32',
                    'string',
                ],
                returns: 'bool',
            },
        },
    },
} as const satisfies Readonly<Record<string, SteamworksInterfaceDefinition>>;

/**
 * The names in {@link steamworksInterfaces}.
 *
 * @category Internal
 */
export type SteamworksInterfaceName = keyof typeof steamworksInterfaces;

/**
 * The arguments for a {@link NativeFunctionDefinition}.
 *
 * @category Internal
 */
export type NativeArgs<Params extends ReadonlyArray<keyof NativeParamTypes>> = {
    -readonly [Index in keyof Params]: NativeParamTypes[Params[Index]];
};

/**
 * A Steam function that's ready to call, without its interface pointer argument.
 *
 * @category Internal
 */
export type NativeFunction<Definition extends NativeFunctionDefinition> = (
    ...args: NativeArgs<Definition['params']>
) => NativeReturnTypes[Definition['returns']];

/**
 * Callable versions of everything in {@link steamworksInterfaces}, with the interface pointers
 * already filled in.
 *
 * @category Internal
 */
export type SteamworksFunctions = {
    [Name in SteamworksInterfaceName]: {
        [FunctionName in keyof (typeof steamworksInterfaces)[Name]['functions']]: (typeof steamworksInterfaces)[Name]['functions'][FunctionName] extends infer Definition extends
            NativeFunctionDefinition
            ? NativeFunction<Definition>
            : never;
    };
};
