// cspell:word ragdoll
import {type BaseEntityPhysicsDefinition} from '@antha/entity-core';
import {type Coords3d, type PartialWithUndefined} from '@augment-vir/common';
import {
    defineShape,
    exactShape,
    intersectShape,
    optionalShape,
    tupleShape,
    unionShape,
} from 'object-shape-tester';
import {type MotionLocks3d, type Quaternion} from './body-state.js';
import {type PhysicsWorld3d} from './physics-world.js';
import {coordsShapeInit, physicsMaterialShapeInit, surfaceMaterialShapeInit} from './shape-init.js';

/**
 * The geometry of one physics shape.
 *
 * @category Main
 */
export enum ShapeType {
    Sphere = 'sphere',
    Box = 'box',
    /** A cylinder with rounded ends, standing along the shape's y axis. */
    Capsule = 'capsule',
    /** The smallest convex shape that wraps a set of points. */
    Hull = 'hull',
    /** Any triangle surface. Only allowed on static bodies. */
    Mesh = 'mesh',
    /** A grid of heights, such as terrain. Only allowed on static bodies. */
    HeightField = 'height-field',
    /**
     * Many shapes that Box3D handles as one, which is faster for large static scenery. Only allowed
     * on static bodies.
     */
    Compound = 'compound',
}

/**
 * Surface and mass properties of a physics shape.
 *
 * @category Internal
 */
export type PhysicsMaterial = PartialWithUndefined<{
    /**
     * Kilograms per cubic meter.
     *
     * @default 1000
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
     * How much the shape resists rolling, usually from 0 to 1. Only spheres and capsules roll.
     *
     * @default 0
     */
    rollingResistance: number;
    /**
     * Moves things along the shape's surface like a conveyor belt, in meters per second relative to
     * the shape's rotation. Only the part along the touching surface applies.
     */
    tangentVelocity: Coords3d;
    /**
     * Tells surfaces apart in the world's `mixFriction` and `mixRestitution` hooks. A whole number
     * from 0 to 16777216.
     *
     * @default 0
     */
    userMaterialId: number;
}>;

/**
 * The part of {@link PhysicsMaterial} that can differ across one shape's surface.
 *
 * @category Internal
 */
export type SurfaceMaterial = Omit<PhysicsMaterial, 'density'>;

/**
 * The rotation setting that every non-round shape has.
 *
 * @category Internal
 */
export type RotatedShapeSettings = PartialWithUndefined<{
    /** Turns the shape around its `offset`, relative to the body's rotation. */
    rotation: Quaternion;
}>;

/**
 * The settings only sphere shapes have.
 *
 * @category Internal
 */
export type SphereGeometry = {
    type: ShapeType.Sphere;
    radius: number;
};

/**
 * The settings only box shapes have.
 *
 * @category Internal
 */
export type BoxGeometry = {
    type: ShapeType.Box;
    width: number;
    height: number;
    depth: number;
} & RotatedShapeSettings;

/**
 * The settings only capsule shapes have.
 *
 * @category Internal
 */
export type CapsuleGeometry = {
    type: ShapeType.Capsule;
    radius: number;
    /** End to end, including both rounded ends. Must be at least `radius * 2`. */
    height: number;
} & RotatedShapeSettings;

/**
 * The settings only convex hull shapes have.
 *
 * @category Internal
 */
export type HullGeometry = {
    type: ShapeType.Hull;
    /** At least 4 points that don't all lie on one plane. */
    points: ReadonlyArray<Readonly<Coords3d>>;
} & RotatedShapeSettings;

/**
 * The settings only triangle mesh shapes have.
 *
 * @category Internal
 */
export type MeshGeometry = {
    type: ShapeType.Mesh;
    vertices: ReadonlyArray<Readonly<Coords3d>>;
    /** Each triangle is three indexes into `vertices`. */
    triangles: ReadonlyArray<
        Readonly<
            [
                number,
                number,
                number,
            ]
        >
    >;
} & PartialWithUndefined<{
    /**
     * A material for each triangle, in triangle order. Values left out fall back to `material`. At
     * most 256 different materials, or 4 in a compound.
     */
    triangleMaterials: ReadonlyArray<Readonly<SurfaceMaterial>>;
    /** Merges vertices that are closer together than this, in meters. */
    weldTolerance: number;
    /** Builds the mesh faster, which suits grid-like meshes but can make collisions slower. */
    useMedianSplit: boolean;
}> &
    RotatedShapeSettings;

/**
 * One shape inside a {@link ShapeType.Compound} shape.
 *
 * @category Internal
 */
export type CompoundChildDefinition = (
    | SphereGeometry
    | BoxGeometry
    | CapsuleGeometry
    | HullGeometry
    | MeshGeometry
) &
    PartialWithUndefined<{
        /** Where the child's center sits relative to the body's position. */
        offset: Coords3d;
        /** Values left out fall back to the compound's `material`. */
        material: SurfaceMaterial;
    }>;

/**
 * One shape attached to an entity's physics body. Lengths are in meters.
 *
 * @category Internal
 */
export type PhysicsShapeDefinition = (
    | SphereGeometry
    | BoxGeometry
    | CapsuleGeometry
    | HullGeometry
    | (MeshGeometry & {
          /**
           * Box3D only checks the first of the triangles a body touches when deciding whether a
           * one-way contact counts, so these can't be one-way.
           */
          oneWayDirection?: undefined;
      })
    | ({
          type: ShapeType.HeightField;
          /**
           * Rows along z, each with one height per column along x. Every row must be the same
           * length, and there must be at least 2 rows and 2 columns. The point at
           * `heights[row][column]` sits at `(column * scale.x, height * scale.y, row * scale.z)`
           * relative to the body's position.
           */
          heights: ReadonlyArray<ReadonlyArray<number>>;
          /** Every component must be positive. */
          scale: Readonly<Coords3d>;
          /** Height fields can't be offset. Move their body instead. */
          offset?: undefined;
          /**
           * Box3D only checks the first of the triangles a body touches when deciding whether a
           * one-way contact counts, so these can't be one-way.
           */
          oneWayDirection?: undefined;
      } & PartialWithUndefined<{
          /**
           * A material for each grid cell, as rows along z of one per column along x, so one less
           * row and column than `heights`. Values left out fall back to `material`. At most 255
           * different materials.
           */
          cellMaterials: ReadonlyArray<ReadonlyArray<Readonly<SurfaceMaterial>>>;
          /** Grid cells with no surface, which things fall through. */
          holes: ReadonlyArray<
              Readonly<{
                  row: number;
                  column: number;
              }>
          >;
          /**
           * Box3D stores heights compressed within this range and clamps heights outside it. Give
           * height fields that sit next to each other the same range so their edges line up
           * exactly.
           *
           * @default the lowest and highest of `heights`
           */
          heightRange: Readonly<{
              minimum: number;
              maximum: number;
          }>;
          /** Turns the height field's surface upside down, so it collides from below. */
          isUpsideDown: boolean;
      }>)
    | {
          type: ShapeType.Compound;
          /** At least 1 child. */
          children: ReadonlyArray<Readonly<CompoundChildDefinition>>;
          /** Compounds can't be offset. Offset their children instead. */
          offset?: undefined;
          /** Box3D compounds can't be sensors. */
          isSensor?: undefined;
          /** Compounds can't be one-way. */
          oneWayDirection?: undefined;
      }
) &
    PartialWithUndefined<{
        /** Where the shape's center sits relative to the body's position. */
        offset: Coords3d;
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
        oneWayDirection: Coords3d;
        /** Asks the world's `customFilter` hook whether this shape may touch each shape it meets. */
        enableCustomFiltering: boolean;
        /** Runs the world's `preSolve` hook for this shape's contacts. */
        enablePreSolve: boolean;
        /**
         * Overrides the collision filter between shapes with the same non-zero group: positive
         * groups always collide and negative groups never do, such as the parts of one ragdoll.
         */
        collisionGroup: number;
        /**
         * Scales the push {@link PhysicsWorld3d.explode} gives this shape. 0 ignores explosions.
         *
         * @default 1
         */
        explosionScale: number;
    }>;

/**
 * A shape that {@link PhysicsWorld3d.castShape} can sweep through the world.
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
export type CastShapeType = ShapeType.Sphere | ShapeType.Box | ShapeType.Capsule | ShapeType.Hull;

/**
 * The shape types a compound child can have.
 *
 * @category Internal
 */
export type CompoundChildType = CompoundChildDefinition['type'];

/**
 * The physics body of an entity class.
 *
 * @category Internal
 */
export type EntityPhysicsDefinition = BaseEntityPhysicsDefinition<PhysicsShapeDefinition> &
    PartialWithUndefined<{
        /** Stops the body from moving along or turning around the locked world axes. */
        motionLocks: Partial<MotionLocks3d>;
    }>;

const offsetShapeInit = {
    offset: optionalShape(coordsShapeInit, {
        alsoUndefined: true,
    }),
};

const rotationShapeInit = {
    rotation: optionalShape(
        {
            x: 0,
            y: 0,
            z: 0,
            w: 1,
        },
        {
            alsoUndefined: true,
        },
    ),
};

const sphereGeometryShape = defineShape({
    type: exactShape(ShapeType.Sphere),
    radius: 0,
});

const boxGeometryShape = defineShape({
    type: exactShape(ShapeType.Box),
    width: 0,
    height: 0,
    depth: 0,
    ...rotationShapeInit,
});

const capsuleGeometryShape = defineShape({
    type: exactShape(ShapeType.Capsule),
    radius: 0,
    height: 0,
    ...rotationShapeInit,
});

const hullGeometryShape = defineShape({
    type: exactShape(ShapeType.Hull),
    points: [
        coordsShapeInit,
    ],
    ...rotationShapeInit,
});

const meshGeometryShape = defineShape({
    type: exactShape(ShapeType.Mesh),
    vertices: [
        coordsShapeInit,
    ],
    triangles: [
        tupleShape(0, 0, 0),
    ],
    triangleMaterials: optionalShape(
        [
            surfaceMaterialShapeInit,
        ],
        {
            alsoUndefined: true,
        },
    ),
    weldTolerance: optionalShape(0, {
        alsoUndefined: true,
    }),
    useMedianSplit: optionalShape(false, {
        alsoUndefined: true,
    }),
    ...rotationShapeInit,
});

const shapeSettingsShapeInit = {
    material: optionalShape(physicsMaterialShapeInit, {
        alsoUndefined: true,
    }),
    collisionGroup: optionalShape(0, {
        alsoUndefined: true,
    }),
    explosionScale: optionalShape(0, {
        alsoUndefined: true,
    }),
    enableCustomFiltering: optionalShape(false, {
        alsoUndefined: true,
    }),
    enablePreSolve: optionalShape(false, {
        alsoUndefined: true,
    }),
};

const sensorShapeSettingsShape = defineShape({
    ...shapeSettingsShapeInit,
    ...offsetShapeInit,
    isSensor: optionalShape(false, {
        alsoUndefined: true,
    }),
});

const oneWayShapeSettingsShape = defineShape({
    oneWayDirection: optionalShape(coordsShapeInit, {
        alsoUndefined: true,
    }),
});

const compoundChildSettingsShape = defineShape({
    ...offsetShapeInit,
    material: optionalShape(surfaceMaterialShapeInit, {
        alsoUndefined: true,
    }),
});

/**
 * Shape definition for {@link PhysicsShapeDefinition}.
 *
 * @category Internal
 */
export const physicsShapeDefinitionShape = unionShape(
    intersectShape(sphereGeometryShape, sensorShapeSettingsShape, oneWayShapeSettingsShape),
    intersectShape(boxGeometryShape, sensorShapeSettingsShape, oneWayShapeSettingsShape),
    intersectShape(capsuleGeometryShape, sensorShapeSettingsShape, oneWayShapeSettingsShape),
    intersectShape(hullGeometryShape, sensorShapeSettingsShape, oneWayShapeSettingsShape),
    intersectShape(meshGeometryShape, sensorShapeSettingsShape),
    intersectShape(
        defineShape({
            type: exactShape(ShapeType.HeightField),
            heights: [
                [
                    0,
                ],
            ],
            scale: coordsShapeInit,
            cellMaterials: optionalShape(
                [
                    [
                        surfaceMaterialShapeInit,
                    ],
                ],
                {
                    alsoUndefined: true,
                },
            ),
            holes: optionalShape(
                [
                    {
                        row: 0,
                        column: 0,
                    },
                ],
                {
                    alsoUndefined: true,
                },
            ),
            heightRange: optionalShape(
                {
                    minimum: 0,
                    maximum: 0,
                },
                {
                    alsoUndefined: true,
                },
            ),
            isUpsideDown: optionalShape(false, {
                alsoUndefined: true,
            }),
            isSensor: optionalShape(false, {
                alsoUndefined: true,
            }),
        }),
        defineShape(shapeSettingsShapeInit),
    ),
    intersectShape(
        defineShape({
            type: exactShape(ShapeType.Compound),
            children: [
                unionShape(
                    intersectShape(sphereGeometryShape, compoundChildSettingsShape),
                    intersectShape(boxGeometryShape, compoundChildSettingsShape),
                    intersectShape(capsuleGeometryShape, compoundChildSettingsShape),
                    intersectShape(hullGeometryShape, compoundChildSettingsShape),
                    intersectShape(meshGeometryShape, compoundChildSettingsShape),
                ),
            ],
        }),
        defineShape(shapeSettingsShapeInit),
    ),
);
