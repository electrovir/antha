import {assert} from '@augment-vir/assert';
import {createArray, mapObjectValues, selectFrom} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {PhysicsGeometry3d, TimeOfImpactState3d} from './physics-geometry.js';
import {
    geometryShapes,
    geometryTransform,
    placeAt,
    quarterTurn,
    roundGeometry,
    smallSphere,
} from './physics-geometry.mock.js';
import {ShapeType} from './shape-definitions.js';

describe(PhysicsGeometry3d.name, () => {
    it('computes mass, bounds, overlaps, and ray casts of single shapes', async () => {
        const geometry = await PhysicsGeometry3d.create();

        assert.deepEquals(
            roundGeometry(
                mapObjectValues(geometryShapes, (name, shape) => {
                    return {
                        mass: geometry.computeMass(shape),
                        bounds: geometry.computeBounds({
                            shape,
                            transform: geometryTransform,
                        }),
                        ray: geometry.castRay({
                            shape,
                            transform: geometryTransform,
                            origin: {
                                x: 10,
                                y: 0,
                                z: -10,
                            },
                            translation: {
                                x: 0,
                                y: 0,
                                z: 20,
                            },
                        }),
                        overlaps: [
                            geometry.overlap({
                                shapeA: shape,
                                transformA: geometryTransform,
                                shapeB: smallSphere,
                                transformB: placeAt({
                                    x: 10,
                                    y: 0,
                                    z: 0,
                                }),
                            }),
                            geometry.overlap({
                                shapeA: shape,
                                transformA: placeAt({
                                    x: 50,
                                    y: 0,
                                    z: 0,
                                }),
                                shapeB: smallSphere,
                            }),
                        ],
                    };
                }),
            ),
            {
                sphere: {
                    mass: {
                        mass: 4.189,
                        center: {
                            x: 1,
                            y: 0,
                            z: 0,
                        },
                        rotationalInertia: {
                            x: {
                                x: 1.676,
                                y: 0,
                                z: 0,
                            },
                            y: {
                                x: 0,
                                y: 1.676,
                                z: 0,
                            },
                            z: {
                                x: 0,
                                y: 0,
                                z: 1.676,
                            },
                        },
                    },
                    bounds: {
                        lowerBound: {
                            x: 9,
                            y: 0,
                            z: -1,
                        },
                        upperBound: {
                            x: 11,
                            y: 2,
                            z: 1,
                        },
                    },
                    ray: {
                        point: {
                            x: 10,
                            y: 0,
                            z: 0,
                        },
                        normal: {
                            x: 0,
                            y: -1,
                            z: 0,
                        },
                        fraction: 0.5,
                        triangleIndex: 0,
                        childIndex: 0,
                    },
                    overlaps: [
                        true,
                        false,
                    ],
                },
                capsule: {
                    mass: {
                        mass: 2.094,
                        center: {
                            x: 0,
                            y: 0,
                            z: 0,
                        },
                        rotationalInertia: {
                            x: {
                                x: 1.394,
                                y: 0,
                                z: 0,
                            },
                            y: {
                                x: 0,
                                y: 0.249,
                                z: 0,
                            },
                            z: {
                                x: 0,
                                y: 0,
                                z: 1.394,
                            },
                        },
                    },
                    bounds: {
                        lowerBound: {
                            x: 8.5,
                            y: -0.5,
                            z: -0.5,
                        },
                        upperBound: {
                            x: 11.5,
                            y: 0.5,
                            z: 0.5,
                        },
                    },
                    ray: {
                        point: {
                            x: 10,
                            y: 0,
                            z: -0.5,
                        },
                        normal: {
                            x: 0,
                            y: 0,
                            z: -1,
                        },
                        fraction: 0.475,
                        triangleIndex: 0,
                        childIndex: 0,
                    },
                    overlaps: [
                        true,
                        false,
                    ],
                },
                box: {
                    mass: {
                        mass: 8,
                        center: {
                            x: 0,
                            y: 0,
                            z: 0,
                        },
                        rotationalInertia: {
                            x: {
                                x: 11.333,
                                y: 0,
                                z: 0,
                            },
                            y: {
                                x: 0,
                                y: 13.333,
                                z: 0,
                            },
                            z: {
                                x: 0,
                                y: 0,
                                z: 3.333,
                            },
                        },
                    },
                    bounds: {
                        lowerBound: {
                            x: 9.5,
                            y: -1,
                            z: -2,
                        },
                        upperBound: {
                            x: 10.5,
                            y: 1,
                            z: 2,
                        },
                    },
                    ray: {
                        point: {
                            x: 10,
                            y: 0,
                            z: -2,
                        },
                        normal: {
                            x: 0,
                            y: 0,
                            z: -1,
                        },
                        fraction: 0.4,
                        triangleIndex: 0,
                        childIndex: 0,
                    },
                    overlaps: [
                        true,
                        false,
                    ],
                },
                hull: {
                    mass: {
                        mass: 0.167,
                        center: {
                            x: 0.25,
                            y: 0.25,
                            z: 0.25,
                        },
                        rotationalInertia: {
                            x: {
                                x: 0.013,
                                y: 0.002,
                                z: 0.002,
                            },
                            y: {
                                x: 0.002,
                                y: 0.013,
                                z: 0.002,
                            },
                            z: {
                                x: 0.002,
                                y: 0.002,
                                z: 0.013,
                            },
                        },
                    },
                    bounds: {
                        lowerBound: {
                            x: 9,
                            y: 0,
                            z: 0,
                        },
                        upperBound: {
                            x: 10,
                            y: 1,
                            z: 1,
                        },
                    },
                    ray: {
                        point: {
                            x: 10,
                            y: 0,
                            z: 0,
                        },
                        normal: {
                            x: 0,
                            y: 0,
                            z: -1,
                        },
                        fraction: 0.5,
                        triangleIndex: 0,
                        childIndex: 0,
                    },
                    overlaps: [
                        true,
                        false,
                    ],
                },
            },
        );
    });

    it('casts shapes and measures distances between shapes', async () => {
        const geometry = await PhysicsGeometry3d.create();
        const transformB = {
            position: {
                x: 0.2,
                y: 0.2,
                z: 10,
            },
            rotation: quarterTurn,
        };

        assert.deepEquals(
            roundGeometry(
                mapObjectValues(geometryShapes, (name, shape) => {
                    return {
                        cast: geometry.castShape({
                            shapeA: shape,
                            shapeB: smallSphere,
                            transformB,
                            translation: {
                                x: 0,
                                y: 0,
                                z: -20,
                            },
                        }),
                        distance: geometry.computeDistance({
                            shapeA: shape,
                            shapeB: smallSphere,
                            transformB,
                        }),
                        coreDistance: geometry.computeDistance({
                            shapeA: shape,
                            shapeB: smallSphere,
                            transformB,
                            ignoreRadii: true,
                        }).distance,
                    };
                }),
            ),
            {
                sphere: {
                    cast: {
                        point: {
                            x: 0.465,
                            y: 0.134,
                            z: 0.834,
                        },
                        normal: {
                            x: -0.535,
                            y: 0.134,
                            z: 0.834,
                        },
                        fraction: 0.438,
                        triangleIndex: -1,
                        childIndex: 0,
                    },
                    distance: {
                        pointA: {
                            x: 0.92,
                            y: 0.02,
                            z: 0.997,
                        },
                        pointB: {
                            x: 0.24,
                            y: 0.19,
                            z: 9.502,
                        },
                        normal: {
                            x: -0.08,
                            y: 0.02,
                            z: 0.997,
                        },
                        distance: 8.534,
                        iterations: 0,
                    },
                    coreDistance: 10.034,
                },
                capsule: {
                    cast: {
                        point: {
                            x: 0.101,
                            y: 0.2,
                            z: 0.49,
                        },
                        normal: {
                            x: 0.201,
                            y: 0,
                            z: 0.98,
                        },
                        fraction: 0.451,
                        triangleIndex: -1,
                        childIndex: 0,
                    },
                    distance: {
                        pointA: {
                            x: 0.01,
                            y: 0.2,
                            z: 0.5,
                        },
                        pointB: {
                            x: 0.19,
                            y: 0.2,
                            z: 9.5,
                        },
                        normal: {
                            x: 0.02,
                            y: 0,
                            z: 1,
                        },
                        distance: 9.002,
                        iterations: 1,
                    },
                    coreDistance: 10.002,
                },
                box: {
                    cast: {
                        point: {
                            x: 0.2,
                            y: 0.2,
                            z: 2,
                        },
                        normal: {
                            x: 0,
                            y: 0,
                            z: 1,
                        },
                        fraction: 0.375,
                        triangleIndex: -1,
                        childIndex: 0,
                    },
                    distance: {
                        pointA: {
                            x: 0.2,
                            y: 0.2,
                            z: 2,
                        },
                        pointB: {
                            x: 0.2,
                            y: 0.2,
                            z: 9.5,
                        },
                        normal: {
                            x: 0,
                            y: 0,
                            z: 1,
                        },
                        distance: 7.5,
                        iterations: 2,
                    },
                    coreDistance: 8,
                },
                hull: {
                    cast: {
                        point: {
                            x: 0,
                            y: 0,
                            z: 1,
                        },
                        normal: {
                            x: 0.404,
                            y: 0.404,
                            z: 0.821,
                        },
                        fraction: 0.43,
                        triangleIndex: -1,
                        childIndex: 0,
                    },
                    distance: {
                        pointA: {
                            x: 0,
                            y: 0,
                            z: 1,
                        },
                        pointB: {
                            x: 0.189,
                            y: 0.189,
                            z: 9.5,
                        },
                        normal: {
                            x: 0.022,
                            y: 0.022,
                            z: 1,
                        },
                        distance: 8.504,
                        iterations: 1,
                    },
                    coreDistance: 9.004,
                },
            },
        );
    });

    it('casts hollow spheres and lets rounded shapes encroach', async () => {
        const geometry = await PhysicsGeometry3d.create();
        const fromCenter = {
            shape: geometryShapes.sphere,
            origin: {
                x: 1,
                y: 0,
                z: 0,
            },
            translation: {
                x: 0,
                y: 5,
                z: 0,
            },
        };

        assert.deepEquals(
            roundGeometry({
                solid: geometry.castRay(fromCenter),
                hollow: geometry.castRay({
                    ...fromCenter,
                    isHollow: true,
                }),
                shortHollow: geometry.castRay({
                    ...fromCenter,
                    isHollow: true,
                    maxFraction: 0.1,
                }),
                encroach: [
                    false,
                    true,
                ].map((canEncroach) => {
                    return geometry.castShape({
                        shapeA: geometryShapes.box,
                        shapeB: smallSphere,
                        transformB: placeAt({
                            x: 0,
                            y: 0.9,
                            z: 0,
                        }),
                        translation: {
                            x: 0,
                            y: -1,
                            z: 0,
                        },
                        canEncroach,
                    })?.fraction;
                }),
            }),
            {
                solid: {
                    point: {
                        x: 1,
                        y: 0,
                        z: 0,
                    },
                    normal: {
                        x: 0,
                        y: 0,
                        z: 0,
                    },
                    fraction: 0,
                    triangleIndex: 0,
                    childIndex: 0,
                },
                hollow: {
                    point: {
                        x: 1,
                        y: 1,
                        z: 0,
                    },
                    normal: {
                        x: 0,
                        y: 1,
                        z: 0,
                    },
                    fraction: 0.2,
                    triangleIndex: 0,
                    childIndex: 0,
                },
                shortHollow: undefined,
                encroach: [
                    0,
                    0.005,
                ],
            },
        );
    });

    it('collides shapes in either order and against triangles', async () => {
        const geometry = await PhysicsGeometry3d.create();
        const triangle = [
            {
                x: -5,
                y: -0.4,
                z: -5,
            },
            {
                x: 0,
                y: -0.4,
                z: 5,
            },
            {
                x: 5,
                y: -0.4,
                z: -5,
            },
        ] as const;

        assert.deepEquals(
            roundGeometry({
                sphereBox: geometry.collide({
                    shapeA: geometryShapes.sphere,
                    shapeB: {
                        type: ShapeType.Box,
                        width: 1,
                        height: 1,
                        depth: 1,
                    },
                    transformB: {
                        position: {
                            x: 0.2,
                            y: 0.2,
                            z: 0.9,
                        },
                        rotation: quarterTurn,
                    },
                }),
                boxSphere: geometry.collide({
                    shapeA: {
                        type: ShapeType.Sphere,
                        radius: 1,
                    },
                    transformA: {
                        position: {
                            x: 0.2,
                            y: 0.2,
                            z: 1.5,
                        },
                        rotation: quarterTurn,
                    },
                    shapeB: geometryShapes.box,
                }),
                apart: geometry.collide({
                    shapeA: geometryShapes.capsule,
                    shapeB: smallSphere,
                    transformB: placeAt({
                        x: 0,
                        y: 0,
                        z: 10,
                    }),
                }),
                triangleFront: geometry.collideTriangle({
                    shape: geometryShapes.sphere,
                    triangle,
                }),
                triangleBack: geometry.collideTriangle({
                    shape: geometryShapes.sphere,
                    triangle: [
                        triangle[2],
                        triangle[1],
                        triangle[0],
                    ],
                }).points,
            }),
            {
                sphereBox: {
                    normal: {
                        x: -0.6,
                        y: 0,
                        z: 0.8,
                    },
                    points: [
                        {
                            point: {
                                x: 0.55,
                                y: 0,
                                z: 0.6,
                            },
                            separation: -0.5,
                            id: 0,
                        },
                    ],
                },
                boxSphere: {
                    normal: {
                        x: 0,
                        y: -1,
                        z: 0,
                    },
                    points: [
                        {
                            point: {
                                x: 0.2,
                                y: -0.3,
                                z: 1.5,
                            },
                            separation: -1.3,
                            id: 0,
                        },
                    ],
                },
                apart: {
                    normal: {
                        x: 0,
                        y: 0,
                        z: 0,
                    },
                    points: [],
                },
                triangleFront: {
                    normal: {
                        x: 0,
                        y: 1,
                        z: 0,
                    },
                    points: [
                        {
                            point: {
                                x: 1,
                                y: -0.7,
                                z: 0,
                            },
                            separation: -0.6,
                            id: 0,
                        },
                    ],
                },
                triangleBack: [],
            },
        );
        assert.deepEquals(
            geometry
                .collide({
                    shapeA: geometryShapes.box,
                    shapeB: {
                        type: ShapeType.Box,
                        width: 1,
                        height: 1,
                        depth: 1,
                    },
                    transformB: {
                        position: {
                            x: 0.2,
                            y: 0.2,
                            z: 0.9,
                        },
                        rotation: quarterTurn,
                    },
                })
                .points.map(({id}) => id),
            [
                16_777_474,
                16_908_548,
                17_039_622,
                17_170_688,
            ],
        );
    });

    it('computes times of impact', async () => {
        const geometry = await PhysicsGeometry3d.create();
        const still = {
            start: geometryTransform,
            end: geometryTransform,
        };
        const spin = {
            start: placeAt({
                x: 0,
                y: 0,
                z: 0,
            }),
            end: {
                position: {
                    x: 0,
                    y: 0,
                    z: 0,
                },
                rotation: quarterTurn,
            },
        };
        const stick = {
            type: ShapeType.Box,
            width: 4,
            height: 0.2,
            depth: 0.2,
        } as const;
        const target = {
            type: ShapeType.Sphere,
            radius: 0.25,
        } as const;
        const targetSweep = {
            start: placeAt({
                x: 1.414,
                y: 1.414,
                z: 0,
            }),
            end: placeAt({
                x: 1.414,
                y: 1.414,
                z: 0,
            }),
        };

        assert.deepEquals(
            roundGeometry({
                hit: geometry.computeTimeOfImpact({
                    shapeA: geometryShapes.sphere,
                    sweepA: still,
                    shapeB: smallSphere,
                    sweepB: {
                        start: {
                            ...geometryTransform,
                            position: {
                                x: 10,
                                y: 0,
                                z: 10,
                            },
                        },
                        end: {
                            ...geometryTransform,
                            position: {
                                x: 10,
                                y: 0,
                                z: -10,
                            },
                        },
                    },
                }),
                overlapped: geometry.computeTimeOfImpact({
                    shapeA: geometryShapes.box,
                    sweepA: still,
                    shapeB: smallSphere,
                    sweepB: still,
                }).state,
                spinHit: geometry.computeTimeOfImpact({
                    shapeA: stick,
                    sweepA: spin,
                    shapeB: target,
                    sweepB: targetSweep,
                }),
                spinAroundEnd: selectFrom(
                    geometry.computeTimeOfImpact({
                        shapeA: stick,
                        sweepA: {
                            ...spin,
                            localCenter: {
                                x: 2,
                                y: 0,
                                z: 0,
                            },
                        },
                        shapeB: target,
                        sweepB: targetSweep,
                        maxFraction: 1,
                    }),
                    {
                        state: true,
                        fraction: true,
                    },
                ),
            }),
            {
                hit: {
                    state: TimeOfImpactState3d.Hit,
                    point: {
                        x: 10,
                        y: 0.333,
                        z: 0.742,
                    },
                    normal: {
                        x: 0,
                        y: -0.669,
                        z: 0.743,
                    },
                    fraction: 0.444,
                    distance: 1.495,
                },
                overlapped: TimeOfImpactState3d.Overlapped,
                spinHit: {
                    state: TimeOfImpactState3d.Hit,
                    point: {
                        x: 1.556,
                        y: 1.211,
                        z: 0,
                    },
                    normal: {
                        x: -0.574,
                        y: 0.819,
                        z: 0,
                    },
                    fraction: 0.395,
                    distance: 0.245,
                },
                spinAroundEnd: {
                    state: TimeOfImpactState3d.Separated,
                    fraction: 1,
                },
            },
        );
    });

    it('queries meshes, height fields, and compounds', async () => {
        const geometry = await PhysicsGeometry3d.create();
        const mesh = geometry.createGridMesh({
            xCount: 2,
            zCount: 2,
            cellWidth: 1,
        });
        const heightField = geometry.createWaveHeightField({
            rowCount: 3,
            columnCount: 4,
            scale: {
                x: 1,
                y: 1,
                z: 1,
            },
            rowFrequency: 0.5,
            columnFrequency: 0.25,
        });
        const smallBounds = {
            lowerBound: {
                x: 0.1,
                y: -1,
                z: 0.1,
            },
            upperBound: {
                x: 0.2,
                y: 1,
                z: 0.2,
            },
        };
        const compound = {
            type: ShapeType.Compound,
            children: [
                {
                    type: ShapeType.Sphere,
                    radius: 1,
                },
                {
                    type: ShapeType.Box,
                    width: 1,
                    height: 1,
                    depth: 1,
                    offset: {
                        x: 5,
                        y: 0,
                        z: 0,
                    },
                },
            ],
        } as const;
        const downFrom = {
            origin: {
                x: 0.3,
                y: 5,
                z: 0.4,
            },
            translation: {
                x: 0,
                y: -10,
                z: 0,
            },
        };

        assert.deepEquals(
            roundGeometry({
                meshRay: geometry.castRay({
                    ...downFrom,
                    shape: mesh,
                }),
                meshCast: geometry.castShape({
                    shapeA: mesh,
                    shapeB: smallSphere,
                    transformB: placeAt({
                        x: 0.3,
                        y: 5,
                        z: 0.4,
                    }),
                    translation: downFrom.translation,
                })?.fraction,
                meshBounds: geometry.computeBounds({
                    shape: mesh,
                }),
                meshTriangles: geometry.queryTriangles({
                    shape: mesh,
                    bounds: smallBounds,
                }),
                heightFieldTriangles: geometry
                    .queryTriangles({
                        shape: heightField,
                        transform: placeAt({
                            x: 0,
                            y: 1,
                            z: 0,
                        }),
                        bounds: {
                            ...smallBounds,
                            upperBound: {
                                ...smallBounds.upperBound,
                                y: 5,
                            },
                        },
                    })
                    .map(({triangleIndex}) => triangleIndex),
                children: geometry.queryChildren({
                    shape: compound,
                    bounds: {
                        lowerBound: {
                            x: 4,
                            y: -1,
                            z: -1,
                        },
                        upperBound: {
                            x: 6,
                            y: 1,
                            z: 1,
                        },
                    },
                }),
                compoundRay: geometry.castRay({
                    shape: compound,
                    origin: {
                        x: 5,
                        y: 5,
                        z: 0,
                    },
                    translation: downFrom.translation,
                }),
            }),
            {
                meshRay: {
                    point: {
                        x: 0.3,
                        y: 0,
                        z: 0.4,
                    },
                    normal: {
                        x: 0,
                        y: 1,
                        z: 0,
                    },
                    fraction: 0.5,
                    triangleIndex: 6,
                    childIndex: 0,
                },
                meshCast: 0.451,
                meshBounds: {
                    lowerBound: {
                        x: -1,
                        y: 0,
                        z: -1,
                    },
                    upperBound: {
                        x: 1,
                        y: 0,
                        z: 1,
                    },
                },
                meshTriangles: [
                    {
                        triangleIndex: 6,
                        corners: [
                            {
                                x: 0,
                                y: 0,
                                z: 0,
                            },
                            {
                                x: 0,
                                y: 0,
                                z: 1,
                            },
                            {
                                x: 1,
                                y: 0,
                                z: 1,
                            },
                        ],
                    },
                    {
                        triangleIndex: 7,
                        corners: [
                            {
                                x: 1,
                                y: 0,
                                z: 1,
                            },
                            {
                                x: 1,
                                y: 0,
                                z: 0,
                            },
                            {
                                x: 0,
                                y: 0,
                                z: 0,
                            },
                        ],
                    },
                ],
                heightFieldTriangles: [
                    0,
                    1,
                ],
                children: [0],
                compoundRay: {
                    point: {
                        x: 5,
                        y: 0.5,
                        z: 0,
                    },
                    normal: {
                        x: 0,
                        y: 1,
                        z: 0,
                    },
                    fraction: 0.45,
                    triangleIndex: 0,
                    childIndex: 0,
                },
            },
        );
    });

    it('builds hulls, meshes, and height fields', async () => {
        const geometry = await PhysicsGeometry3d.create();
        const torus = geometry.createTorusMesh({
            radialResolution: 3,
            tubularResolution: 4,
            radius: 2,
            thickness: 0.5,
        });
        const down = {
            origin: {
                x: 0,
                y: 0,
                z: 0,
            },
            translation: {
                x: 0,
                y: -5,
                z: 0,
            },
        };
        const tetrahedron = geometryShapes.hull.points;

        assert.deepEquals(
            roundGeometry({
                gridMesh: geometry.createGridMesh({
                    xCount: 1,
                    zCount: 2,
                    cellWidth: 1,
                }),
                waveMesh: geometry.createWaveMesh({
                    xCount: 1,
                    zCount: 1,
                    cellWidth: 2,
                    amplitude: 3,
                    rowFrequency: 0.125,
                    columnFrequency: 0.125,
                }).vertices,
                torus: [
                    torus.vertices.length,
                    torus.triangles.length,
                    geometry.computeBounds({
                        shape: torus,
                    }),
                ],
                boxMesh: [
                    geometry.createBoxMesh({
                        width: 2,
                        height: 4,
                        depth: 6,
                    }).triangles.length,
                    geometry.computeBounds({
                        shape: geometry.createBoxMesh({
                            width: 2,
                            height: 4,
                            depth: 6,
                            offset: {
                                x: 1,
                                y: 0,
                                z: 0,
                            },
                        }),
                    }),
                ],
                boxFromInside: geometry.castRay({
                    ...down,
                    shape: geometry.createBoxMesh({
                        width: 2,
                        height: 2,
                        depth: 2,
                    }),
                }),
                hollowBoxFromInside: geometry.castRay({
                    ...down,
                    shape: geometry.createHollowBoxMesh({
                        width: 2,
                        height: 2,
                        depth: 2,
                    }),
                })?.point,
                platform: geometry.computeBounds({
                    shape: geometry.createPlatformMesh({
                        height: 1,
                        topWidth: 2,
                        bottomWidth: 4,
                    }),
                }),
                cylinder: geometry.createCylinderHull({
                    height: 2,
                    radius: 1,
                    sideCount: 3,
                    yOffset: 1,
                }),
                cone: geometry.computeBounds({
                    shape: geometry.createConeHull({
                        height: 2,
                        bottomRadius: 1,
                        topRadius: 0.5,
                        sideCount: 4,
                    }),
                }),
                unraisedCylinder: [
                    geometry.createCylinderHull({
                        height: 2,
                        radius: 1,
                        sideCount: 4,
                    }),
                ].map((shape) => {
                    const {lowerBound, upperBound} = geometry.computeBounds({
                        shape,
                    });
                    return [
                        lowerBound.y,
                        upperBound.y,
                    ];
                }),
                denseMass: geometry.computeMass({
                    ...geometryShapes.box,
                    material: {
                        density: 2,
                    },
                }).mass,
                rockPointCount: geometry.createRockHull(1).points.length,
                hull: geometry.computeHull({
                    points: [
                        ...tetrahedron,
                        {
                            x: 0.1,
                            y: 0.1,
                            z: 0.1,
                        },
                    ],
                }),
                flatHull: geometry.computeHull({
                    points: tetrahedron.map((point) => {
                        return {
                            ...point,
                            z: 0,
                        };
                    }),
                }),
                waveHeightField: geometry.createWaveHeightField({
                    rowCount: 2,
                    columnCount: 3,
                    scale: {
                        x: 1,
                        y: 1,
                        z: 1,
                    },
                    rowFrequency: 0.25,
                    columnFrequency: 0.25,
                }),
                holes: geometry.createGridHeightField({
                    rowCount: 18,
                    columnCount: 3,
                    scale: {
                        x: 1,
                        y: 2,
                        z: 1,
                    },
                    makeHoles: true,
                }).holes,
            }),
            {
                gridMesh: {
                    type: ShapeType.Mesh,
                    vertices: [
                        {
                            x: -0.5,
                            y: 0,
                            z: -1,
                        },
                        {
                            x: -0.5,
                            y: 0,
                            z: 0,
                        },
                        {
                            x: -0.5,
                            y: 0,
                            z: 1,
                        },
                        {
                            x: 0.5,
                            y: 0,
                            z: -1,
                        },
                        {
                            x: 0.5,
                            y: 0,
                            z: 0,
                        },
                        {
                            x: 0.5,
                            y: 0,
                            z: 1,
                        },
                    ],
                    triangles: [
                        [
                            0,
                            1,
                            4,
                        ],
                        [
                            4,
                            3,
                            0,
                        ],
                        [
                            1,
                            2,
                            5,
                        ],
                        [
                            5,
                            4,
                            1,
                        ],
                    ],
                },
                waveMesh: [
                    {
                        x: -1,
                        y: 0,
                        z: -1,
                    },
                    {
                        x: -1,
                        y: 0,
                        z: 1,
                    },
                    {
                        x: 1,
                        y: 0,
                        z: -1,
                    },
                    {
                        x: 1,
                        y: 3,
                        z: 1,
                    },
                ],
                torus: [
                    12,
                    24,
                    {
                        lowerBound: {
                            x: -2.5,
                            y: -2.5,
                            z: -0.433,
                        },
                        upperBound: {
                            x: 2.5,
                            y: 2.5,
                            z: 0.433,
                        },
                    },
                ],
                boxMesh: [
                    12,
                    {
                        lowerBound: {
                            x: 0,
                            y: -2,
                            z: -3,
                        },
                        upperBound: {
                            x: 2,
                            y: 2,
                            z: 3,
                        },
                    },
                ],
                boxFromInside: undefined,
                hollowBoxFromInside: {
                    x: 0,
                    y: -1,
                    z: 0,
                },
                platform: {
                    lowerBound: {
                        x: -2,
                        y: -0.5,
                        z: -2,
                    },
                    upperBound: {
                        x: 2,
                        y: 0.5,
                        z: 2,
                    },
                },
                cylinder: {
                    type: ShapeType.Hull,
                    points: [
                        {
                            x: 1,
                            y: 3,
                            z: 0,
                        },
                        {
                            x: -0.501,
                            y: 1,
                            z: 0.866,
                        },
                        {
                            x: -0.501,
                            y: 1,
                            z: -0.866,
                        },
                        {
                            x: -0.501,
                            y: 3,
                            z: 0.866,
                        },
                        {
                            x: -0.501,
                            y: 3,
                            z: -0.866,
                        },
                        {
                            x: 1,
                            y: 1,
                            z: 0,
                        },
                    ],
                },
                cone: {
                    lowerBound: {
                        x: -1,
                        y: 0,
                        z: -1,
                    },
                    upperBound: {
                        x: 1,
                        y: 2,
                        z: 1,
                    },
                },
                unraisedCylinder: [
                    [
                        0,
                        2,
                    ],
                ],
                denseMass: 16,
                rockPointCount: 10,
                hull: [
                    {
                        x: 0,
                        y: 1,
                        z: 0,
                    },
                    {
                        x: 1,
                        y: 0,
                        z: 0,
                    },
                    {
                        x: 0,
                        y: 0,
                        z: 1,
                    },
                    {
                        x: 0,
                        y: 0,
                        z: 0,
                    },
                ],
                flatHull: undefined,
                waveHeightField: {
                    type: ShapeType.HeightField,
                    heights: [
                        [
                            -0.004,
                            -0.004,
                            -0.004,
                        ],
                        [
                            -0.004,
                            0.996,
                            -0.004,
                        ],
                    ],
                    scale: {
                        x: 1,
                        y: 1,
                        z: 1,
                    },
                    heightRange: {
                        minimum: -256,
                        maximum: 256,
                    },
                },
                holes: [
                    {
                        row: 8,
                        column: 0,
                    },
                    {
                        row: 16,
                        column: 0,
                    },
                ],
            },
        );
    });

    it('rejects invalid builder inputs', async () => {
        const geometry = await PhysicsGeometry3d.create();
        const scale = {
            x: 1,
            y: 1,
            z: 1,
        };

        assert.throws(
            () => {
                return geometry.createCylinderHull({
                    height: 1,
                    radius: 1,
                    sideCount: 33,
                });
            },
            {
                matchMessage: 'sideCount must be a whole number from 3 to 32, got 33.',
            },
        );
        assert.throws(
            () => {
                return geometry.createConeHull({
                    height: 1,
                    bottomRadius: 0,
                    topRadius: 1,
                    sideCount: 4,
                });
            },
            {
                matchMessage: 'bottomRadius must be positive, got 0.',
            },
        );
        assert.throws(
            () => {
                return geometry.createConeHull({
                    height: 1,
                    bottomRadius: 1,
                    topRadius: 1,
                    sideCount: 3,
                });
            },
            {
                matchMessage: 'sideCount must be a whole number from 4 to 32, got 3.',
            },
        );
        assert.throws(() => geometry.createRockHull(-1), {
            matchMessage: 'radius must be positive, got -1.',
        });
        assert.throws(
            () => {
                return geometry.createGridMesh({
                    xCount: 1.5,
                    zCount: 1,
                    cellWidth: 1,
                });
            },
            {
                matchMessage: 'xCount must be a positive whole number, got 1.5.',
            },
        );
        assert.throws(
            () => {
                return geometry.createWaveMesh({
                    xCount: 1,
                    zCount: 1,
                    cellWidth: Number.NaN,
                    amplitude: 1,
                    rowFrequency: 1,
                    columnFrequency: 1,
                });
            },
            {
                matchMessage: 'cellWidth must be positive, got NaN.',
            },
        );
        assert.throws(
            () => {
                return geometry.createTorusMesh({
                    radialResolution: 3,
                    tubularResolution: 2,
                    radius: 1,
                    thickness: 0.5,
                });
            },
            {
                matchMessage: 'tubularResolution must be a whole number from 3',
            },
        );
        assert.throws(
            () => {
                return geometry.createHollowBoxMesh({
                    width: 1,
                    height: 0,
                    depth: 1,
                });
            },
            {
                matchMessage: 'height must be positive, got 0.',
            },
        );
        assert.throws(
            () => {
                return geometry.createPlatformMesh({
                    height: 1,
                    topWidth: -1,
                    bottomWidth: 1,
                });
            },
            {
                matchMessage: 'topWidth must be positive, got -1.',
            },
        );
        assert.throws(
            () => {
                return geometry.createGridHeightField({
                    rowCount: 1,
                    columnCount: 2,
                    scale,
                });
            },
            {
                matchMessage: 'rowCount must be a whole number from 2',
            },
        );
        assert.throws(
            () => {
                return geometry.createGridHeightField({
                    rowCount: 2,
                    columnCount: 2,
                    scale: {
                        ...scale,
                        y: 0,
                    },
                });
            },
            {
                matchMessage: 'scale.y must be positive, got 0.',
            },
        );
        assert.throws(
            () => {
                return geometry.computeBounds({
                    shape: {
                        type: ShapeType.Compound,
                        children: [],
                    },
                });
            },
            {
                matchMessage: 'A compound needs at least 1 child.',
            },
        );
        assert.throws(() => {
            return geometry.overlap({
                shapeA: geometryShapes.box,
                shapeB: {
                    type: ShapeType.Hull,
                    points: createArray(65, (index) => {
                        return {
                            x: Math.cos(index),
                            y: Math.sin(index),
                            z: index / 65,
                        };
                    }),
                },
            });
        });
    });
});
