/* node:coverage disable: this only calls Steam. */
import {type SteamApi, SteamEventType, SteamHardware} from '@antha/steam';
import {assert} from '@augment-vir/assert';
import {createArray} from '@augment-vir/common';
import {createOutputBuffer, readNativeText} from '../native-buffers.js';
import {
    type SteamMethodImplementations,
    type SteamworksContext,
} from '../steam-method-implementations.js';

/** Steam's `ESteamHardware`. */
const hardwareByNumber: Readonly<Record<number, SteamHardware>> = {
    1: SteamHardware.Deck,
    2: SteamHardware.Machine,
    3: SteamHardware.Frame,
};

/** Steam gives no limits for either of these. */
const launchCommandByteCount = 4096;
const dlcNameByteCount = 1024;

/**
 * Implements `steam.apps`.
 *
 * @category Internal
 */
export function createAppMethods({
    dispatcher,
    launchArgs,
    sendEvent,
    steamworks: {
        functions: {SteamApps, SteamUtils},
    },
}: Readonly<SteamworksContext>): SteamMethodImplementations<SteamApi['apps']> {
    function readSteamLaunchCommand() {
        const command = Buffer.alloc(launchCommandByteCount);
        SteamApps.GetLaunchCommandLine(command, command.length);
        return readNativeText(command);
    }

    dispatcher.on('DlcInstalled', ({appId}) => {
        sendEvent({
            type: SteamEventType.DlcInstalled,
            data: {
                appId,
            },
        });
    });
    /** A `steam://` link opened while the game is already running. */
    dispatcher.on('NewUrlLaunchParameters', () => {
        sendEvent({
            type: SteamEventType.JoinRequested,
            data: {
                connect: readSteamLaunchCommand(),
                friendId: undefined,
            },
        });
    });

    return {
        getEnvironment() {
            return {
                hardware: hardwareByNumber[SteamUtils.IsRunningOnSteamHardware()],
                isBigPicture: SteamUtils.IsSteamInBigPictureMode(),
                language: SteamApps.GetCurrentGameLanguage() || '',
            };
        },
        getLaunchCommand() {
            /** Steam only fills this in for games that turn it on on the Steamworks site. */
            return readSteamLaunchCommand() || launchArgs.join(' ');
        },
        isOwned({appId}) {
            return SteamApps.BIsSubscribedApp(appId);
        },
        listDlc() {
            return createArray(SteamApps.GetDLCCount(), (index) => {
                const appId = createOutputBuffer('uint32');
                const isAvailable = createOutputBuffer('uint32');
                const name = Buffer.alloc(dlcNameByteCount);
                assert.isTrue(
                    SteamApps.BGetDLCDataByIndex(index, appId, isAvailable, name, name.length),
                    'Steam failed to read a DLC.',
                );

                return {
                    appId: appId.readUInt32LE(),
                    name: readNativeText(name),
                    isAvailable: !!isAvailable.readUInt8(),
                    isInstalled: SteamApps.BIsDlcInstalled(appId.readUInt32LE()),
                };
            });
        },
        installDlc({appId}) {
            SteamApps.InstallDLC(appId);
        },
    };
}
