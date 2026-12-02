import {BodyType} from '@antha/entity-core';
import {type Coords3d, type PartialWithUndefined} from '@augment-vir/common';
import {defineShape, enumShape, optionalShape} from 'object-shape-tester';
import {type EntityPhysics3d} from './entity-physics.js';
import {physicsShapeDefinitionShape} from './shape-definitions.js';
import {coordsShapeInit, physicsMaterialShapeInit} from './shape-init.js';

/**
 * Which world axes a body can't move along (`linear`) or turn around (`angular`).
 *
 * @category Internal
 */
export type MotionLocks3d = BodyState['motionLocks'];

/**
 * A rotation as a unit quaternion.
 *
 * @category Internal
 */
export type Quaternion = BodyState['rotation'];

/**
 * Shape definition for {@link BodyState}.
 *
 * @category Internal
 */
export const bodyStateShape = defineShape({
    position: {
        x: 0,
        y: 0,
        z: 0,
    },
    rotation: {
        x: 0,
        y: 0,
        z: 0,
        w: 1,
    },
    velocity: {
        x: 0,
        y: 0,
        z: 0,
    },
    angularVelocity: {
        x: 0,
        y: 0,
        z: 0,
    },
    type: enumShape(BodyType, BodyType.Static),
    gravityScale: 1,
    linearDamping: 0,
    angularDamping: 0,
    /** Meters per second. */
    sleepThreshold: 0,
    isSleepDisabled: false,
    enableHitEvents: false,
    isDisabled: false,
    isBullet: false,
    motionLocks: {
        linearX: false,
        linearY: false,
        linearZ: false,
        angularX: false,
        angularY: false,
        angularZ: false,
    },
    /**
     * Material values from {@link EntityPhysics3d.setMaterial}, used on every shape in place of the
     * values in the shape definitions.
     */
    material: physicsMaterialShapeInit,
    /** Shapes from {@link EntityPhysics3d.setShapes}, used in place of the physics definition's. */
    shapes: optionalShape(
        [
            physicsShapeDefinitionShape,
        ],
        {
            alsoUndefined: true,
        },
    ),
    /** From {@link EntityPhysics3d.setMassData}, used in place of the mass from the shapes. */
    massData: optionalShape(
        {
            mass: 0,
            /** In body space. */
            center: coordsShapeInit,
            /**
             * The inertia tensor around `center`, one column per axis. A shape lined up with the
             * body's axes only has values in `x.x`, `y.y`, and `z.z`.
             */
            rotationalInertia: {
                x: coordsShapeInit,
                y: coordsShapeInit,
                z: coordsShapeInit,
            },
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
export type InitialBodyState = PartialWithUndefined<BodyState>;

/**
 * A body's mass, where its center of mass is, and how hard it is to spin around each axis.
 *
 * @category Internal
 */
export type MassData3d = NonNullable<BodyState['massData']>;

/**
 * A position and rotation.
 *
 * @category Internal
 */
export type Transform3d = {
    position: Coords3d;
    rotation: Quaternion;
};

/**
 * A body's or joint's id in Box3D, which is 8 bytes and so is split across two numbers.
 *
 * @category Internal
 */
export type Box3dId = {
    index: number;
    tag: number;
};
