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
import {type Box2dId} from './body-state.js';
import {type MainModule as Box2dModule} from './box2d/box2d.mjs';
import {box2dJointTypes, writeJointDefinition} from './entity-joint-bindings.js';
import {baseJointSettings, JointType, jointTypeSettings} from './joint-settings.js';

/**
 * Pogo settings that only apply when the joint is created.
 *
 * @category Internal
 */
export type PogoCreationSettings =
    | 'normal'
    | 'maxTensionForce'
    | 'maxCompressionForce'
    | 'impulse'
    | 'velocity';

/**
 * The settings of a joint, for {@link EntityJoint2d.update}. Leave a setting out for Box2D's
 * default.
 *
 * @category Internal
 */
export type JointSettings2d<Type extends JointType = JointType> = {
    [ThisType in Type]: PartialWithUndefined<
        typeof baseJointSettings &
            Omit<
                (typeof jointTypeSettings)[ThisType],
                ThisType extends JointType.Pogo ? PogoCreationSettings : never
            >
    >;
}[Type];

/**
 * How to connect two bodies with a joint. Leave a setting out for Box2D's default.
 *
 * @category Internal
 */
export type JointDefinition2d<Type extends JointType = JointType> = {
    [ThisType in Type]: {
        type: ThisType;
    } & PartialWithUndefined<typeof baseJointSettings & (typeof jointTypeSettings)[ThisType]>;
}[Type];

/**
 * Shape definition for {@link JointDefinition2d}.
 *
 * @category Internal
 */
export const jointDefinition2dShape = unionShape(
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
 * What {@link EntityJoint2d.read} reads for every joint type, in the order the bindings write it.
 *
 * @category Internal
 */
export const baseJointReading = {
    /** The force the joint applied to body B in the last step. */
    constraintForce: {
        x: 0,
        y: 0,
    },
    constraintTorque: 0,
    /** How far apart the joint's frames have been pulled, in game units. */
    linearSeparation: 0,
    /** How far the joint's frames have been twisted apart, in radians. */
    angularSeparation: 0,
};

/**
 * What {@link EntityJoint2d.read} adds for each joint type, in the order the bindings write it.
 *
 * @category Internal
 */
export const jointTypeReadings = {
    [JointType.Distance]: {
        length: 0,
        springForce: 0,
        motorForce: 0,
    },
    [JointType.Filter]: {},
    [JointType.Motor]: {},
    [JointType.Mover]: {},
    [JointType.Pogo]: {
        length: 0,
        speed: 0,
        impulse: 0,
    },
    [JointType.Prismatic]: {
        translation: 0,
        speed: 0,
        motorForce: 0,
    },
    [JointType.Revolute]: {
        angle: 0,
        speed: 0,
        motorTorque: 0,
    },
    [JointType.Weld]: {},
    [JointType.Wheel]: {
        motorTorque: 0,
    },
} satisfies Record<JointType, object>;

/**
 * What a joint is doing right now, from {@link EntityJoint2d.read}.
 *
 * @category Internal
 */
export type JointReading2d<Type extends JointType = JointType> = {
    [ThisType in Type]: typeof baseJointReading & (typeof jointTypeReadings)[ThisType];
}[Type];

/**
 * A joint between two entities' bodies. Create one with {@link EntityStore.addJoint}.
 *
 * @category Internal
 */
export class EntityJoint2d<Type extends JointType = JointType>
    implements EntityJoint<JointDefinition2d<Type>>
{
    constructor(
        protected readonly box2d: Box2dModule,
        /** The id the entity store gave this joint. */
        public readonly jointId: number,
        /** The Box2D joint this controls. */
        public readonly box2dJointId: Readonly<Box2dId>,
        protected definition: JointDefinition2d<Type>,
    ) {}

    /** The joint's settings, including every {@link EntityJoint2d.update}. */
    public getDefinition(): JointDefinition2d<Type> {
        return structuredClone(this.definition);
    }

    /** Changes some of the joint's settings and wakes its bodies. */
    public update(settings: Readonly<JointSettings2d<Type>>) {
        this.definition = {
            ...this.definition,
            ...settings,
        };
        writeJointDefinition(this.box2d, this.definition);
        this.box2d._updateJoint(
            this.box2dJointId.index,
            this.box2dJointId.tag,
            box2dJointTypes[this.definition.type],
        );
    }

    /** Reads what the joint did in the last step. */
    public read() {
        const pointer = this.box2d._readJoint(
            this.box2dJointId.index,
            this.box2dJointId.tag,
            box2dJointTypes[this.definition.type],
        );
        return readBindingValues<JointReading2d>(
            {
                ...baseJointReading,
                ...jointTypeReadings[this.definition.type],
            },
            readWasmFloat32s(this.box2d, pointer, 8),
        ) satisfies JointReading2d as JointReading2d<Type>;
    }
}
