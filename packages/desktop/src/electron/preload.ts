/* node:coverage disable: this only runs as the game page's Electron preload script. */
import {anthaDesktopGlobalKey, anthaDesktopIpcChannels, type AnthaDesktopApi} from '@antha/util';
import {contextBridge, ipcRenderer} from 'electron';
import {
    steamGamepadRumbleIpcChannel,
    steamGamepadsIpcChannel,
    steamVirtualGamepadIdPart,
    type SteamGamepadSnapshot,
} from '../steam/steam-virtual-gamepad.js';
import {installSteamGamepadShim} from './steam-gamepad-shim.js';

contextBridge.exposeInMainWorld(anthaDesktopGlobalKey, {
    quit() {
        ipcRenderer.send(anthaDesktopIpcChannels.quit);
    },
} satisfies AnthaDesktopApi);

/** Only Linux has Steam Input virtual gamepads. */
if (process.platform === 'linux') {
    contextBridge.executeInMainWorld({
        func: installSteamGamepadShim,
        args: [
            {
                replacedIdPart: steamVirtualGamepadIdPart,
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
