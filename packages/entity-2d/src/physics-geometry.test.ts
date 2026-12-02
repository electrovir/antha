import {assert} from '@augment-vir/assert';
import {
    createArray,
    getObjectTypedValues,
    mapObjectValues,
    omitObjectKeys,
} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {PhysicsGeometry2d, TimeOfImpactState2d} from './physics-geometry.js';
import {flatPolygon, geometryShapes, identity, roundGeometry} from './physics-geometry.mock.js';
import {ShapeType} from './shape-definitions.js';

describe(PhysicsGeometry2d.name, () => {
    it('computes mass, bounds, and points inside single shapes', async () => {
        const geometry = await PhysicsGeometry2d.create();
        const transform = {
            position: {
                x: 10,
                y: 0,
            },
            rotation: Math.PI / 2,
        };

        assert.deepEquals(
            roundGeometry(
                mapObjectValues(geometryShapes, (name, shape) => {
                    return {
                        mass: geometry.computeMass(shape),
                        bounds: geometry.computeBounds({
                            shape,
                            transform,
                        }),
                        originBounds: geometry.computeBounds({
                            shape,
                        }),
                        containsCenter: geometry.containsPoint({
                            shape,
                            transform,
                            point: {
                                x: 10,
                                y: 0.5,
                            },
                        }),
                        containsFarPoint: geometry.containsPoint({
                            shape,
                            point: {
                                x: 10,
                                y: 10,
                            },
                        }),
                    };
                }),
            ),
            {
                circle: {
                    mass: {
                        mass: 3.142,
                        center: {
                            x: 1,
                            y: 0,
                        },
                        rotationalInertia: 1.571,
                    },
                    bounds: {
                        lowerBound: {
                            x: 9,
                            y: 0,
                        },
                        upperBound: {
                            x: 11,
                            y: 2,
                        },
                    },
                    originBounds: {
                        lowerBound: {
                            x: 0,
                            y: -1,
                        },
                        upperBound: {
                            x: 2,
                            y: 1,
                        },
                    },
                    containsCenter: true,
                    containsFarPoint: false,
                },
                capsule: {
                    mass: {
                        mass: 2.785,
                        center: {
                            x: 0,
                            y: 0,
                        },
                        rotationalInertia: 2.05,
                    },
                    bounds: {
                        lowerBound: {
                            x: 9.5,
                            y: -1.5,
                        },
                        upperBound: {
                            x: 10.5,
                            y: 1.5,
                        },
                    },
                    originBounds: {
                        lowerBound: {
                            x: -1.5,
                            y: -0.5,
                        },
                        upperBound: {
                            x: 1.5,
                            y: 0.5,
                        },
                    },
                    containsCenter: true,
                    containsFarPoint: false,
                },
                segment: {
                    mass: {
                        mass: 0,
                        center: {
                            x: 0,
                            y: 0,
                        },
                        rotationalInertia: 0,
                    },
                    bounds: {
                        lowerBound: {
                            x: 10,
                            y: -1,
                        },
                        upperBound: {
                            x: 10,
                            y: 1,
                        },
                    },
                    originBounds: {
                        lowerBound: {
                            x: -1,
                            y: 0,
                        },
                        upperBound: {
                            x: 1,
                            y: 0,
                        },
                    },
                    containsCenter: false,
                    containsFarPoint: false,
                },
                box: {
                    mass: {
                        mass: 16,
                        center: {
                            x: 0,
                            y: 0,
                        },
                        rotationalInertia: 26.667,
                    },
                    bounds: {
                        lowerBound: {
                            x: 8,
                            y: -1,
                        },
                        upperBound: {
                            x: 12,
                            y: 1,
                        },
                    },
                    originBounds: {
                        lowerBound: {
                            x: -1,
                            y: -2,
                        },
                        upperBound: {
                            x: 1,
                            y: 2,
                        },
                    },
                    containsCenter: true,
                    containsFarPoint: false,
                },
                polygon: {
                    mass: {
                        mass: 2.486,
                        center: {
                            x: 0.659,
                            y: 0.659,
                        },
                        rotationalInertia: 1.346,
                    },
                    bounds: {
                        lowerBound: {
                            x: 7.9,
                            y: -0.1,
                        },
                        upperBound: {
                            x: 10.1,
                            y: 2.1,
                        },
                    },
                    originBounds: {
                        lowerBound: {
                            x: -0.1,
                            y: -0.1,
                        },
                        upperBound: {
                            x: 2.1,
                            y: 2.1,
                        },
                    },
                    containsCenter: true,
                    containsFarPoint: false,
                },
                chainSegment: {
                    mass: {
                        mass: 0,
                        center: {
                            x: 0,
                            y: 0,
                        },
                        rotationalInertia: 0,
                    },
                    bounds: {
                        lowerBound: {
                            x: 10,
                            y: -1,
                        },
                        upperBound: {
                            x: 10,
                            y: 1,
                        },
                    },
                    originBounds: {
                        lowerBound: {
                            x: -1,
                            y: 0,
                        },
                        upperBound: {
                            x: 1,
                            y: 0,
                        },
                    },
                    containsCenter: false,
                    containsFarPoint: false,
                },
            },
        );
        assert.throws(() => geometry.computeMass(flatPolygon), {
            matchMessage: 'Polygon points must not all lie on one line.',
        });
        assert.throws(
            () => {
                return geometry.computeMass({
                    type: ShapeType.Polygon,
                    points: [],
                });
            },
            {
                matchMessage: 'polygon',
            },
        );
    });

    it('casts rays and shapes at single shapes', async () => {
        const geometry = await PhysicsGeometry2d.create();

        assert.deepEquals(
            roundGeometry({
                rays: mapObjectValues(geometryShapes, (name, shape) => {
                    return geometry.castRay({
                        shape,
                        transform: {
                            position: {
                                x: 0,
                                y: 5,
                            },
                            rotation: 0,
                        },
                        origin: {
                            x: 0.25,
                            y: 0,
                        },
                        translation: {
                            x: 0,
                            y: 10,
                        },
                    });
                }),
                fromBelowChain: geometry.castRay({
                    shape: geometryShapes.chainSegment,
                    origin: {
                        x: 0,
                        y: 5,
                    },
                    translation: {
                        x: 0,
                        y: -10,
                    },
                }),
                shortRay: geometry.castRay({
                    shape: geometryShapes.circle,
                    origin: {
                        x: 1,
                        y: -5,
                    },
                    translation: {
                        x: 0,
                        y: 10,
                    },
                    maxFraction: 0.1,
                }),
                shape: geometry.castShape({
                    shapeA: geometryShapes.box,
                    shapeB: geometryShapes.circle,
                    transformB: {
                        position: {
                            x: -6,
                            y: 0,
                        },
                        rotation: 0,
                    },
                    translation: {
                        x: 10,
                        y: 0,
                    },
                }),
                touchingShape: geometry.castShape({
                    shapeA: geometryShapes.box,
                    transformA: {
                        position: {
                            x: 0,
                            y: 0,
                        },
                        rotation: Math.PI / 2,
                    },
                    shapeB: geometryShapes.circle,
                    transformB: {
                        position: {
                            x: 1,
                            y: 0,
                        },
                        rotation: 0,
                    },
                    translation: {
                        x: 0,
                        y: -1,
                    },
                    canEncroach: true,
                }),
                missedShape: geometry.castShape({
                    shapeA: geometryShapes.box,
                    shapeB: geometryShapes.circle,
                    transformB: {
                        position: {
                            x: -6,
                            y: 0,
                        },
                        rotation: 0,
                    },
                    translation: {
                        x: 10,
                        y: 0,
                    },
                    maxFraction: 0.1,
                }),
            }),
            {
                rays: {
                    circle: {
                        point: {
                            x: 0.25,
                            y: 4.339,
                        },
                        normal: {
                            x: -0.75,
                            y: -0.661,
                        },
                        fraction: 0.434,
                    },
                    capsule: {
                        point: {
                            x: 0.25,
                            y: 4.5,
                        },
                        normal: {
                            x: 0,
                            y: -1,
                        },
                        fraction: 0.45,
                    },
                    segment: {
                        point: {
                            x: 0.25,
                            y: 5,
                        },
                        normal: {
                            x: 0,
                            y: -1,
                        },
                        fraction: 0.5,
                    },
                    box: {
                        point: {
                            x: 0.25,
                            y: 3,
                        },
                        normal: {
                            x: 0,
                            y: -1,
                        },
                        fraction: 0.3,
                    },
                    polygon: {
                        point: {
                            x: 0.25,
                            y: 4.9,
                        },
                        normal: {
                            x: 0,
                            y: -1,
                        },
                        fraction: 0.491,
                    },
                    chainSegment: {
                        point: {
                            x: 0.25,
                            y: 5,
                        },
                        normal: {
                            x: 0,
                            y: -1,
                        },
                        fraction: 0.5,
                    },
                },
                fromBelowChain: undefined,
                shortRay: undefined,
                shape: {
                    point: {
                        x: -1,
                        y: 0,
                    },
                    normal: {
                        x: -1,
                        y: 0,
                    },
                    fraction: 0.301,
                },
                touchingShape: {
                    point: {
                        x: 2,
                        y: 0,
                    },
                    normal: {
                        x: 0,
                        y: 0,
                    },
                    fraction: 0,
                },
                missedShape: undefined,
            },
        );
    });

    it('measures distances and times of impact between shapes', async () => {
        const geometry = await PhysicsGeometry2d.create();
        const apart = {
            shapeA: geometryShapes.box,
            shapeB: geometryShapes.circle,
            transformB: {
                position: {
                    x: 3,
                    y: 0,
                },
                rotation: 0,
            },
        } as const;

        assert.deepEquals(
            roundGeometry({
                distance: geometry.computeDistance(apart),
                coreDistance: geometry.computeDistance({
                    ...apart,
                    ignoreRadii: true,
                }),
                segments: geometry.computeSegmentDistance({
                    segment1: geometryShapes.segment,
                    segment2: {
                        point1: {
                            x: 0,
                            y: 2,
                        },
                        point2: {
                            x: 3,
                            y: 3,
                        },
                    },
                }),
                hit: geometry.computeTimeOfImpact({
                    shapeA: geometryShapes.box,
                    sweepA: {
                        start: {
                            position: {
                                x: 0,
                                y: 0,
                            },
                            rotation: 0,
                        },
                        end: {
                            position: {
                                x: 0,
                                y: 0,
                            },
                            rotation: Math.PI / 2,
                        },
                    },
                    shapeB: geometryShapes.capsule,
                    sweepB: {
                        localCenter: {
                            x: 1,
                            y: 0,
                        },
                        start: {
                            position: {
                                x: 10,
                                y: 0,
                            },
                            rotation: 0,
                        },
                        end: {
                            position: {
                                x: -10,
                                y: 0,
                            },
                            rotation: 0,
                        },
                    },
                }),
                separated: geometry.computeTimeOfImpact({
                    shapeA: geometryShapes.box,
                    sweepA: {
                        start: identity,
                        end: identity,
                    },
                    shapeB: geometryShapes.capsule,
                    sweepB: {
                        start: {
                            position: {
                                x: 10,
                                y: 0,
                            },
                            rotation: 0,
                        },
                        end: {
                            position: {
                                x: -10,
                                y: 0,
                            },
                            rotation: 0,
                        },
                    },
                    maxFraction: 0.1,
                }),
                overlapped: geometry.computeTimeOfImpact({
                    shapeA: geometryShapes.box,
                    sweepA: {
                        start: identity,
                        end: identity,
                    },
                    shapeB: geometryShapes.capsule,
                    sweepB: {
                        start: identity,
                        end: identity,
                    },
                }).state,
            }),
            {
                distance: {
                    pointA: {
                        x: 1,
                        y: 0,
                    },
                    pointB: {
                        x: 3,
                        y: 0,
                    },
                    normal: {
                        x: 1,
                        y: 0,
                    },
                    distance: 2,
                    iterations: 3,
                },
                coreDistance: {
                    pointA: {
                        x: 1,
                        y: 0,
                    },
                    pointB: {
                        x: 4,
                        y: 0,
                    },
                    normal: {
                        x: 1,
                        y: 0,
                    },
                    distance: 3,
                    iterations: 3,
                },
                segments: {
                    closest1: {
                        x: 0,
                        y: 0,
                    },
                    closest2: {
                        x: 0,
                        y: 2,
                    },
                    fraction1: 0.5,
                    fraction2: 0,
                    distance: 2,
                },
                hit: {
                    state: TimeOfImpactState2d.Hit,
                    point: {
                        x: 1.29,
                        y: -0.247,
                    },
                    normal: {
                        x: 0.868,
                        y: 0.497,
                    },
                    fraction: 0.364,
                },
                separated: {
                    state: TimeOfImpactState2d.Separated,
                    point: {
                        x: 0,
                        y: 0,
                    },
                    normal: {
                        x: 0,
                        y: 0,
                    },
                    fraction: 0.1,
                },
                overlapped: TimeOfImpactState2d.Overlapped,
            },
        );
    });

    it('collides every pair of shapes in either order', async () => {
        const geometry = await PhysicsGeometry2d.create();
        const transformB = {
            position: {
                x: 0.5,
                y: 0.8,
            },
            rotation: 0.1,
        };
        const pairs = mapObjectValues(geometryShapes, (nameA, shapeA) => {
            return mapObjectValues(geometryShapes, (nameB, shapeB) => {
                const manifold = geometry.collide({
                    shapeA,
                    shapeB,
                    transformB,
                });
                const swapped = geometry.collide({
                    shapeA: shapeB,
                    transformA: transformB,
                    shapeB: shapeA,
                });
                return {
                    pointCount: manifold.points.length,
                    matchesSwapped:
                        JSON.stringify(
                            roundGeometry([
                                manifold.points.length ? manifold.normal : undefined,
                                manifold.points
                                    .map((point) => omitObjectKeys(point, ['id']))
                                    .toSorted((first, second) => first.point.x - second.point.x),
                            ]),
                        ) ===
                        JSON.stringify(
                            roundGeometry([
                                swapped.points.length
                                    ? {
                                          x: -swapped.normal.x,
                                          y: -swapped.normal.y,
                                      }
                                    : undefined,
                                swapped.points
                                    .map((point) => omitObjectKeys(point, ['id']))
                                    .toSorted((first, second) => first.point.x - second.point.x),
                            ]),
                        ),
                };
            });
        });

        assert.deepEquals(
            mapObjectValues(pairs, (nameA, results) => {
                return mapObjectValues(results, (nameB, result) => {
                    return result.pointCount;
                });
            }),
            {
                circle: {
                    circle: 1,
                    capsule: 1,
                    segment: 1,
                    box: 1,
                    polygon: 1,
                    chainSegment: 1,
                },
                capsule: {
                    circle: 1,
                    capsule: 2,
                    segment: 0,
                    box: 2,
                    polygon: 0,
                    chainSegment: 0,
                },
                segment: {
                    circle: 0,
                    capsule: 0,
                    segment: 0,
                    box: 2,
                    polygon: 0,
                    chainSegment: 0,
                },
                box: {
                    circle: 1,
                    capsule: 2,
                    segment: 2,
                    box: 2,
                    polygon: 2,
                    chainSegment: 2,
                },
                polygon: {
                    circle: 1,
                    capsule: 2,
                    segment: 2,
                    box: 2,
                    polygon: 2,
                    chainSegment: 2,
                },
                chainSegment: {
                    circle: 0,
                    capsule: 0,
                    segment: 0,
                    box: 0,
                    polygon: 0,
                    chainSegment: 0,
                },
            },
        );
        assert.isTrue(
            getObjectTypedValues(pairs).every((results) => {
                return getObjectTypedValues(results).every((result) => result.matchesSwapped);
            }),
        );
        assert.deepEquals(
            roundGeometry(
                geometry.collide({
                    shapeA: geometryShapes.circle,
                    shapeB: geometryShapes.box,
                    transformB: {
                        position: {
                            x: 2.9,
                            y: 0,
                        },
                        rotation: 0,
                    },
                }),
            ),
            {
                normal: {
                    x: 1,
                    y: 0,
                },
                points: [
                    {
                        point: {
                            x: 1.95,
                            y: 0,
                        },
                        separation: -0.1,
                        id: 0,
                    },
                ],
            },
        );
    });

    it('computes convex hulls', async () => {
        const geometry = await PhysicsGeometry2d.create();

        assert.deepEquals(
            {
                square: geometry.computeHull([
                    {
                        x: 0,
                        y: 0,
                    },
                    {
                        x: 1,
                        y: 1,
                    },
                    {
                        x: 0.5,
                        y: 0.5,
                    },
                    {
                        x: 1,
                        y: 0,
                    },
                    {
                        x: 0,
                        y: 1,
                    },
                ]),
                line: geometry.computeHull(flatPolygon.points),
                tooMany: geometry.computeHull(
                    createArray(9, (index) => {
                        return {
                            x: Math.cos(index),
                            y: Math.sin(index),
                        };
                    }),
                ),
            },
            {
                square: [
                    {
                        x: 0,
                        y: 0,
                    },
                    {
                        x: 1,
                        y: 0,
                    },
                    {
                        x: 1,
                        y: 1,
                    },
                    {
                        x: 0,
                        y: 1,
                    },
                ],
                line: undefined,
                tooMany: undefined,
            },
        );
    });
});
