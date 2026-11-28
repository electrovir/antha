import {getObjectTypedEntries, getObjectTypedKeys, removeDuplicates} from '@augment-vir/common';
import {css, defineElement, html} from 'element-vir';
import {type DeviceTypeBindingAssignments, type PlayerBindingOverrides} from './player-bindings.js';

/**
 * An element for debugging the shared bindings and each player's binding overrides.
 *
 * @category Debug
 */
export const AnthaBindingAssignmentsDebug = defineElement<{
    bindingAssignments: DeviceTypeBindingAssignments | undefined;
    playerBindingOverrides: PlayerBindingOverrides | undefined;
}>()({
    tagName: 'antha-binding-assignments',
    styles: css`
        :host {
            text-shadow:
                -1px -1px 0 white,
                1px -1px 0 white,
                -1px 1px 0 white,
                1px 1px 0 white;
        }
        h3,
        h4 {
            margin: 4px;
        }
    `,
    render({inputs}) {
        return [
            [
                'All players',
                inputs.bindingAssignments || {},
            ] as const,
            ...getObjectTypedEntries(inputs.playerBindingOverrides || {}).map(
                ([
                    playerPosition,
                    deviceTypeBindingAssignments,
                ]) => {
                    return [
                        `Player ${playerPosition} overrides`,
                        deviceTypeBindingAssignments,
                    ] as const;
                },
            ),
        ].map(
            ([
                heading,
                deviceTypeBindingAssignments,
            ]) => {
                const deviceTypeEntries = getObjectTypedEntries(deviceTypeBindingAssignments);
                const bindingNames = removeDuplicates(
                    deviceTypeEntries.flatMap(
                        ([
                            ,
                            bindingAssignments,
                        ]) => getObjectTypedKeys(bindingAssignments),
                    ),
                );
                const playerBindings = bindingNames.map((bindingName) => {
                    const bindingsRows = deviceTypeEntries.flatMap(
                        ([
                            deviceType,
                            bindingAssignments,
                        ]) => {
                            return (bindingAssignments[bindingName] || []).map((binding) => {
                                return html`
                                    <tr>
                                        <td>${deviceType}:</td>
                                        <td>${binding.inputName}</td>
                                    </tr>
                                `;
                            });
                        },
                    );

                    return html`
                        <section class="binding">
                            <h4>${bindingName}</h4>
                            <table><tbody>${bindingsRows}</tbody></table>
                        </section>
                    `;
                });

                return html`
                    <h3>${heading}</h3>
                    ${playerBindings}
                `;
            },
        );
    },
});
