import {flattenBindingValues} from '@antha/entity-core';
import {writeInputFloats} from './box2d-bindings.js';
import {type MainModule as Box2dModule} from './box2d/box2d.mjs';
import {type JointDefinition2d} from './entity-joint.js';
import {baseJointSettings, JointType, jointTypeSettings} from './joint-settings.js';

/**
 * The values of Box2D's `b2JointType` enum.
 *
 * @category Internal
 */
export const box2dJointTypes: Record<JointType, number> = {
    [JointType.Distance]: 0,
    [JointType.Filter]: 1,
    [JointType.Motor]: 2,
    [JointType.Mover]: 3,
    [JointType.Pogo]: 4,
    [JointType.Prismatic]: 5,
    [JointType.Revolute]: 6,
    [JointType.Weld]: 7,
    [JointType.Wheel]: 8,
};

/**
 * Writes a joint definition's settings where the next joint creation binding call reads them.
 * Settings the definition leaves out are written as their defaults for its joint type.
 *
 * @category Internal
 */
export function writeJointDefinition(
    box2d: Box2dModule,
    definition: Readonly<{type: JointDefinition2d['type']}>,
) {
    const values = flattenBindingValues(
        {
            ...baseJointSettings,
            ...jointTypeSettings[definition.type],
        },
        definition,
    );
    writeInputFloats(box2d, values);
}
