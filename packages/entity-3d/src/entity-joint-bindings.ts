import {flattenBindingValues} from '@antha/entity-core';
import {writeInput} from './box3d-bindings.js';
import {type MainModule as Box3dModule} from './box3d/box3d.mjs';
import {type JointDefinition3d} from './entity-joint.js';
import {baseJointSettings, JointType, jointTypeSettings} from './joint-settings.js';

/**
 * The values of Box3D's `b3JointType` enum.
 *
 * @category Internal
 */
export const box3dJointTypes: Record<JointType, number> = {
    [JointType.Parallel]: 0,
    [JointType.Distance]: 1,
    [JointType.Filter]: 2,
    [JointType.Motor]: 3,
    [JointType.Prismatic]: 4,
    [JointType.Revolute]: 5,
    [JointType.Spherical]: 6,
    [JointType.Weld]: 7,
    [JointType.Wheel]: 8,
};

/**
 * Writes a joint definition where the next joint binding call reads it.
 *
 * @category Internal
 */
export function writeJointDefinition(
    box3d: Box3dModule,
    definition: Readonly<{type: JointDefinition3d['type']}>,
) {
    writeInput(box3d, {
        floats: flattenBindingValues(
            {
                ...baseJointSettings,
                ...jointTypeSettings[definition.type],
            },
            definition,
        ),
    });
}
