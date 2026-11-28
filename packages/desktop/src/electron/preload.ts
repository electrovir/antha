/* node:coverage disable: this only runs as the game page's Electron preload script. */
import {contextBridge, ipcRenderer} from 'electron';
import {
    type SteamGamepadSnapshot,
    steamGamepadRumbleIpcChannel,
    steamGamepadsIpcChannel,
    steamVirtualGamepadIdPart,
} from '../steam/steam-virtual-gamepad.js';
import {installSteamGamepadShim} from './steam-gamepad-shim.js';

contextBridge.executeInMainWorld({
    func: installSteamGamepadShim,
    args: [
        {
            replacedIdPart: steamVirtualGamepadIdPart,
            sendRumble(rumble) {
                ipcRenderer.send(steamGamepadRumbleIpcChannel, rumble);
            },
            subscribe(listener) {
                ipcRenderer.on(steamGamepadsIpcChannel, (event, pads: SteamGamepadSnapshot[]) => {
                    listener(pads);
                });
            },
        } satisfies Parameters<typeof installSteamGamepadShim>[0],
    ],
});
