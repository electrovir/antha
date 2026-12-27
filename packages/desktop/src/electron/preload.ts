/* node:coverage disable: this only runs as the game page's Electron preload script. */
import {lanBridgeGlobalKey, lanBridgeIpcChannels, type LanBridge} from '@antha/multiplayer-lan';
import {steamBridgeGlobalKey, steamBridgeIpcChannels, type SteamBridge} from '@antha/steam';
import {anthaDesktopGlobalKey, anthaDesktopIpcChannels, type AnthaDesktopApi} from '@antha/util';
import {contextBridge, ipcRenderer} from 'electron';
import {
    steamGamepadRumbleIpcChannel,
    steamGamepadsIpcChannel,
    type SteamGamepadSnapshot,
} from '../steam/steam-virtual-gamepad.js';
import {steamAvailableArg} from '../steamworks/steam-available-arg.js';
import {lanAvailableArg} from './lan-available-arg.js';
import {installSteamGamepadShim} from './steam-gamepad-shim.js';

contextBridge.exposeInMainWorld(anthaDesktopGlobalKey, {
    quit() {
        ipcRenderer.send(anthaDesktopIpcChannels.quit);
    },
} satisfies AnthaDesktopApi);

if (process.argv.includes(steamAvailableArg)) {
    contextBridge.exposeInMainWorld(steamBridgeGlobalKey, {
        async call(steamCall) {
            return await ipcRenderer.invoke(steamBridgeIpcChannels.call, steamCall);
        },
        onEvent(listener) {
            ipcRenderer.on(steamBridgeIpcChannels.onEvent, (event, steamEvent) => {
                listener(steamEvent);
            });
        },
    } satisfies SteamBridge);
}

if (process.argv.includes(lanAvailableArg)) {
    contextBridge.exposeInMainWorld(lanBridgeGlobalKey, {
        async host(params) {
            return await ipcRenderer.invoke(lanBridgeIpcChannels.host, params);
        },
        async stopHosting() {
            await ipcRenderer.invoke(lanBridgeIpcChannels.stopHosting);
        },
        async query(params) {
            await ipcRenderer.invoke(lanBridgeIpcChannels.query, params);
        },
        async connect(params) {
            return await ipcRenderer.invoke(lanBridgeIpcChannels.connect, params);
        },
        send(params) {
            ipcRenderer.send(lanBridgeIpcChannels.send, params);
        },
        close(params) {
            ipcRenderer.send(lanBridgeIpcChannels.close, params);
        },
        onEvent(listener) {
            ipcRenderer.on(lanBridgeIpcChannels.onEvent, (event, lanEvent) => {
                listener(lanEvent);
            });
        },
    } satisfies LanBridge);
}

/** Only Linux has Steam Input virtual gamepads. */
if (process.platform === 'linux') {
    contextBridge.executeInMainWorld({
        func: installSteamGamepadShim,
        args: [
            {
                sendRumble(rumble) {
                    ipcRenderer.send(steamGamepadRumbleIpcChannel, rumble);
                },
                subscribe(listener) {
                    ipcRenderer.on(
                        steamGamepadsIpcChannel,
                        (event, pads: SteamGamepadSnapshot[]) => {
                            listener(pads);
                        },
                    );
                },
            } satisfies Parameters<typeof installSteamGamepadShim>[0],
        ],
    });
}
