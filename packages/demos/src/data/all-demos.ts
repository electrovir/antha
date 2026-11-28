import {arrayToObject} from '@augment-vir/common';
import {type AnthaDemo} from './demo.js';
import {basicEngineDemo} from './demos/1-basic-engine.demo.js';
import {playerMovementDemo} from './demos/10-player-movement.demo.js';
import {stutterDetectionDemo} from './demos/11-stutter-detection.demo.js';
import {multiplayerRoomConnectionDemo} from './demos/12-room-connection.demo.js';
import {multiplayerRoomSelectionDemo} from './demos/13-room-selection.demo.js';
import {multiplayerPlayerModeDemo} from './demos/14-multiplayer-player-mode.demo.js';
import {onScreenKeyboardDemo} from './demos/16-on-screen-keyboard.demo.js';
import {singleplayerToMultiplayerDemo} from './demos/17-singleplayer-to-multiplayer.demo.js';
import {multiplayerRoomSwitchingDemo} from './demos/18-multiplayer-room-switching.demo.js';
import {virtualViewportDemo} from './demos/19-virtual-viewport.demo.js';
import {graphics2dDemo} from './demos/2-graphics-2d.demo.js';
import {eventTriggeredModsDemo} from './demos/20-event-triggered-mods.demo.js';
import {inputIconsDemo} from './demos/21-input-icons.demo.js';
import {authoritativeClientDemo} from './demos/22-authoritative-client.demo.js';
import {physics3dDemo} from './demos/23-physics-3d.demo.js';
import {playerDeviceMapDemo} from './demos/24-player-device-map.demo.js';
import {rumbleTestDemo} from './demos/25-rumble-test.demo.js';
import {audioEngineDemo} from './demos/3-audio-engine.demo.js';
import {entitiesDemo} from './demos/4-entities.demo.js';
import {spriteMovementDemo} from './demos/5-sprite-movement.demo.js';
import {assetLoadingDemo} from './demos/6-asset-loading.demo.js';
import {entityAssetLoadingDemo} from './demos/7-entity-asset-loading.demo.js';
import {rawInputsDemo} from './demos/8-raw-inputs.demo.js';
import {inputBindingsDemo} from './demos/9-input-bindings.demo.js';

export const allDemos: AnthaDemo[] = [
    basicEngineDemo,
    graphics2dDemo,
    audioEngineDemo,
    entitiesDemo,
    spriteMovementDemo,
    assetLoadingDemo,
    entityAssetLoadingDemo,
    rawInputsDemo,
    inputBindingsDemo,
    playerMovementDemo,
    stutterDetectionDemo,
    multiplayerRoomConnectionDemo,
    multiplayerRoomSelectionDemo,
    multiplayerPlayerModeDemo,
    onScreenKeyboardDemo,
    singleplayerToMultiplayerDemo,
    multiplayerRoomSwitchingDemo,
    virtualViewportDemo,
    eventTriggeredModsDemo,
    inputIconsDemo,
    authoritativeClientDemo,
    physics3dDemo,
    playerDeviceMapDemo,
    rumbleTestDemo,
];

export const allDemosByPathKey = arrayToObject(allDemos, (demo) => {
    return {
        key: demo.demoPathId,
        value: demo,
    };
});
