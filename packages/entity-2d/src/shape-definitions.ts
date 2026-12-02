// cspell:words ragdoll rrggbb

import {type BaseEntityPhysicsDefinition} from '@antha/entity-core';
import {type Coords, type PartialWithUndefined} from '@augment-vir/common';
import {
    defineShape,
    exactShape,
    intersectShape,
    optionalShape,
    unionShape,
} from 'object-shape-tester';
import {type MotionLocks2d} from './body-state.js';
import {type PhysicsWorld2d} from './physics-world.js';

/**
 * The geometry of one physics shape.
 *
 * @category Main
 */
export enum ShapeType {
    Circle = 'circle',
    /** A rectangle with round ends: every point within `radius` of the line between its centers. */
    Capsule = 'capsule',
    /** A single line between two points, colliding from either side. */
    Segment = 'segment',
    Box = 'box',
    /** The smallest convex polygon that wraps a set of points. */
    Polygon = 'polygon',
    /**
     * A line through a series of points, such as terrain. Shapes collide with it from either side.
     * An open chain's ends act as if the line continued straight past them.
     */
    Chain = 'chain',
}

/**
 * Surface and mass properties of a physics shape.
 *
 * @category Internal
 */
export type PhysicsMaterial = PartialWithUndefined<{
    /**
     * Mass per square unit.
     *
     * @default 1
     */
    density: number;
    /** @default 0.6 */
    friction: number;
    /**
     * Bounciness, from 0 (no bounce) to 1 (no energy lost).
     *
     * @default 0
     */
    restitution: number;
    /**
     * Slows shapes rolling against this one, like a ball on grass. Only affects contacts where one
     * shape has a radius: circles, capsules, and rounded boxes and polygons.
     *
     * @default 0
     */
    rollingResistance: number;
    /**
     * Moves shapes touching this one along its surface at this speed in game units per second, like
     * a conveyor belt. Positive speeds carry them around this shape in the opposite direction to a
     * positive rotation.
     *
     * @default 0
     */
    tangentSpeed: number;
    /**
     * Tells surfaces apart in the world's `mixFriction` and `mixRestitution` hooks. A whole number
     * from 0 to 2147483647.
     *
     * @default 0
     */
    userMaterialId: number;
}>;

/**
 * One shape attached to an entity's physics body. Lengths are in game units (see `pixelsPerMeter`).
 *
 * @category Internal
 */
export type PhysicsShapeDefinition = (
    | {
          type: ShapeType.Circle;
          radius: number;
      }
    | {
          type: ShapeType.Capsule;
          center1: Coords;
          center2: Coords;
          radius: number;
      }
    | {
          type: ShapeType.Segment;
          point1: Coords;
          point2: Coords;
      }
    | ({
          type: ShapeType.Box;
          width: number;
          height: number;
      } & PartialWithUndefined<{
          /** Rounds the corners without changing the box's size. At most half the width and height. */
          cornerRadius: number;
      }>)
    | ({
          type: ShapeType.Polygon;
          /** 3 to 8 points that don't all lie on one line. */
          points: ReadonlyArray<Readonly<Coords>>;
      } & PartialWithUndefined<{
          /** Grows the polygon outward by this much on every side, rounding its corners. */
          cornerRadius: number;
      }>)
    | ({
          type: ShapeType.Chain;
          /** At least 2 points, or at least 3 for a loop. */
          points: ReadonlyArray<Readonly<Coords>>;
          /** Box2D chains can't be sensors. */
          isSensor?: undefined;
          /** Box2D chains don't support custom filtering. */
          enableCustomFiltering?: undefined;
          /** Box2D chains don't support pre-solve hooks. */
          enablePreSolve?: undefined;
          /**
           * Chains are already one-way: each segment only collides on its right side, looking from
           * one point to the next.
           */
          oneWayDirection?: undefined;
      } & PartialWithUndefined<{
          /** Connects the last point back to the first. */
          isLoop: boolean;
          /**
           * A material for each segment, in point order, filling in values left out of `material`.
           * Needs one entry per segment: one less than the point count, or the point count for a
           * loop.
           */
          segmentMaterials: ReadonlyArray<Readonly<Omit<PhysicsMaterial, 'density'>>>;
      }>)
) &
    PartialWithUndefined<{
        /** Where the shape's center sits relative to the body's position. */
        offset: Coords;
        material: PhysicsMaterial;
        /**
         * Makes the shape detect overlaps instead of colliding, reporting them to the `sensorStart`
         * and `sensorEnd` entity hooks. It senses the same entity classes it would otherwise touch.
         * Sensors never sense other sensors.
         */
        isSensor: boolean;
        /**
         * Makes the shape collide only with things on the side this points to, relative to the
         * body's rotation. Point it against gravity for a platform that can be jumped up through. A
         * shape that touches it from any other side passes through until they stop touching.
         */
        oneWayDirection: Coords;
        /** Asks the world's `customFilter` hook whether this shape may touch each shape it meets. */
        enableCustomFiltering: boolean;
        /** Runs the world's `preSolve` hook for this shape's contacts. */
        enablePreSolve: boolean;
        /**
         * Overrides the collision filter between shapes with the same non-zero group: positive
         * groups always collide and negative groups never do, such as the parts of one ragdoll.
         */
        collisionGroup: number;
    }>;

/**
 * A shape that {@link PhysicsWorld2d.castShape} can sweep through the world.
 *
 * @category Internal
 */
export type CastShapeDefinition = Extract<
    PhysicsShapeDefinition,
    {
        type: CastShapeType;
    }
>;

/**
 * The shape types that casts support.
 *
 * @category Internal
 */
export type CastShapeType =
    | ShapeType.Circle
    | ShapeType.Capsule
    | ShapeType.Segment
    | ShapeType.Box
    | ShapeType.Polygon;

/**
 * The physics body of an entity class.
 *
 * @category Internal
 */
export type EntityPhysicsDefinition = BaseEntityPhysicsDefinition<PhysicsShapeDefinition> &
    PartialWithUndefined<{
        /** Stops the body from moving along the locked axes or from turning. */
        motionLocks: Partial<MotionLocks2d>;
    }>;

const surfaceMaterialShapeInit = {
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
};

const shapeSettingsShapeInit = {
    offset: optionalShape(
        {
            x: 0,
            y: 0,
        },
        {
            alsoUndefined: true,
        },
    ),
    material: optionalShape(
        {
            density: optionalShape(0, {
                alsoUndefined: true,
            }),
            ...surfaceMaterialShapeInit,
        },
        {
            alsoUndefined: true,
        },
    ),
    collisionGroup: optionalShape(0, {
        alsoUndefined: true,
    }),
};

const sensorShapeSettingsShape = defineShape({
    ...shapeSettingsShapeInit,
    isSensor: optionalShape(false, {
        alsoUndefined: true,
    }),
    oneWayDirection: optionalShape(
        {
            x: 0,
            y: 0,
        },
        {
            alsoUndefined: true,
        },
    ),
    enableCustomFiltering: optionalShape(false, {
        alsoUndefined: true,
    }),
    enablePreSolve: optionalShape(false, {
        alsoUndefined: true,
    }),
});

/**
 * Shape definition for {@link PhysicsShapeDefinition}.
 *
 * @category Internal
 */
export const physicsShapeDefinitionShape = unionShape(
    intersectShape(
        defineShape({
            type: exactShape(ShapeType.Circle),
            radius: 0,
        }),
        sensorShapeSettingsShape,
    ),
    intersectShape(
        defineShape({
            type: exactShape(ShapeType.Capsule),
            center1: {
                x: 0,
                y: 0,
            },
            center2: {
                x: 0,
                y: 0,
            },
            radius: 0,
        }),
        sensorShapeSettingsShape,
    ),
    intersectShape(
        defineShape({
            type: exactShape(ShapeType.Segment),
            point1: {
                x: 0,
                y: 0,
            },
            point2: {
                x: 0,
                y: 0,
            },
        }),
        sensorShapeSettingsShape,
    ),
    intersectShape(
        defineShape({
            type: exactShape(ShapeType.Box),
            width: 0,
            height: 0,
        }),
        sensorShapeSettingsShape,
        defineShape({
            cornerRadius: optionalShape(0, {
                alsoUndefined: true,
            }),
        }),
    ),
    intersectShape(
        defineShape({
            type: exactShape(ShapeType.Polygon),
            points: [
                {
                    x: 0,
                    y: 0,
                },
            ],
        }),
        sensorShapeSettingsShape,
        defineShape({
            cornerRadius: optionalShape(0, {
                alsoUndefined: true,
            }),
        }),
    ),
    intersectShape(
        defineShape({
            type: exactShape(ShapeType.Chain),
            points: [
                {
                    x: 0,
                    y: 0,
                },
            ],
        }),
        defineShape({
            ...shapeSettingsShapeInit,
            isLoop: optionalShape(false, {
                alsoUndefined: true,
            }),
            segmentMaterials: optionalShape([surfaceMaterialShapeInit], {
                alsoUndefined: true,
            }),
        }),
    ),
);
