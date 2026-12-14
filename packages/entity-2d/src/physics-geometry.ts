import {readWasmFloat32s, readWasmInt32s} from '@antha/entity-core';
import {assertWrap} from '@augment-vir/assert';
import {type Coords, createArray, type PartialWithUndefined} from '@augment-vir/common';
import {makeRotation} from './body-bindings.js';
import {type MassData2d, type Transform2d} from './body-state.js';
import {loadBox2d, readBounds, writePoints} from './box2d-bindings.js';
import {type MainModule as Box2dModule} from './box2d/box2d.mjs';
import {DynamicTree2d} from './dynamic-tree.js';
import {type CastHit2d} from './physics-world.js';
import {readCastShapeProxy} from './shape-creators.js';
import {type CastShapeDefinition, ShapeType} from './shape-definitions.js';
import {collinearPolygonMessage, maxPolygonPointCount} from './shape-validation.js';
import {type PhysicsOptions} from './world-settings.js';

/**
 * Extra shapes that {@link PhysicsGeometry2d} takes, besides every {@link CastShapeDefinition}.
 *
 * @category Main
 */
export enum GeometryShapeType2d {
    /**
     * One segment of a chain, which only collides on its right side looking from `point1` to
     * `point2`. The ghost points are the chain's neighboring points, which smooth collisions at its
     * ends.
     */
    ChainSegment = 'chainSegment',
}

/**
 * A shape that {@link PhysicsGeometry2d} works with.
 *
 * @category Internal
 */
export type GeometryShape2d =
    | CastShapeDefinition
    | {
          type: GeometryShapeType2d.ChainSegment;
          ghost1: Coords;
          point1: Coords;
          point2: Coords;
          ghost2: Coords;
      };

/**
 * Where a ray or shape cast from {@link PhysicsGeometry2d} hit a shape.
 *
 * @category Internal
 */
export type GeometryHit2d = Omit<CastHit2d, 'entityId'>;

/**
 * A shape's motion from `start` to `end` for {@link PhysicsGeometry2d.computeTimeOfImpact}.
 *
 * @category Internal
 */
export type Sweep2d = {
    start: Transform2d;
    end: Transform2d;
} & PartialWithUndefined<{
    /**
     * The point the shape turns around, usually its center of mass, relative to the shape before
     * its rotation.
     *
     * @default {x: 0, y: 0}
     */
    localCenter: Coords;
}>;

/**
 * How {@link PhysicsGeometry2d.computeTimeOfImpact} ended.
 *
 * @category Main
 */
export enum TimeOfImpactState2d {
    Unknown = 'unknown',
    /** Box2D gave up before finding an answer. */
    Failed = 'failed',
    /** The shapes already overlap at the start. */
    Overlapped = 'overlapped',
    Hit = 'hit',
    /** The shapes never touch. */
    Separated = 'separated',
}

/** In the order of Box2D's `b2TOIState`. */
const timeOfImpactStates = [
    TimeOfImpactState2d.Unknown,
    TimeOfImpactState2d.Failed,
    TimeOfImpactState2d.Overlapped,
    TimeOfImpactState2d.Hit,
    TimeOfImpactState2d.Separated,
];

/** The `kind` that `loadGeometryShape` in `bindings.c` reads. */
const geometryKinds: Record<GeometryShape2d['type'], number> = {
    [ShapeType.Circle]: 0,
    [ShapeType.Capsule]: 1,
    [ShapeType.Segment]: 2,
    [ShapeType.Box]: 3,
    [ShapeType.Polygon]: 3,
    [GeometryShapeType2d.ChainSegment]: 4,
};

const identityTransform: Transform2d = {
    position: {
        x: 0,
        y: 0,
    },
    rotation: 0,
};

/**
 * Writes shapes where the next geometry binding reads them, followed by `extraFloats`.
 *
 * @throws Error if a shape is invalid.
 */
function writeGeometryShapes(
    box2d: Box2dModule,
    shapes: ReadonlyArray<Readonly<GeometryShape2d>>,
    extraFloats: ReadonlyArray<number> = [],
) {
    const floats = shapes.flatMap((shape) => {
        const proxy =
            shape.type === GeometryShapeType2d.ChainSegment
                ? {
                      points: [
                          shape.ghost1,
                          shape.point1,
                          shape.point2,
                          shape.ghost2,
                      ],
                      radius: 0,
                  }
                : readCastShapeProxy(shape);
        const offset = shape.type === GeometryShapeType2d.ChainSegment ? undefined : shape.offset;
        return [
            geometryKinds[shape.type],
            proxy.radius,
            proxy.points.length,
            ...createArray(maxPolygonPointCount, (index) => {
                const point = proxy.points[index];
                return [
                    (point?.x ?? 0) + (offset?.x ?? 0),
                    (point?.y ?? 0) + (offset?.y ?? 0),
                ];
            }).flat(),
        ];
    });
    const allFloats = [
        ...floats,
        ...extraFloats,
    ];
    const pointer = box2d._reserveInput(allFloats.length * Float32Array.BYTES_PER_ELEMENT);
    box2d.HEAPF32.set(allFloats, pointer / Float32Array.BYTES_PER_ELEMENT);
}

/** @throws Error if the binding couldn't load a shape, which only happens for flat polygons. */
function requireGeometryOutput(pointer: number) {
    if (!pointer) {
        throw new Error(collinearPolygonMessage);
    }
    return pointer;
}

/** Reads `writeCastOutput` from `bindings.c`. */
function readGeometryHit(box2d: Box2dModule, pointer: number): GeometryHit2d | undefined {
    const [
        isHit,
        pointX,
        pointY,
        normalX,
        normalY,
        fraction,
    ] = readWasmFloat32s(box2d, pointer, 6);
    return isHit
        ? {
              point: {
                  x: pointX,
                  y: pointY,
              },
              normal: {
                  x: normalX,
                  y: normalY,
              },
              fraction,
          }
        : undefined;
}

function writeTransform(box2d: Box2dModule, transform: Readonly<Transform2d> | undefined) {
    const {position, rotation} = transform || identityTransform;
    const {cosine, sine} = makeRotation(box2d, rotation);
    return [
        position.x,
        position.y,
        cosine,
        sine,
    ] as const;
}

/** A sweep as `computeTimeOfImpact` in `bindings.c` reads it. */
function writeSweep(box2d: Box2dModule, {start, end, localCenter}: Readonly<Sweep2d>) {
    const [
        startRotation,
        endRotation,
    ] = [
        start,
        end,
    ].map((transform) => {
        return makeRotation(box2d, transform.rotation);
    });
    const center = localCenter || identityTransform.position;
    const [
        startCenter,
        endCenter,
    ] = [
        {
            transform: start,
            rotation: assertWrap.isDefined(startRotation),
        },
        {
            transform: end,
            rotation: assertWrap.isDefined(endRotation),
        },
    ].map(({transform, rotation}) => {
        return [
            transform.position.x + rotation.cosine * center.x - rotation.sine * center.y,
            transform.position.y + rotation.sine * center.x + rotation.cosine * center.y,
        ];
    });
    return [
        center.x,
        center.y,
        ...assertWrap.isDefined(startCenter),
        ...assertWrap.isDefined(endCenter),
        assertWrap.isDefined(startRotation).cosine,
        assertWrap.isDefined(startRotation).sine,
        assertWrap.isDefined(endRotation).cosine,
        assertWrap.isDefined(endRotation).sine,
    ];
}

/**
 * A contact between two shapes from {@link PhysicsGeometry2d.collide}.
 *
 * @category Internal
 */
export type Manifold2d = {
    /** Points from shape A toward shape B. */
    normal: Coords;
    /** Empty when the shapes aren't touching. */
    points: {
        /** In world space, halfway between the two surfaces. */
        point: Coords;
        /** Negative when the shapes overlap. */
        separation: number;
        /** Stays the same for the same feature pair as the shapes move. */
        id: number;
    }[];
};

/**
 * Shape math without a world, like Box2D's collision functions: mass, bounds, casts, distances,
 * time of impact, and contacts between single shapes. Every transform defaults to the origin with
 * no rotation.
 *
 * @category Main
 */
export class PhysicsGeometry2d {
    /** Loads Box2D, shared with every world that has the same `pixelsPerMeter`. */
    public static async create(options: Readonly<PhysicsOptions> = {}) {
        return new PhysicsGeometry2d(await loadBox2d(options.pixelsPerMeter ?? 1));
    }

    protected readonly box2d: Box2dModule;

    /** Use {@link PhysicsGeometry2d.create} instead, which loads Box2D first. */
    protected constructor(box2d: Box2dModule) {
        this.box2d = box2d;
    }

    /**
     * The mass that the shape's `material.density` gives it, with its center relative to the
     * shape's origin. Segments have no mass.
     */
    public computeMass(shape: Readonly<GeometryShape2d>): MassData2d {
        writeGeometryShapes(this.box2d, [shape]);
        const [
            mass,
            centerX,
            centerY,
            rotationalInertia,
        ] = readWasmFloat32s(
            this.box2d,
            requireGeometryOutput(
                this.box2d._computeGeometryMass(
                    (shape.type === GeometryShapeType2d.ChainSegment
                        ? undefined
                        : shape.material?.density) ?? 1,
                ),
            ),
            4,
        );
        return {
            mass,
            center: {
                x: centerX,
                y: centerY,
            },
            rotationalInertia,
        };
    }

    /** The smallest box around the shape. */
    public computeBounds({
        shape,
        transform,
    }: Readonly<{
        shape: Readonly<GeometryShape2d>;
        transform?: Readonly<Transform2d> | undefined;
    }>) {
        writeGeometryShapes(this.box2d, [shape]);
        return readBounds(
            this.box2d,
            requireGeometryOutput(
                this.box2d._computeGeometryBounds(...writeTransform(this.box2d, transform)),
            ),
        );
    }

    /** Segments contain no points. */
    public containsPoint({
        shape,
        transform,
        point,
    }: Readonly<{
        shape: Readonly<GeometryShape2d>;
        transform?: Readonly<Transform2d> | undefined;
        point: Readonly<Coords>;
    }>) {
        writeGeometryShapes(this.box2d, [shape]);
        const [isInside] = readWasmInt32s(
            this.box2d,
            requireGeometryOutput(
                this.box2d._containsGeometryPoint(
                    ...writeTransform(this.box2d, transform),
                    point.x,
                    point.y,
                ),
            ),
            1,
        );
        return !!isInside;
    }

    /**
     * Where a ray from `origin` along `translation` first hits the shape. Rays starting inside a
     * solid shape don't hit it, and chain segments only block rays from their right side.
     */
    public castRay({
        shape,
        transform,
        origin,
        translation,
        maxFraction,
    }: Readonly<
        {
            shape: Readonly<GeometryShape2d>;
            origin: Readonly<Coords>;
            translation: Readonly<Coords>;
        } & PartialWithUndefined<{
            transform: Readonly<Transform2d>;
            /**
             * How much of `translation` to check.
             *
             * @default 1
             */
            maxFraction: number;
        }>
    >) {
        writeGeometryShapes(this.box2d, [shape]);
        return readGeometryHit(
            this.box2d,
            requireGeometryOutput(
                this.box2d._castGeometryRay(
                    ...writeTransform(this.box2d, transform),
                    origin.x,
                    origin.y,
                    translation.x,
                    translation.y,
                    maxFraction ?? 1,
                ),
            ),
        );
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
            shapeA: Readonly<GeometryShape2d>;
            shapeB: Readonly<GeometryShape2d>;
            translation: Readonly<Coords>;
        } & PartialWithUndefined<{
            transformA: Readonly<Transform2d>;
            transformB: Readonly<Transform2d>;
            /** @default 1 */
            maxFraction: number;
            /**
             * Lets shapes that already touch move a little closer before counting as a hit, so a
             * shape resting on another can still slide along it. Only works for shapes with a
             * radius.
             */
            canEncroach: boolean;
        }>
    >) {
        writeGeometryShapes(this.box2d, [
            shapeA,
            shapeB,
        ]);
        return readGeometryHit(
            this.box2d,
            requireGeometryOutput(
                this.box2d._castGeometryShape(
                    ...writeTransform(this.box2d, transformA),
                    ...writeTransform(this.box2d, transformB),
                    translation.x,
                    translation.y,
                    maxFraction ?? 1,
                    Number(!!canEncroach),
                ),
            ),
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
            shapeA: Readonly<GeometryShape2d>;
            shapeB: Readonly<GeometryShape2d>;
        } & PartialWithUndefined<{
            transformA: Readonly<Transform2d>;
            transformB: Readonly<Transform2d>;
            /** Measures between the shapes' cores, as if circles were points and capsules lines. */
            ignoreRadii: boolean;
        }>
    >) {
        writeGeometryShapes(this.box2d, [
            shapeA,
            shapeB,
        ]);
        const [
            pointAX,
            pointAY,
            pointBX,
            pointBY,
            normalX,
            normalY,
            distance,
            iterations,
        ] = readWasmFloat32s(
            this.box2d,
            requireGeometryOutput(
                this.box2d._computeGeometryDistance(
                    ...writeTransform(this.box2d, transformA),
                    ...writeTransform(this.box2d, transformB),
                    Number(!ignoreRadii),
                ),
            ),
            8,
        );
        return {
            pointA: {
                x: pointAX,
                y: pointAY,
            },
            pointB: {
                x: pointBX,
                y: pointBY,
            },
            /** Points from shape A toward shape B. Meaningless when `distance` is 0. */
            normal: {
                x: normalX,
                y: normalY,
            },
            distance,
            /** How many steps Box2D's GJK distance algorithm took. */
            iterations,
        };
    }

    /**
     * The closest points between two line segments. Each fraction is how far along its segment the
     * closest point is, from 0 at `point1` to 1 at `point2`.
     */
    public computeSegmentDistance({
        segment1,
        segment2,
    }: Readonly<{
        segment1: Readonly<{
            point1: Readonly<Coords>;
            point2: Readonly<Coords>;
        }>;
        segment2: Readonly<{
            point1: Readonly<Coords>;
            point2: Readonly<Coords>;
        }>;
    }>) {
        const [
            closest1X,
            closest1Y,
            closest2X,
            closest2Y,
            fraction1,
            fraction2,
            distanceSquared,
        ] = readWasmFloat32s(
            this.box2d,
            this.box2d._computeSegmentDistance(
                segment1.point1.x,
                segment1.point1.y,
                segment1.point2.x,
                segment1.point2.y,
                segment2.point1.x,
                segment2.point1.y,
                segment2.point2.x,
                segment2.point2.y,
            ),
            7,
        );
        return {
            closest1: {
                x: closest1X,
                y: closest1Y,
            },
            closest2: {
                x: closest2X,
                y: closest2Y,
            },
            fraction1,
            fraction2,
            distance: Math.sqrt(distanceSquared),
        };
    }

    /**
     * When two moving and turning shapes first touch, as a fraction of their sweeps. This is how
     * Box2D keeps fast bodies from tunneling.
     */
    public computeTimeOfImpact({
        shapeA,
        sweepA,
        shapeB,
        sweepB,
        maxFraction,
    }: Readonly<
        {
            shapeA: Readonly<GeometryShape2d>;
            sweepA: Readonly<Sweep2d>;
            shapeB: Readonly<GeometryShape2d>;
            sweepB: Readonly<Sweep2d>;
        } & PartialWithUndefined<{
            /** @default 1 */
            maxFraction: number;
        }>
    >) {
        writeGeometryShapes(
            this.box2d,
            [
                shapeA,
                shapeB,
            ],
            [
                ...writeSweep(this.box2d, sweepA),
                ...writeSweep(this.box2d, sweepB),
            ],
        );
        const [
            state,
            pointX,
            pointY,
            normalX,
            normalY,
            fraction,
        ] = readWasmFloat32s(
            this.box2d,
            requireGeometryOutput(this.box2d._computeTimeOfImpact(maxFraction ?? 1)),
            6,
        );
        return {
            state: assertWrap.isDefined(timeOfImpactStates[state]),
            /**
             * Where the shapes touch, in world space, when `state` is
             * {@link TimeOfImpactState2d.Hit}.
             */
            point: {
                x: pointX,
                y: pointY,
            },
            /** Points from shape A toward shape B, when `state` is {@link TimeOfImpactState2d.Hit}. */
            normal: {
                x: normalX,
                y: normalY,
            },
            fraction,
        };
    }

    /**
     * The contact points Box2D's solver would use between two shapes, including speculative ones
     * where the shapes are close but not yet touching. Segments and chain segments never touch each
     * other.
     */
    public collide({
        shapeA,
        transformA,
        shapeB,
        transformB,
    }: Readonly<
        {
            shapeA: Readonly<GeometryShape2d>;
            shapeB: Readonly<GeometryShape2d>;
        } & PartialWithUndefined<{
            transformA: Readonly<Transform2d>;
            transformB: Readonly<Transform2d>;
        }>
    >): Manifold2d {
        writeGeometryShapes(this.box2d, [
            shapeA,
            shapeB,
        ]);
        const pointer = requireGeometryOutput(
            this.box2d._collideGeometry(
                ...writeTransform(this.box2d, transformA),
                ...writeTransform(this.box2d, transformB),
            ),
        );
        const [
            pointCount,
            normalX,
            normalY,
        ] = readWasmFloat32s(this.box2d, pointer, 3);
        const pointFloats = readWasmFloat32s(
            this.box2d,
            pointer + 3 * Float32Array.BYTES_PER_ELEMENT,
            pointCount * 4,
        );
        return {
            normal: {
                x: normalX,
                y: normalY,
            },
            points: createArray(pointCount, (index) => {
                const [
                    x,
                    y,
                    separation,
                    id,
                ] = assertWrap.isLengthExactly(pointFloats.slice(index * 4, index * 4 + 4), 4);
                return {
                    point: {
                        x,
                        y,
                    },
                    separation,
                    id,
                };
            }),
        };
    }

    /**
     * The smallest convex polygon around `points`, in Box2D's order. Undefined when the points all
     * lie on one line or there are more than 8 of them.
     */
    public computeHull(points: ReadonlyArray<Readonly<Coords>>) {
        writePoints(this.box2d, points, undefined);
        const pointer = this.box2d._computeHull(points.length);
        const [count] = readWasmFloat32s(this.box2d, pointer, 1);
        if (!count) {
            return undefined;
        }
        const floats = readWasmFloat32s(
            this.box2d,
            pointer + Float32Array.BYTES_PER_ELEMENT,
            count * 2,
        );
        return createArray(count, (index): Coords => {
            return {
                x: assertWrap.isDefined(floats[index * 2]),
                y: assertWrap.isDefined(floats[index * 2 + 1]),
            };
        });
    }

    /** Creates an empty {@link DynamicTree2d}. */
    public createTree() {
        return new DynamicTree2d(this.box2d, this.box2d._createTree());
    }
}
