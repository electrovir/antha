/* node:coverage disable: this needs Valve's library and a running Steam client. */
// cspell:words koffi
import {check} from '@augment-vir/assert';
import {type ArrayElement, mapObjectValues} from '@augment-vir/common';
import {currentOperatingSystem} from '@augment-vir/node';
import {type TypeObject} from 'koffi';
import {readNativeText} from './native-buffers.js';
import {type SteamworksCallback, type SteamworksCallbackSource} from './steamworks-dispatcher.js';
import {
    type NativeFunctionDefinition,
    type NativeInteger,
    type SteamworksFunctions,
    type SteamworksInterfaceDefinition,
    steamworksInterfaces,
} from './steamworks-functions.js';
import {
    createSteamworksStructTypes,
    findCallbackName,
    type NativeStructData,
    steamworksCallbacks,
    type SteamworksStructName,
    type steamworksStructs,
} from './steamworks-structs.js';

/**
 * A message that arrived over a peer-to-peer connection.
 *
 * @category Internal
 */
export type SteamworksNetworkMessage = {
    connectionId: number;
    senderId: NativeInteger;
    data: Uint8Array;
};

/**
 * A live connection to the Steam client.
 *
 * @category Internal
 */
export type SteamworksConnection = Awaited<ReturnType<typeof connectSteamworks>>;

/** Steam's `ESteamAPIInitResult` for success. */
const initSuccess = 0;

/** Steam's `SteamErrMsg`. */
const errorMessageByteCount = 1024;

/** The most messages to take from Steam at a time. */
const messageBatchSize = 64;

/** Steam's `ESteamAPICallFailure`. */
const callFailureNames: Readonly<Record<number, string>> = {
    [-1]: 'unknown reason',
    0: 'Steam closed',
    1: 'network failure',
    2: 'invalid call',
    3: 'mismatched callback',
};

/**
 * Loads Valve's library and connects to the running Steam client. Rejects when Steam isn't running
 * and when the player doesn't own the app.
 *
 * @category Internal
 */
export async function connectSteamworks({
    appId,
    libraryPath,
}: Readonly<{
    appId: number;
    libraryPath: string;
}>) {
    /** Imported on demand so a game that doesn't use Steam never loads koffi's native module. */
    const {default: koffi} = await import('koffi');

    const nativeTypes: Record<
        ArrayElement<NativeFunctionDefinition['params']> | NativeFunctionDefinition['returns'],
        TypeObject | string
    > = {
        bool: 'bool',
        float: 'float',
        int32: 'int32',
        pointer: 'void *',
        string: 'str',
        /** Steam's `SteamParamStringArray_t`. */
        stringList: koffi.pointer(
            koffi.struct({
                strings: 'const char **',
                count: 'int32',
            }),
        ),
        uint32: 'uint32',
        uint64: 'uint64',
        void: 'void',
    };
    const {callbacks: callbackTypes, structs: structTypes} = createSteamworksStructTypes(
        koffi,
        currentOperatingSystem,
    );

    /**
     * Steam rejects a game it didn't launch unless these are set. They're set even when it did,
     * because a game started from another Steam game inherits that game's values.
     */
    process.env.SteamAppId = `${appId}`;
    process.env.SteamGameId = `${appId}`;

    const library = koffi.load(libraryPath);

    function bindFunction(name: string, {params, returns}: Readonly<NativeFunctionDefinition>) {
        return library.func(
            name,
            nativeTypes[returns],
            params.map((param) => nativeTypes[param]),
        );
    }

    /**
     * Everything is bound before connecting, so a library from an SDK that's too old or too new
     * fails here instead of in the middle of a game.
     */
    const boundInterfaces = mapObjectValues(
        steamworksInterfaces satisfies Record<string, SteamworksInterfaceDefinition> as Record<
            string,
            SteamworksInterfaceDefinition
        >,
        (interfaceName, {accessor, functions}) => {
            return {
                getInterface: bindFunction(accessor, {
                    params: [],
                    returns: 'uint64',
                }),
                functions: mapObjectValues(functions, (functionName, {params, returns}) => {
                    return bindFunction(`SteamAPI_I${interfaceName}_${functionName}`, {
                        params: [
                            'uint64',
                            ...params,
                        ],
                        returns,
                    });
                }),
            };
        },
    );
    const init = bindFunction('SteamAPI_InitFlat', {
        params: ['pointer'],
        returns: 'int32',
    });
    const getPipe = bindFunction('SteamAPI_GetHSteamPipe', {
        params: [],
        returns: 'int32',
    });
    const startManualDispatch = bindFunction('SteamAPI_ManualDispatch_Init', {
        params: [],
        returns: 'void',
    });
    const runFrame = bindFunction('SteamAPI_ManualDispatch_RunFrame', {
        params: ['int32'],
        returns: 'void',
    });
    const getNextCallback = bindFunction('SteamAPI_ManualDispatch_GetNextCallback', {
        params: [
            'int32',
            'pointer',
        ],
        returns: 'bool',
    });
    const freeLastCallback = bindFunction('SteamAPI_ManualDispatch_FreeLastCallback', {
        params: ['int32'],
        returns: 'void',
    });
    const getCallResult = bindFunction('SteamAPI_ManualDispatch_GetAPICallResult', {
        params: [
            'int32',
            'uint64',
            'pointer',
            'int32',
            'int32',
            'pointer',
        ],
        returns: 'bool',
    });
    const releaseMessage = bindFunction('SteamAPI_SteamNetworkingMessage_t_Release', {
        params: ['pointer'],
        returns: 'void',
    });

    const errorMessage = Buffer.alloc(errorMessageByteCount);
    if (init(errorMessage) !== initSuccess) {
        throw new Error(`Steam didn't start: ${readNativeText(errorMessage)}`);
    }
    startManualDispatch();
    const pipe: number = getPipe();

    const functions = mapObjectValues(
        boundInterfaces,
        (interfaceName, {functions: boundFunctions, getInterface}) => {
            const interfacePointer: NativeInteger = getInterface();

            return mapObjectValues(boundFunctions, (functionName, boundFunction) => {
                return (...args: ReadonlyArray<unknown>): unknown => {
                    return boundFunction(
                        interfacePointer,
                        ...args.map((arg) => {
                            return check.isArray(arg)
                                ? {
                                      strings: arg,
                                      count: arg.length,
                                  }
                                : arg;
                        }),
                    );
                };
            });
        },
    ) as unknown as SteamworksFunctions;

    const callbackMessage = Buffer.alloc(koffi.sizeof(structTypes.CallbackMessage));

    const callbackSource: SteamworksCallbackSource = {
        takeNextCallback() {
            if (!getNextCallback(pipe, callbackMessage)) {
                return undefined;
            }

            try {
                const {callbackId, data} = koffi.decode(
                    callbackMessage,
                    structTypes.CallbackMessage,
                ) as NativeStructData<typeof steamworksStructs.CallbackMessage>;
                const name = findCallbackName(callbackId);

                return {
                    callback:
                        name &&
                        ({
                            name,
                            data: koffi.decode(data, callbackTypes[name]),
                        } as SteamworksCallback),
                };
            } finally {
                freeLastCallback(pipe);
            }
        },
        readCallResult(callId, name) {
            const resultBuffer = Buffer.alloc(koffi.sizeof(callbackTypes[name]));
            const didFail = Buffer.alloc(1);

            if (
                !getCallResult(
                    pipe,
                    callId,
                    resultBuffer,
                    resultBuffer.length,
                    steamworksCallbacks[name].id,
                    didFail,
                ) ||
                didFail.readUInt8()
            ) {
                const reason = functions.SteamUtils.GetAPICallFailureReason(callId);
                throw new Error(
                    `Steam failed to finish ${name}: ${callFailureNames[reason] || reason}.`,
                );
            }

            return koffi.decode(resultBuffer, callbackTypes[name]);
        },
    };

    return {
        appId,
        callbackSource,
        functions,
        /** Makes Steam queue up everything that happened since the last call. */
        runFrame() {
            runFrame(pipe);
        },
        /** Creates a buffer that a Steam function can write a struct into. */
        createStructBuffer(name: SteamworksStructName) {
            return Buffer.alloc(koffi.sizeof(structTypes[name]));
        },
        /** Reads a buffer from `createStructBuffer` after a Steam function has filled it. */
        decodeStruct<const Name extends SteamworksStructName>(
            name: Name,
            buffer: Readonly<Buffer>,
        ): NativeStructData<(typeof steamworksStructs)[Name]> {
            return koffi.decode(buffer, structTypes[name]);
        },
        /** Takes the oldest messages from a poll group. Empty once there are none left. */
        takeMessages(pollGroupId: number) {
            const messagePointers = new BigUint64Array(messageBatchSize);
            const messageCount = functions.SteamNetworkingSockets.ReceiveMessagesOnPollGroup(
                pollGroupId,
                messagePointers,
                messageBatchSize,
            );

            return [...messagePointers.subarray(0, messageCount)].map(
                (messagePointer): SteamworksNetworkMessage => {
                    const {connectionId, data, dataByteCount, sender} = koffi.decode(
                        messagePointer,
                        structTypes.NetworkingMessage,
                    ) as NativeStructData<typeof steamworksStructs.NetworkingMessage>;
                    const copiedData: Uint8Array = dataByteCount
                        ? koffi.decode(data, 'uint8', dataByteCount)
                        : new Uint8Array();
                    releaseMessage(messagePointer);

                    return {
                        connectionId,
                        senderId: sender.userId,
                        data: copiedData,
                    };
                },
            );
        },
    };
}
