import {assert} from '@augment-vir/assert';
import {describe, it, testWeb} from '@augment-vir/test';
import {html} from 'element-vir';
import {InputDeviceType} from 'input-device-handler';
import {InputDirection} from '../raw-inputs/raw-input.js';
import {AnthaBindingAssignmentsDebug} from './antha-binding-assignments-debug.element.js';

describe(AnthaBindingAssignmentsDebug.tagName, () => {
    it('renders with undefined binding assignments', async () => {
        const fixture = await testWeb.render(html`
            <${AnthaBindingAssignmentsDebug.assign({
                bindingAssignments: undefined,
                playerBindingOverrides: undefined,
            })}></${AnthaBindingAssignmentsDebug}>
        `);

        assert.instanceOf(fixture, AnthaBindingAssignmentsDebug);

        testWeb.cleanupRender();
    });

    it('renders with keyboard binding assignments', async () => {
        const fixture = await testWeb.render(html`
            <${AnthaBindingAssignmentsDebug.assign({
                bindingAssignments: {
                    [InputDeviceType.Keyboard]: {
                        moveUp: [
                            {
                                inputName: 'button-keyW',
                                direction: InputDirection.Positive,
                            },
                        ],
                    },
                },
                playerBindingOverrides: undefined,
            })}></${AnthaBindingAssignmentsDebug}>
        `);

        assert.instanceOf(fixture, AnthaBindingAssignmentsDebug);

        testWeb.cleanupRender();
    });

    it('renders with gamepad binding assignments', async () => {
        const fixture = await testWeb.render(html`
            <${AnthaBindingAssignmentsDebug.assign({
                bindingAssignments: {
                    [InputDeviceType.Gamepad]: {
                        moveUp: [
                            {
                                inputName: 'button-12',
                                direction: InputDirection.Positive,
                            },
                        ],
                    },
                },
                playerBindingOverrides: undefined,
            })}></${AnthaBindingAssignmentsDebug}>
        `);

        assert.instanceOf(fixture, AnthaBindingAssignmentsDebug);

        testWeb.cleanupRender();
    });

    it('renders with player binding overrides', async () => {
        const fixture = await testWeb.render(html`
            <${AnthaBindingAssignmentsDebug.assign({
                bindingAssignments: {},
                playerBindingOverrides: {
                    [5]: {
                        [InputDeviceType.Keyboard]: {
                            moveUp: [
                                {
                                    inputName: 'button-ArrowUp',
                                    direction: InputDirection.Positive,
                                },
                            ],
                        },
                    },
                },
            })}></${AnthaBindingAssignmentsDebug}>
        `);

        assert.isIn('Player 5 overrides', fixture.shadowRoot?.textContent || '');

        testWeb.cleanupRender();
    });

    it('renders with empty binding assignments', async () => {
        const fixture = await testWeb.render(html`
            <${AnthaBindingAssignmentsDebug.assign({
                bindingAssignments: {},
                playerBindingOverrides: {},
            })}></${AnthaBindingAssignmentsDebug}>
        `);

        assert.instanceOf(fixture, AnthaBindingAssignmentsDebug);

        testWeb.cleanupRender();
    });
});
