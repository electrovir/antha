import {readWasmFloat32s, readWasmInt32s} from '@antha/entity-core';
import {assertWrap} from '@augment-vir/assert';
import {
    type Coords3d,
    createArray,
    getObjectTypedEntries,
    type PartialWithUndefined,
} from '@augment-vir/common';
import {readMassData} from './body-bindings.js';
import {bodyStateShape, type Box3dId, type Transform3d} from './body-state.js';
import {
    box3dModule,
    flattenBounds,
    flattenCoords3d,
    readBounds,
    readCoords3d,
    writeInput,
} from './box3d-bindings.js';
import {type Bounds3d} from './box3d-module.js';
import {type MainModule as Box3dModule} from './box3d/box3d.mjs';
import {readFoundIds} from './dynamic-tree-bindings.js';
import {DynamicTree3d} from './dynamic-tree.js';
import {type CastHit3d} from './physics-world.js';
import {createShape, placePoint, readCastShapeProxy} from './shape-creators.js';
import {
    type CastShapeDefinition,
    type PhysicsShapeDefinition,
    ShapeType,
} from './shape-definitions.js';
import {
    assertPositive,
    assertPositiveWholeNumbers,
    assertValidShape,
    assertWholeNumberInRange,
    maxHullVertexCount,
} from './shape-validation.js';

/**
 * Where a ray or shape cast from {@link PhysicsGeometry3d} hit a shape.
 *
 * @category Internal
 */
export type GeometryHit3d = Omit<CastHit3d, 'entityId'> & {
    /** Which triangle of a mesh or height field was hit, including a mesh inside a compound. */
    triangleIndex: number;
    /** Which child of a compound was hit. */
    childIndex: number;
};

/**
 * A shape's motion from `start` to `end` for {@link PhysicsGeometry3d.computeTimeOfImpact}.
 *
 * @category Internal
 */
export type Sweep3d = {
    start: Transform3d;
    end: Transform3d;
} & PartialWithUndefined<{
    /**
     * The point the shape turns around, usually its center of mass, relative to the shape before
     * its rotation.
     *
     * @default {x: 0, y: 0, z: 0}
     */
    localCenter: Coords3d;
}>;

/**
 * How {@link PhysicsGeometry3d.computeTimeOfImpact} ended.
 *
 * @category Main
 */
export enum TimeOfImpactState3d {
    Unknown = 'unknown',
    /** Box3D gave up before finding an answer. */
    Failed = 'failed',
    /** The shapes already overlap at the start. */
    Overlapped = 'overlapped',
    Hit = 'hit',
    /** The shapes never touch. */
    Separated = 'separated',
}

/** In the order of Box3D's `b3TOIState`. */
const timeOfImpactStates = [
    TimeOfImpactState3d.Unknown,
    TimeOfImpactState3d.Failed,
    TimeOfImpactState3d.Overlapped,
    TimeOfImpactState3d.Hit,
    TimeOfImpactState3d.Separated,
];

/**
 * A contact between two shapes from {@link PhysicsGeometry3d.collide}.
 *
 * @category Internal
 */
export type Manifold3d = {
    /** Points from shape A toward shape B. */
    normal: Coords3d;
    /** Empty when the shapes aren't touching. */
    points: {
        /** In world space. */
        point: Coords3d;
        /** Negative when the shapes overlap. */
        separation: number;
        /** Stays the same for the same feature pair as the shapes move. */
        id: number;
    }[];
};

/**
 * A triangle of a mesh or height field from {@link PhysicsGeometry3d.queryTriangles}.
 *
 * @category Internal
 */
export type GeometryTriangle3d = {
    triangleIndex: number;
    /** In world space. */
    corners: [
        Coords3d,
        Coords3d,
        Coords3d,
    ];
};

const identityTransform: Transform3d = {
    position: {
        x: 0,
        y: 0,
        z: 0,
    },
    rotation: bodyStateShape.default.rotation,
};

/** The body ids that the shape creators in `bindings.c` read as geometry slots instead of bodies. */
const geometrySlotIds: ReadonlyArray<Readonly<Box3dId>> = [
    {
        index: -1,
        tag: 0,
    },
    {
        index: -2,
        tag: 0,
    },
];

/** Reads a transform as `loadInputTransform` in `bindings.c` does. */
function flattenTransform(transform: Readonly<Transform3d> | undefined) {
    const {position, rotation} = transform ?? identityTransform;
    return [
        ...flattenCoords3d(position),
        rotation.x,
        rotation.y,
        rotation.z,
        rotation.w,
    ];
}

/**
 * A cast shape's points in world space.
 *
 * @throws Error if the shape has too many points for Box3D.
 */
function placeCastShape(
    shape: Readonly<CastShapeDefinition>,
    transform: Readonly<Transform3d> | undefined,
) {
    const {points, radius} = readCastShapeProxy(shape);
    const {position, rotation} = transform ?? identityTransform;
    return {
        floats: points.flatMap((point) => {
            return flattenCoords3d(
                placePoint(
                    {
                        offset: position,
                        rotation,
                    },
                    placePoint(shape, point),
                ),
            );
        }),
        pointCount: points.length,
        radius,
    };
}

/** Reads a sweep as `loadSweep` in `bindings.c` does. */
function flattenSweep({start, end, localCenter}: Readonly<Sweep3d>) {
    const center = localCenter ?? identityTransform.position;
    return [
        ...flattenCoords3d(center),
        ...[
            start,
            end,
        ].flatMap((transform) => {
            return flattenCoords3d(
                placePoint(
                    {
                        offset: transform.position,
                        rotation: transform.rotation,
                    },
                    center,
                ),
            );
        }),
        ...[
            start,
            end,
        ].flatMap(({rotation}) => {
            return [
                rotation.x,
                rotation.y,
                rotation.z,
                rotation.w,
            ];
        }),
    ];
}

/** Reads `writeCastOutput` from `bindings.c`. */
function readGeometryHit(box3d: Box3dModule, pointer: number): GeometryHit3d | undefined {
    const [isHit] = readWasmFloat32s(box3d, pointer, 1);
    if (!isHit) {
        return undefined;
    }
    const [
        fraction,
        triangleIndex,
        childIndex,
    ] = readWasmFloat32s(box3d, pointer + 7 * Float32Array.BYTES_PER_ELEMENT, 3);
    return {
        point: readCoords3d(box3d, pointer + Float32Array.BYTES_PER_ELEMENT),
        normal: readCoords3d(box3d, pointer + 4 * Float32Array.BYTES_PER_ELEMENT),
        fraction,
        triangleIndex,
        childIndex,
    };
}

/** Reads `writeManifold` from `bindings.c`. */
function readManifold(box3d: Box3dModule, pointer: number): Manifold3d {
    const [pointCount] = readWasmFloat32s(box3d, pointer, 1);
    return {
        normal: readCoords3d(box3d, pointer + Float32Array.BYTES_PER_ELEMENT),
        points: createArray(pointCount, (index) => {
            const pointPointer = pointer + (4 + 5 * index) * Float32Array.BYTES_PER_ELEMENT;
            const [separation] = readWasmFloat32s(
                box3d,
                pointPointer + 3 * Float32Array.BYTES_PER_ELEMENT,
                1,
            );
            const [id] = readWasmInt32s(
                box3d,
                pointPointer + 4 * Float32Array.BYTES_PER_ELEMENT,
                1,
            );
            return {
                point: readCoords3d(box3d, pointPointer),
                separation,
                id,
            };
        }),
    };
}

function readPoints({
    box3d,
    pointer,
    count,
}: Readonly<{
    box3d: Box3dModule;
    pointer: number;
    count: number;
}>) {
    return createArray(count, (index) => {
        return readCoords3d(box3d, pointer + 3 * index * Float32Array.BYTES_PER_ELEMENT);
    });
}

/** Reads `writeHullPoints` from `bindings.c`. */
function readHullPoints(box3d: Box3dModule, pointer: number) {
    const [count] = readWasmFloat32s(box3d, pointer, 1);
    return readPoints({
        box3d,
        pointer: pointer + Float32Array.BYTES_PER_ELEMENT,
        count,
    });
}

/** Reads `writeMeshData` from `bindings.c`. */
function readMesh(
    box3d: Box3dModule,
    pointer: number,
): Extract<PhysicsShapeDefinition, {type: ShapeType.Mesh}> {
    const [
        vertexCount,
        triangleCount,
    ] = readWasmFloat32s(box3d, pointer, 2);
    const indexes = readWasmFloat32s(
        box3d,
        pointer + (2 + 3 * vertexCount) * Float32Array.BYTES_PER_ELEMENT,
        3 * triangleCount,
    );
    return {
        type: ShapeType.Mesh,
        vertices: readPoints({
            box3d,
            pointer: pointer + 2 * Float32Array.BYTES_PER_ELEMENT,
            count: vertexCount,
        }),
        triangles: createArray(triangleCount, (index) => {
            return assertWrap.isLengthExactly(indexes.slice(3 * index, 3 * index + 3), 3);
        }),
    };
}

/** Reads `writeHeightFieldData` from `bindings.c`. */
function readHeightField(
    box3d: Box3dModule,
    pointer: number,
    scale: Readonly<Coords3d>,
): Extract<PhysicsShapeDefinition, {type: ShapeType.HeightField}> {
    const [
        rowCount,
        columnCount,
        minimum,
        maximum,
    ] = readWasmFloat32s(box3d, pointer, 4);
    const heights = readWasmFloat32s(
        box3d,
        pointer + 4 * Float32Array.BYTES_PER_ELEMENT,
        rowCount * columnCount,
    );
    const cellColumnCount = columnCount - 1;
    const isHole = readWasmFloat32s(
        box3d,
        pointer + (4 + heights.length) * Float32Array.BYTES_PER_ELEMENT,
        (rowCount - 1) * cellColumnCount,
    );
    const holes = isHole.flatMap((hole, cellIndex) => {
        return hole
            ? [
                  {
                      row: Math.floor(cellIndex / cellColumnCount),
                      column: cellIndex % cellColumnCount,
                  },
              ]
            : [];
    });
    return {
        type: ShapeType.HeightField,
        heights: createArray(rowCount, (row) => {
            return heights.slice(row * columnCount, (row + 1) * columnCount);
        }),
        scale: {
            ...scale,
        },
        heightRange: {
            minimum,
            maximum,
        },
        ...(holes.length
            ? {
                  holes,
              }
            : {}),
    };
}

/**
 * Shape math without a world, like Box3D's collision functions: mass, bounds, overlaps, casts,
 * distances, time of impact, and contacts between single shapes, plus the shape builders from
 * Box3D's samples. Every transform defaults to the origin with no rotation. Shapes keep their
 * `offset` and `rotation`, relative to their transform.
 *
 * @category Main
 */
export class PhysicsGeometry3d {
    /** Loads Box3D, shared with every world. */
    public static async create() {
        return new PhysicsGeometry3d(await box3dModule);
    }

    protected readonly box3d: Box3dModule;

    /** Use {@link PhysicsGeometry3d.create} instead, which loads Box3D first. */
    protected constructor(box3d: Box3dModule) {
        this.box3d = box3d;
    }

    /**
     * Loads shapes where the geometry bindings read them, which uses the input buffer, so call it
     * before writing any other input.
     *
     * @throws Error if a shape is invalid.
     */
    protected loadShapes(shapes: ReadonlyArray<Readonly<PhysicsShapeDefinition>>) {
        shapes.forEach((shape, slotIndex) => {
            assertValidShape(shape);
            createShape({
                box3d: this.box3d,
                bodyId: assertWrap.isDefined(geometrySlotIds[slotIndex]),
                shape,
                materialOverride: {},
            });
        });
    }

    /** The mass that the shape's `material.density` gives it, with its center in the shape's frame. */
    public computeMass(shape: Readonly<CastShapeDefinition>) {
        this.loadShapes([shape]);
        return readMassData(
            this.box3d,
            this.box3d._computeGeometryMass(shape.material?.density ?? 1),
        );
    }

    /** The smallest box around the shape. */
    public computeBounds({
        shape,
        transform,
    }: Readonly<{
        shape: Readonly<PhysicsShapeDefinition>;
        transform?: Readonly<Transform3d> | undefined;
    }>) {
        this.loadShapes([shape]);
        writeInput(this.box3d, {
            floats: flattenTransform(transform),
        });
        return readBounds(this.box3d, this.box3d._computeGeometryBounds());
    }

    /** Whether `shapeB` overlaps `shapeA`. */
    public overlap({
        shapeA,
        transformA,
        shapeB,
        transformB,
    }: Readonly<
        {
            shapeA: Readonly<PhysicsShapeDefinition>;
            shapeB: Readonly<CastShapeDefinition>;
        } & PartialWithUndefined<{
            transformA: Readonly<Transform3d>;
            transformB: Readonly<Transform3d>;
        }>
    >) {
        this.loadShapes([shapeA]);
        const placed = placeCastShape(shapeB, transformB);
        writeInput(this.box3d, {
            floats: [
                ...flattenTransform(transformA),
                ...placed.floats,
            ],
        });
        return !!this.box3d._overlapGeometry(placed.pointCount, placed.radius);
    }

    /** Where a ray from `origin` along `translation` first hits the shape. */
    public castRay({
        shape,
        transform,
        origin,
        translation,
        maxFraction,
        isHollow,
    }: Readonly<
        {
            shape: Readonly<PhysicsShapeDefinition>;
            origin: Readonly<Coords3d>;
            translation: Readonly<Coords3d>;
        } & PartialWithUndefined<{
            transform: Readonly<Transform3d>;
            /**
             * How much of `translation` to check.
             *
             * @default 1
             */
            maxFraction: number;
            /**
             * Treats a sphere as a shell, so a ray starting inside it hits it on the way out. Other
             * shapes ignore this.
             */
            isHollow: boolean;
        }>
    >) {
        this.loadShapes([shape]);
        writeInput(this.box3d, {
            floats: [
                ...flattenTransform(transform),
                ...flattenCoords3d(origin),
                ...flattenCoords3d(translation),
                maxFraction ?? 1,
            ],
        });
        return readGeometryHit(this.box3d, this.box3d._castGeometryRay(Number(!!isHollow)));
    }

    /**
     * Where `shapeB` first hits `shapeA` while sweeping along `translation` without turning. A zero
     * fraction means they already touch.
     */
    public castShape({
        shapeA,
        transformA,
        shapeB,
        transformB,
        translation,
        maxFraction,
        canEncroach,
    }: Readonly<
        {
            shapeA: Readonly<PhysicsShapeDefinition>;
            shapeB: Readonly<CastShapeDefinition>;
            translation: Readonly<Coords3d>;
        } & PartialWithUndefined<{
            transformA: Readonly<Transform3d>;
            transformB: Readonly<Transform3d>;
            /** @default 1 */
            maxFraction: number;
            /**
             * When `shapeB` starts overlapping `shapeA` by less than its radius, lets it keep
             * moving until its core gets a little closer instead of hitting at fraction 0. Box3D's
             * character mover uses this so rounded shapes can slide along the ground.
             */
            canEncroach: boolean;
        }>
    >) {
        this.loadShapes([shapeA]);
        const placed = placeCastShape(shapeB, transformB);
        writeInput(this.box3d, {
            floats: [
                ...flattenTransform(transformA),
                ...flattenCoords3d(translation),
                maxFraction ?? 1,
                ...placed.floats,
            ],
        });
        return readGeometryHit(
            this.box3d,
            this.box3d._castGeometryShape(placed.pointCount, placed.radius, Number(!!canEncroach)),
        );
    }

    /** The closest points between two shapes, in world space. 0 distance when they overlap. */
    public computeDistance({
        shapeA,
        transformA,
        shapeB,
        transformB,
        ignoreRadii,
    }: Readonly<
        {
            shapeA: Readonly<CastShapeDefinition>;
            shapeB: Readonly<CastShapeDefinition>;
        } & PartialWithUndefined<{
            transformA: Readonly<Transform3d>;
            transformB: Readonly<Transform3d>;
            /** Measures between the shapes' cores, as if spheres were points and capsules lines. */
            ignoreRadii: boolean;
        }>
    >) {
        this.loadShapes([
            shapeA,
            shapeB,
        ]);
        writeInput(this.box3d, {
            floats: [
                ...flattenTransform(transformA),
                ...flattenTransform(transformB),
            ],
        });
        const pointer = this.box3d._computeGeometryDistance(Number(!ignoreRadii));
        const [
            distance,
            iterations,
        ] = readWasmFloat32s(this.box3d, pointer + 9 * Float32Array.BYTES_PER_ELEMENT, 2);
        return {
            pointA: readCoords3d(this.box3d, pointer),
            pointB: readCoords3d(this.box3d, pointer + 3 * Float32Array.BYTES_PER_ELEMENT),
            /** Points from shape A toward shape B. Meaningless when `distance` is 0. */
            normal: readCoords3d(this.box3d, pointer + 6 * Float32Array.BYTES_PER_ELEMENT),
            distance,
            /** How many steps Box3D's GJK distance algorithm took. */
            iterations,
        };
    }

    /**
     * When two moving and turning shapes first touch, as a fraction of their sweeps. This is how
     * Box3D keeps fast bodies from tunneling.
     */
    public computeTimeOfImpact({
        shapeA,
        sweepA,
        shapeB,
        sweepB,
        maxFraction,
    }: Readonly<
        {
            shapeA: Readonly<CastShapeDefinition>;
            sweepA: Readonly<Sweep3d>;
            shapeB: Readonly<CastShapeDefinition>;
            sweepB: Readonly<Sweep3d>;
        } & PartialWithUndefined<{
            /** @default 1 */
            maxFraction: number;
        }>
    >) {
        this.loadShapes([
            shapeA,
            shapeB,
        ]);
        writeInput(this.box3d, {
            floats: [
                ...flattenSweep(sweepA),
                ...flattenSweep(sweepB),
                maxFraction ?? 1,
            ],
        });
        const pointer = this.box3d._computeTimeOfImpact();
        const [state] = readWasmFloat32s(this.box3d, pointer, 1);
        const [
            fraction,
            distance,
        ] = readWasmFloat32s(this.box3d, pointer + 7 * Float32Array.BYTES_PER_ELEMENT, 2);
        return {
            state: assertWrap.isDefined(timeOfImpactStates[state]),
            /**
             * Where the shapes touch, in world space, when `state` is
             * {@link TimeOfImpactState3d.Hit}.
             */
            point: readCoords3d(this.box3d, pointer + Float32Array.BYTES_PER_ELEMENT),
            /** Points from shape A toward shape B, when `state` is {@link TimeOfImpactState3d.Hit}. */
            normal: readCoords3d(this.box3d, pointer + 4 * Float32Array.BYTES_PER_ELEMENT),
            fraction,
            /** Between the shapes' cores at `fraction`, ignoring their radii. */
            distance,
        };
    }

    /**
     * The contact points Box3D's solver would use between two shapes, including speculative ones
     * where the shapes are close but not yet touching.
     */
    public collide({
        shapeA,
        transformA,
        shapeB,
        transformB,
    }: Readonly<
        {
            shapeA: Readonly<CastShapeDefinition>;
            shapeB: Readonly<CastShapeDefinition>;
        } & PartialWithUndefined<{
            transformA: Readonly<Transform3d>;
            transformB: Readonly<Transform3d>;
        }>
    >) {
        this.loadShapes([
            shapeA,
            shapeB,
        ]);
        writeInput(this.box3d, {
            floats: [
                ...flattenTransform(transformA),
                ...flattenTransform(transformB),
            ],
        });
        return readManifold(this.box3d, this.box3d._collideGeometry());
    }

    /**
     * Same as {@link PhysicsGeometry3d.collide} but against one triangle in world space, as shape B.
     * Only shapes in front of the triangle touch it, on the side `(b - a) × (c - a)` points to.
     */
    public collideTriangle({
        shape,
        transform,
        triangle,
    }: Readonly<{
        shape: Readonly<CastShapeDefinition>;
        transform?: Readonly<Transform3d> | undefined;
        triangle: Readonly<
            [
                Readonly<Coords3d>,
                Readonly<Coords3d>,
                Readonly<Coords3d>,
            ]
        >;
    }>) {
        this.loadShapes([shape]);
        writeInput(this.box3d, {
            floats: [
                ...flattenTransform(transform),
                ...triangle.flatMap(flattenCoords3d),
            ],
        });
        return readManifold(this.box3d, this.box3d._collideGeometryTriangle());
    }

    /**
     * The corners of the smallest convex shape around `points`, in Box3D's order. Undefined when
     * there are fewer than 4 points or they all lie on one plane.
     */
    public computeHull({
        points,
        maxVertexCount,
    }: Readonly<{
        points: ReadonlyArray<Readonly<Coords3d>>;
        /**
         * Simplifies the hull to at most this many corners, from 4 to 255.
         *
         * @default 255
         */
        maxVertexCount?: number | undefined;
    }>) {
        writeInput(this.box3d, {
            floats: points.flatMap(flattenCoords3d),
        });
        const hull = readHullPoints(
            this.box3d,
            this.box3d._computeHull(points.length, maxVertexCount ?? maxHullVertexCount),
        );
        return hull.length ? hull : undefined;
    }

    /**
     * A hull shaped like a cylinder standing along y, from `yOffset` to `yOffset + height`.
     *
     * @throws Error if a length isn't positive or `sideCount` isn't from 3 to 32.
     */
    public createCylinderHull({
        height,
        radius,
        sideCount,
        yOffset,
    }: Readonly<{
        height: number;
        radius: number;
        sideCount: number;
        /** @default 0 */
        yOffset?: number | undefined;
    }>): Extract<PhysicsShapeDefinition, {type: ShapeType.Hull}> {
        assertPositive({
            height,
            radius,
        });
        assertWholeNumberInRange({
            name: 'sideCount',
            value: sideCount,
            minimum: 3,
            maximum: 32,
        });
        return {
            type: ShapeType.Hull,
            points: readHullPoints(
                this.box3d,
                this.box3d._createCylinderHull(height, radius, yOffset ?? 0, sideCount),
            ),
        };
    }

    /**
     * A hull shaped like a cone with its top cut off, standing along y from 0 to `height`.
     *
     * @throws Error if a length isn't positive or `sideCount` isn't from 4 to 32.
     */
    public createConeHull({
        height,
        bottomRadius,
        topRadius,
        sideCount,
    }: Readonly<{
        height: number;
        bottomRadius: number;
        topRadius: number;
        sideCount: number;
    }>): Extract<PhysicsShapeDefinition, {type: ShapeType.Hull}> {
        assertPositive({
            height,
            bottomRadius,
            topRadius,
        });
        assertWholeNumberInRange({
            name: 'sideCount',
            value: sideCount,
            minimum: 4,
            maximum: 32,
        });
        return {
            type: ShapeType.Hull,
            points: readHullPoints(
                this.box3d,
                this.box3d._createConeHull(height, bottomRadius, topRadius, sideCount),
            ),
        };
    }

    /**
     * A lumpy hull whose corners lie on a sphere of `radius`.
     *
     * @throws Error if `radius` isn't positive.
     */
    public createRockHull(radius: number): Extract<PhysicsShapeDefinition, {type: ShapeType.Hull}> {
        assertPositive({
            radius,
        });
        return {
            type: ShapeType.Hull,
            points: readHullPoints(this.box3d, this.box3d._createRockHull(radius)),
        };
    }

    /**
     * A flat mesh of square cells facing up, centered on the origin.
     *
     * @throws Error if a count isn't a positive whole number or `cellWidth` isn't positive.
     */
    public createGridMesh({
        xCount,
        zCount,
        cellWidth,
    }: Readonly<{
        /** How many cells along x. */
        xCount: number;
        /** How many cells along z. */
        zCount: number;
        cellWidth: number;
    }>) {
        assertPositive({
            cellWidth,
        });
        assertPositiveWholeNumbers({
            xCount,
            zCount,
        });
        return readMesh(this.box3d, this.box3d._createGridMesh(xCount, zCount, cellWidth));
    }

    /**
     * Same as {@link PhysicsGeometry3d.createGridMesh} but with each vertex at a height of
     * `amplitude` times a sine wave along x times a sine wave along z.
     *
     * @throws Error if a count isn't a positive whole number or `cellWidth` isn't positive.
     */
    public createWaveMesh({
        xCount,
        zCount,
        cellWidth,
        amplitude,
        rowFrequency,
        columnFrequency,
    }: Readonly<{
        xCount: number;
        zCount: number;
        cellWidth: number;
        amplitude: number;
        /** Waves per unit of length along z. */
        rowFrequency: number;
        /** Waves per unit of length along x. */
        columnFrequency: number;
    }>) {
        assertPositive({
            cellWidth,
        });
        assertPositiveWholeNumbers({
            xCount,
            zCount,
        });
        return readMesh(
            this.box3d,
            this.box3d._createWaveMesh(
                xCount,
                zCount,
                cellWidth,
                amplitude,
                rowFrequency,
                columnFrequency,
            ),
        );
    }

    /**
     * A ring-shaped mesh lying in the xy plane, centered on the origin.
     *
     * @throws Error if a resolution is below 3 or a length isn't positive.
     */
    public createTorusMesh({
        radialResolution,
        tubularResolution,
        radius,
        thickness,
    }: Readonly<{
        /** How many vertices go around the tube. */
        radialResolution: number;
        /** How many vertices go around the ring. */
        tubularResolution: number;
        /** From the center to the middle of the tube. */
        radius: number;
        /** The tube's radius. */
        thickness: number;
    }>) {
        assertPositive({
            radius,
            thickness,
        });
        getObjectTypedEntries({
            radialResolution,
            tubularResolution,
        }).forEach(
            ([
                name,
                value,
            ]) => {
                assertWholeNumberInRange({
                    name,
                    value,
                    minimum: 3,
                    maximum: Number.MAX_SAFE_INTEGER,
                });
            },
        );
        return readMesh(
            this.box3d,
            this.box3d._createTorusMesh(radialResolution, tubularResolution, radius, thickness),
        );
    }

    /**
     * A closed box mesh facing outward.
     *
     * @throws Error if a size isn't positive.
     */
    public createBoxMesh(
        params: Readonly<
            Omit<Extract<CastShapeDefinition, {type: ShapeType.Box}>, 'type' | 'rotation'>
        >,
    ) {
        return this.readBoxMesh(params, false);
    }

    /**
     * Same as {@link PhysicsGeometry3d.createBoxMesh} but facing inward, for keeping things inside.
     *
     * @throws Error if a size isn't positive.
     */
    public createHollowBoxMesh(
        params: Readonly<
            Omit<Extract<CastShapeDefinition, {type: ShapeType.Box}>, 'type' | 'rotation'>
        >,
    ) {
        return this.readBoxMesh(params, true);
    }

    /** Shared by the solid and hollow box mesh methods. */
    protected readBoxMesh(
        {
            width,
            height,
            depth,
            offset,
        }: Readonly<Omit<Extract<CastShapeDefinition, {type: ShapeType.Box}>, 'type' | 'rotation'>>,
        isHollow: boolean,
    ) {
        assertPositive({
            width,
            height,
            depth,
        });
        const center = offset ?? identityTransform.position;
        const args = [
            center.x,
            center.y,
            center.z,
            width / 2,
            height / 2,
            depth / 2,
        ] as const;
        return readMesh(
            this.box3d,
            isHollow
                ? this.box3d._createHollowBoxMesh(...args)
                : this.box3d._createBoxMesh(...args),
        );
    }

    /**
     * A closed mesh shaped like a square pyramid with its top cut off, from `offset.y` to `offset.y
     *
     * - Height`.
     *
     * @throws Error if a size isn't positive.
     */
    public createPlatformMesh({
        height,
        topWidth,
        bottomWidth,
        offset,
    }: Readonly<{
        height: number;
        topWidth: number;
        bottomWidth: number;
        /** Where the middle of the bottom sits. */
        offset?: Readonly<Coords3d> | undefined;
    }>) {
        assertPositive({
            height,
            topWidth,
            bottomWidth,
        });
        const center = offset ?? identityTransform.position;
        return readMesh(
            this.box3d,
            this.box3d._createPlatformMesh(
                center.x,
                center.y,
                center.z,
                height,
                topWidth,
                bottomWidth,
            ),
        );
    }

    /**
     * A flat height field at height 0, with a height range from -256 to 256.
     *
     * @throws Error if a count is below 2 or a scale component isn't positive.
     */
    public createGridHeightField(
        params: Readonly<
            {
                rowCount: number;
                columnCount: number;
                scale: Readonly<Coords3d>;
            } & PartialWithUndefined<{
                /** Makes every 16th cell a hole, skipping the first. */
                makeHoles: boolean;
            }>
        >,
    ) {
        return this.readHeightField(params, () => {
            return this.box3d._createGridHeightField(
                params.rowCount,
                params.columnCount,
                params.scale.x,
                params.scale.y,
                params.scale.z,
                Number(!!params.makeHoles),
            );
        });
    }

    /**
     * Same as {@link PhysicsGeometry3d.createGridHeightField} but with each height a sine wave along
     * the rows times a sine wave along the columns.
     *
     * @throws Error if a count is below 2 or a scale component isn't positive.
     */
    public createWaveHeightField(
        params: Readonly<
            {
                rowCount: number;
                columnCount: number;
                scale: Readonly<Coords3d>;
                /** Waves per row, so 0.25 peaks at row 1. */
                rowFrequency: number;
                /** Waves per column. */
                columnFrequency: number;
            } & PartialWithUndefined<{
                makeHoles: boolean;
            }>
        >,
    ) {
        return this.readHeightField(params, () => {
            return this.box3d._createWaveHeightField(
                params.rowCount,
                params.columnCount,
                params.scale.x,
                params.scale.y,
                params.scale.z,
                params.rowFrequency,
                params.columnFrequency,
                Number(!!params.makeHoles),
            );
        });
    }

    /** Validates the counts and scale, then reads the height field that `createHeightField` creates. */
    protected readHeightField(
        {
            rowCount,
            columnCount,
            scale,
        }: Readonly<{
            rowCount: number;
            columnCount: number;
            scale: Readonly<Coords3d>;
        }>,
        createHeightField: () => number,
    ) {
        getObjectTypedEntries({
            rowCount,
            columnCount,
        }).forEach(
            ([
                name,
                value,
            ]) => {
                assertWholeNumberInRange({
                    name,
                    value,
                    minimum: 2,
                    maximum: Number.MAX_SAFE_INTEGER,
                });
            },
        );
        assertPositive({
            'scale.x': scale.x,
            'scale.y': scale.y,
            'scale.z': scale.z,
        });
        return readHeightField(this.box3d, createHeightField(), scale);
    }

    /** The triangles of a mesh or height field whose bounds may overlap `bounds`, in world space. */
    public queryTriangles({
        shape,
        transform,
        bounds,
    }: Readonly<{
        shape: Readonly<
            Extract<
                PhysicsShapeDefinition,
                {
                    type: ShapeType.Mesh | ShapeType.HeightField;
                }
            >
        >;
        transform?: Readonly<Transform3d> | undefined;
        bounds: Readonly<Bounds3d>;
    }>): GeometryTriangle3d[] {
        this.loadShapes([shape]);
        writeInput(this.box3d, {
            floats: [
                ...flattenTransform(transform),
                ...flattenBounds(bounds),
            ],
        });
        const pointer = this.box3d._queryGeometryTriangles();
        const [count] = readWasmFloat32s(this.box3d, pointer, 1);
        return createArray(count, (index) => {
            const trianglePointer = pointer + (1 + 10 * index) * Float32Array.BYTES_PER_ELEMENT;
            const [triangleIndex] = readWasmFloat32s(this.box3d, trianglePointer, 1);
            return {
                triangleIndex,
                corners: assertWrap.isLengthExactly(
                    readPoints({
                        box3d: this.box3d,
                        pointer: trianglePointer + Float32Array.BYTES_PER_ELEMENT,
                        count: 3,
                    }),
                    3,
                ),
            };
        });
    }

    /** The indexes of a compound's children whose bounds overlap `bounds`, in world space. */
    public queryChildren({
        shape,
        transform,
        bounds,
    }: Readonly<{
        shape: Readonly<Extract<PhysicsShapeDefinition, {type: ShapeType.Compound}>>;
        transform?: Readonly<Transform3d> | undefined;
        bounds: Readonly<Bounds3d>;
    }>) {
        this.loadShapes([shape]);
        writeInput(this.box3d, {
            floats: [
                ...flattenTransform(transform),
                ...flattenBounds(bounds),
            ],
        });
        return readFoundIds(this.box3d, this.box3d._queryGeometryChildren());
    }

    /** Creates an empty {@link DynamicTree3d}. */
    public createTree() {
        return new DynamicTree3d(this.box3d, this.box3d._createTree());
    }
}
