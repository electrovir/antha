import {BodyType} from '@antha/entity-core';
import {type Coords, type PartialWithUndefined} from '@augment-vir/common';
import {defineShape, enumShape, optionalShape} from 'object-shape-tester';
import {type EntityPhysics2d} from './entity-physics.js';
import {physicsShapeDefinitionShape} from './shape-definitions.js';

/**
 * Which axes a body can't move along (`linear`) and whether it can't turn (`angularZ`).
 *
 * @category Internal
 */
export type MotionLocks2d = BodyState['motionLocks'];

/**
 * Shape definition for {@link BodyState}.
 *
 * @category Internal
 */
export const bodyStateShape = defineShape({
    position: {
        x: 0,
        y: 0,
    },
    /**
     * Box2D's own cosine and sine rather than an angle, because converting to an angle and back
     * shifts the rotation slightly, which would make a loaded snapshot differ from its source.
     */
    rotation: {
        cosine: 1,
        sine: 0,
    },
    velocity: {
        x: 0,
        y: 0,
    },
    angularVelocity: 0,
    type: enumShape(BodyType, BodyType.Static),
    gravityScale: 1,
    linearDamping: 0,
    angularDamping: 0,
    /** Game units per second. */
    sleepThreshold: 0,
    isSleepDisabled: false,
    enableHitEvents: false,
    isDisabled: false,
    isBullet: false,
    motionLocks: {
        linearX: false,
        linearY: false,
        angularZ: false,
    },
    /**
     * Material values from {@link EntityPhysics2d.setMaterial}, used on every shape in place of the
     * values in the shape definitions.
     */
    material: {
        density: optionalShape(0, {
            alsoUndefined: true,
        }),
        friction: optionalShape(0, {
            alsoUndefined: true,
        }),
        restitution: optionalShape(0, {
            alsoUndefined: true,
        }),
        rollingResistance: optionalShape(0, {
            alsoUndefined: true,
        }),
        tangentSpeed: optionalShape(0, {
            alsoUndefined: true,
        }),
        userMaterialId: optionalShape(0, {
            alsoUndefined: true,
        }),
    },
    /** Shapes from {@link EntityPhysics2d.setShapes}, used in place of the physics definition's. */
    shapes: optionalShape([physicsShapeDefinitionShape], {
        alsoUndefined: true,
    }),
    /** From {@link EntityPhysics2d.setMassData}, used in place of the mass from the shapes. */
    massData: optionalShape(
        {
            mass: 0,
            /** In body space. */
            center: {
                x: 0,
                y: 0,
            },
            /** Around `center`. */
            rotationalInertia: 0,
        },
        {
            alsoUndefined: true,
        },
    ),
});

/**
 * Everything about a body that changes as it moves or that its methods can change. Included in
 * entity snapshots.
 *
 * @category Internal
 */
export type BodyState = typeof bodyStateShape.runtimeType;

/**
 * Where a new body starts. Leave any field out for a body at rest at the origin, with the rest of
 * its settings from its physics definition.
 *
 * @category Internal
 */
export type InitialBodyState = PartialWithUndefined<
    Omit<BodyState, 'rotation'> & {
        /** An angle in radians, or Box2D's exact rotation from a {@link BodyState}. */
        rotation: number | BodyState['rotation'];
    }
>;

/**
 * A body's mass, where its center of mass is, and how hard it is to spin.
 *
 * @category Internal
 */
export type MassData2d = NonNullable<BodyState['massData']>;

/**
 * A position and rotation.
 *
 * @category Internal
 */
export type Transform2d = {
    position: Coords;
    rotation: number;
};

/**
 * A body's or joint's id in Box2D, which is 8 bytes and so is split across two numbers.
 *
 * @category Internal
 */
export type Box2dId = {
    index: number;
    tag: number;
};
