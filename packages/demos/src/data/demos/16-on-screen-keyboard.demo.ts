import {AnthaEngine, defineAnthaMod, SkipExecution} from '@antha/engine';
import {
    AnthaKeyboard,
    createAnthaInputBindingsMod,
    createAnthaMenuMod,
    createAnthaReadRawInputMod,
    defaultMenuNavBindings,
    mapAllDevicesToPlayer,
    type AnthaInputBindingsModState,
    type AnthaMenuModState,
    type MenuNavBinding,
    type NavController,
} from '@antha/input';
import {LocalPlayerPosition} from '@antha/util';
import {createUtcFullDate} from 'date-vir';
import {defineElement, html, listen} from 'element-vir';
import {type AnthaDemo} from '../demo.js';

type OnScreenKeyboardDemoModState = AnthaInputBindingsModState<MenuNavBinding> & AnthaMenuModState;

const Demo16OnScreenKeyboard = defineElement<{
    navController: NavController;
}>()({
    tagName: 'demo-16-on-screen-keyboard',
    state() {
        return {
            value: '',
        };
    },
    render({inputs, state, updateState}) {
        return html`
            <${AnthaKeyboard.assign({
                navController: inputs.navController,
                value: state.value,
            })}
                ${listen(AnthaKeyboard.events.valueChange, (event) => {
                    updateState({
                        value: event.detail,
                    });
                })}
            ></${AnthaKeyboard}>
        `;
    },
});

const onScreenKeyboardDemoMod = defineAnthaMod<OnScreenKeyboardDemoModState>({
    modName: 'on-screen-keyboard-demo',
    execute({state}) {
        if (!state.navController) {
            return SkipExecution;
        }

        return html`
            <${Demo16OnScreenKeyboard.assign({
                navController: state.navController,
            })}></${Demo16OnScreenKeyboard}>
        `;
    },
});

export const onScreenKeyboardDemo: AnthaDemo = {
    demoName: 'On Screen Keyboard',
    demoPathId: 'on-screen-keyboard',
    demoSortDate: createUtcFullDate('2026-06-13'),
    engine() {
        return new AnthaEngine<OnScreenKeyboardDemoModState>({
            initState: {
                isInMenu: true,
            },
            mods: [
                createAnthaReadRawInputMod(),
                createAnthaInputBindingsMod<MenuNavBinding>({
                    bindingAssignments: {
                        [LocalPlayerPosition.One]: defaultMenuNavBindings,
                    },
                    devicePlayerMap: mapAllDevicesToPlayer(LocalPlayerPosition.One),
                }),
                createAnthaMenuMod(),
                onScreenKeyboardDemoMod,
            ],
        });
    },
};
