import {
    type EntityJoint,
    type EntityStore,
    readBindingValues,
    readWasmFloat32s,
} from '@antha/entity-core';
import {assertWrap} from '@augment-vir/assert';
import {getEnumValues, type PartialWithUndefined} from '@augment-vir/common';
import {
    defineShape,
    exactShape,
    intersectShape,
    partialShape,
    unionShape,
} from 'object-shape-tester';
import {type Box3dId} from './body-state.js';
import {type MainModule as Box3dModule} from './box3d/box3d.mjs';
import {box3dJointTypes, writeJointDefinition} from './entity-joint-bindings.js';
import {baseJointSettings, JointType, jointTypeSettings} from './joint-settings.js';

/**
 * The settings of a joint, for {@link EntityJoint3d.update}. Leave a setting out for Box3D's
 * default.
 *
 * @category Internal
 */
export type JointSettings3d<Type extends JointType = JointType> = {
    [ThisType in Type]: PartialWithUndefined<
        typeof baseJointSettings & (typeof jointTypeSettings)[ThisType]
    >;
}[Type];

/**
 * How to connect two bodies with a joint. Leave a setting out for Box3D's default.
 *
 * @category Internal
 */
export type JointDefinition3d<Type extends JointType = JointType> = {
    [ThisType in Type]: {
        type: ThisType;
    } & JointSettings3d<ThisType>;
}[Type];

/**
 * Shape definition for {@link JointDefinition3d}.
 *
 * @category Internal
 */
export const jointDefinition3dShape = unionShape(
    ...assertWrap.isLengthAtLeast(
        getEnumValues(JointType).map((type) => {
            return intersectShape(
                defineShape({
                    type: exactShape(type),
                }),
                partialShape({
                    ...baseJointSettings,
                    ...jointTypeSettings[type],
                }),
            );
        }),
        1,
    ),
);

/**
 * What {@link EntityJoint3d.read} reads for every joint type, in the order the bindings write it.
 *
 * @category Internal
 */
export const baseJointReading = {
    /** The force the joint applied to body B in the last step. */
    constraintForce: {
        x: 0,
        y: 0,
        z: 0,
    },
    constraintTorque: {
        x: 0,
        y: 0,
        z: 0,
    },
    /** How far apart the joint's frames have been pulled, in meters. */
    linearSeparation: 0,
    /** How far the joint's frames have been twisted apart, in radians. */
    angularSeparation: 0,
};

/**
 * What {@link EntityJoint3d.read} adds for each joint type, in the order the bindings write it.
 *
 * @category Internal
 */
export const jointTypeReadings = {
    [JointType.Parallel]: {},
    [JointType.Distance]: {
        length: 0,
        motorForce: 0,
    },
    [JointType.Filter]: {},
    [JointType.Motor]: {},
    [JointType.Prismatic]: {
        translation: 0,
        speed: 0,
        motorForce: 0,
    },
    [JointType.Revolute]: {
        angle: 0,
        motorTorque: 0,
    },
    [JointType.Spherical]: {
        coneAngle: 0,
        twistAngle: 0,
        motorTorque: {
            x: 0,
            y: 0,
            z: 0,
        },
    },
    [JointType.Weld]: {},
    [JointType.Wheel]: {
        spinSpeed: 0,
        spinTorque: 0,
        steeringAngle: 0,
        steeringTorque: 0,
    },
} satisfies Record<JointType, object>;

/**
 * What a joint is doing right now, from {@link EntityJoint3d.read}.
 *
 * @category Internal
 */
export type JointReading3d<Type extends JointType = JointType> = {
    [ThisType in Type]: typeof baseJointReading & (typeof jointTypeReadings)[ThisType];
}[Type];

/**
 * A joint between two entities' bodies. Create one with {@link EntityStore.addJoint}.
 *
 * @category Internal
 */
export class EntityJoint3d<Type extends JointType = JointType>
    implements EntityJoint<JointDefinition3d<Type>>
{
    constructor(
        protected readonly box3d: Box3dModule,
        /** The id the entity store gave this joint. */
        public readonly jointId: number,
        /** The Box3D joint this controls. */
        public readonly box3dJointId: Readonly<Box3dId>,
        protected definition: JointDefinition3d<Type>,
    ) {}

    /** The joint's settings, including every {@link EntityJoint3d.update}. */
    public getDefinition(): JointDefinition3d<Type> {
        return structuredClone(this.definition);
    }

    /** Changes some of the joint's settings and wakes its bodies. */
    public update(settings: Readonly<JointSettings3d<Type>>) {
        this.definition = {
            ...this.definition,
            ...settings,
        };
        writeJointDefinition(this.box3d, this.definition);
        this.box3d._updateJoint(
            this.box3dJointId.index,
            this.box3dJointId.tag,
            box3dJointTypes[this.definition.type],
        );
    }

    /** Reads what the joint did in the last step. */
    public read() {
        const pointer = this.box3d._readJoint(
            this.box3dJointId.index,
            this.box3dJointId.tag,
            box3dJointTypes[this.definition.type],
        );
        return readBindingValues<JointReading3d>(
            {
                ...baseJointReading,
                ...jointTypeReadings[this.definition.type],
            },
            readWasmFloat32s(this.box3d, pointer, 13),
        ) satisfies JointReading3d as JointReading3d<Type>;
    }
}
