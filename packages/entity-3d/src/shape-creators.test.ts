import {BodyType} from '@antha/entity-core';
import {assert} from '@augment-vir/assert';
import {createArray, round, selectFrom, type PartialWithUndefined} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {type Quaternion} from './body-state.js';
import {PhysicsWorld3d} from './physics-world.js';
import {
    ballDefinition,
    createWall,
    downwardGravity,
    roundCoords,
    startContactsWithWall,
    stepAndFindBounces,
    touchingFilter,
} from './physics-world.mock.js';
import {
    ShapeType,
    type CastShapeDefinition,
    type CompoundChildDefinition,
    type PhysicsShapeDefinition,
} from './shape-definitions.js';

describe('shape creation', () => {
    it('places shapes at their offset', async () => {
        assert.deepEquals(
            {
                centered: await startContactsWithWall({}),
                offset: await startContactsWithWall({
                    ballDefinitionOverride: {
                        type: BodyType.Dynamic,
                        shapes: [
                            {
                                type: ShapeType.Sphere,
                                radius: 1,
                                offset: {
                                    x: -3,
                                    y: 0,
                                    z: 0,
                                },
                            },
                        ],
                    },
                }),
            },
            {
                centered: 1,
                offset: 0,
            },
        );
    });

    it('casts every cast shape type', async () => {
        const world = await PhysicsWorld3d.create();
        createWall(world);
        const shapes: ReadonlyArray<
            Readonly<
                {
                    shape: CastShapeDefinition;
                } & PartialWithUndefined<{
                    rotation: Quaternion;
                }>
            >
        > = [
            {
                shape: {
                    type: ShapeType.Sphere,
                    radius: 1,
                },
            },
            {
                shape: {
                    type: ShapeType.Sphere,
                    radius: 1,
                    offset: {
                        x: 1,
                        y: 0,
                        z: 0,
                    },
                },
            },
            {
                shape: {
                    type: ShapeType.Box,
                    width: 2,
                    height: 2,
                    depth: 2,
                },
            },
            {
                shape: {
                    type: ShapeType.Capsule,
                    radius: 1,
                    height: 4,
                },
                /** A quarter turn around z lays the capsule along x. */
                rotation: {
                    x: 0,
                    y: 0,
                    z: Math.SQRT1_2,
                    w: Math.SQRT1_2,
                },
            },
            {
                shape: {
                    type: ShapeType.Hull,
                    points: [
                        {
                            x: 1,
                            y: 0,
                            z: 0,
                        },
                        {
                            x: -1,
                            y: 1,
                            z: 0,
                        },
                        {
                            x: -1,
                            y: -1,
                            z: 1,
                        },
                        {
                            x: -1,
                            y: -1,
                            z: -1,
                        },
                    ],
                },
            },
        ];

        assert.deepEquals(
            {
                fractions: shapes.map(({shape, rotation}) => {
                    const hit = world.castShape({
                        shape,
                        rotation,
                        position: {
                            x: 0,
                            y: 0,
                            z: 0,
                        },
                        translation: {
                            x: 10,
                            y: 0,
                            z: 0,
                        },
                    });
                    return (
                        hit &&
                        round(hit.fraction, {
                            digits: 2,
                        })
                    );
                }),
                filtered: world.castShape({
                    shape: ballDefinition.shapes[0],
                    position: {
                        x: 0,
                        y: 0,
                        z: 0,
                    },
                    translation: {
                        x: 10,
                        y: 0,
                        z: 0,
                    },
                    filter: {
                        category: 2n,
                        mask: 1n,
                    },
                }),
            },
            {
                fractions: [
                    0.3,
                    0.2,
                    0.3,
                    0.2,
                    0.3,
                ],
                filtered: undefined,
            },
        );
        assert.throws(
            () => {
                return world.castShape({
                    shape: {
                        type: ShapeType.Hull,
                        points: createArray(65, (index) => {
                            return {
                                x: Math.cos(index),
                                y: Math.sin(index),
                                z: index / 65,
                            };
                        }),
                    },
                    position: {
                        x: 0,
                        y: 0,
                        z: 0,
                    },
                    translation: {
                        x: 1,
                        y: 0,
                        z: 0,
                    },
                });
            },
            {
                matchMessage: 'A cast shape can have at most 64 points, got 65.',
            },
        );
        world.destroy();
    });

    it('creates hull shapes', async () => {
        const world = await PhysicsWorld3d.create();
        const cube = world.createBody({
            definition: {
                type: BodyType.Dynamic,
                shapes: [
                    {
                        type: ShapeType.Hull,
                        points: createArray(8, (corner) => {
                            return {
                                x: corner % 2 ? 1 : -1,
                                y: Math.floor(corner / 2) % 2 ? 1 : -1,
                                z: corner < 4 ? 1 : -1,
                            };
                        }),
                        offset: {
                            x: 1,
                            y: 0,
                            z: 0,
                        },
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });

        assert.throws(
            () => {
                return world.createBody({
                    definition: {
                        type: BodyType.Dynamic,
                        shapes: [
                            {
                                type: ShapeType.Hull,
                                points: createArray(4, (index) => {
                                    return {
                                        x: index,
                                        y: index % 2,
                                        z: 0,
                                    };
                                }),
                            },
                        ],
                    },
                    filter: touchingFilter,
                    entityId: 2,
                    bodyState: {},
                });
            },
            {
                matchMessage: 'Hull points must not all lie on one plane.',
            },
        );
        assert.deepEquals(
            {
                mass: Math.round(cube.getMass()),
                rayHit: world.castRay({
                    origin: {
                        x: 5,
                        y: 0,
                        z: 0,
                    },
                    translation: {
                        x: -10,
                        y: 0,
                        z: 0,
                    },
                })?.entityId,
            },
            {
                mass: 8000,
                rayHit: 1,
            },
        );
        world.destroy();
    });

    it('creates static mesh and height field shapes', async () => {
        const world = await PhysicsWorld3d.create();
        const floor = world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.Mesh,
                        vertices: [
                            {
                                x: -1,
                                y: 0,
                                z: -1,
                            },
                            {
                                x: 1,
                                y: 0,
                                z: -1,
                            },
                            {
                                x: 1,
                                y: 0,
                                z: 1,
                            },
                            {
                                x: -1,
                                y: 0,
                                z: 1,
                            },
                        ],
                        triangles: [
                            [
                                0,
                                2,
                                1,
                            ],
                            [
                                0,
                                3,
                                2,
                            ],
                        ],
                        offset: {
                            x: 0,
                            y: -1,
                            z: 0,
                        },
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.HeightField,
                        heights: [
                            [
                                0,
                                0,
                                0,
                                0,
                            ],
                            [
                                0,
                                0,
                                4,
                                0,
                            ],
                            [
                                0,
                                0,
                                0,
                                0,
                            ],
                        ],
                        scale: {
                            x: 1,
                            y: 0.5,
                            z: 2,
                        },
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 2,
            bodyState: {
                position: {
                    x: 10,
                    y: 0,
                    z: 0,
                },
            },
        });
        function castDown({
            x,
            z,
        }: Readonly<{
            x: number;
            z: number;
        }>) {
            const hit = world.castRay({
                origin: {
                    x,
                    y: 10,
                    z,
                },
                translation: {
                    x: 0,
                    y: -20,
                    z: 0,
                },
            });
            return (
                hit && {
                    entityId: hit.entityId,
                    point: roundCoords(hit.point),
                    normal: roundCoords(hit.normal),
                }
            );
        }
        const heightFieldPoints = [
            castDown({
                x: 12,
                z: 2,
            }),
            castDown({
                x: 10.5,
                z: 0.5,
            }),
        ].map((hit) => hit?.point);
        const meshHit = castDown({
            x: 0,
            z: 0,
        });
        world.destroyBody(floor);

        assert.deepEquals(
            {
                meshHit,
                heightFieldPoints,
                afterDestroy: castDown({
                    x: 0,
                    z: 0,
                }),
            },
            {
                meshHit: {
                    entityId: 1,
                    point: {
                        x: 0,
                        y: -1,
                        z: 0,
                    },
                    normal: {
                        x: 0,
                        y: 1,
                        z: 0,
                    },
                },
                heightFieldPoints: [
                    {
                        x: 12,
                        y: 2,
                        z: 2,
                    },
                    {
                        x: 10.5,
                        y: 0,
                        z: 0.5,
                    },
                ],
                afterDestroy: undefined,
            },
        );
        world.destroy();
    });

    it('gives mesh triangles and height field cells their own materials', async () => {
        const world = await PhysicsWorld3d.create();
        world.setGravity(downwardGravity);
        const bouncy = {
            restitution: 1,
        };
        const meshShape = {
            type: ShapeType.Mesh,
            vertices: [
                {
                    x: -5,
                    y: 0,
                    z: -5,
                },
                {
                    x: 5,
                    y: 0,
                    z: -5,
                },
                {
                    x: 5,
                    y: 0,
                    z: 5,
                },
                {
                    x: -5,
                    y: 0,
                    z: 5,
                },
            ],
            /** The first triangle covers the corner at x = 5, z = -5. */
            triangles: [
                [
                    0,
                    2,
                    1,
                ],
                [
                    0,
                    3,
                    2,
                ],
            ],
            triangleMaterials: [
                bouncy,
                {},
            ],
            weldTolerance: 0.01,
            useMedianSplit: true,
        } as const satisfies PhysicsShapeDefinition;
        const heightFieldShape = {
            type: ShapeType.HeightField,
            heights: createArray(3, () => {
                return [
                    0,
                    0,
                    0,
                ];
            }),
            scale: {
                x: 5,
                y: 1,
                z: 5,
            },
            heightRange: {
                minimum: -1,
                maximum: 1,
            },
            cellMaterials: [
                [
                    bouncy,
                    {},
                ],
                [
                    {},
                    {},
                ],
            ],
            holes: [
                {
                    row: 1,
                    column: 1,
                },
            ],
        } as const satisfies PhysicsShapeDefinition;
        /** Ball positions relative to each floor's position. */
        const floors = [
            {
                shape: {
                    ...selectFrom(heightFieldShape, {
                        type: true,
                        heights: true,
                        scale: true,
                    }),
                    holes: [
                        {
                            row: 0,
                            column: 0,
                        },
                    ],
                },
                ballPositions: [
                    {
                        x: 2.5,
                        z: 2.5,
                    },
                    {
                        x: 7.5,
                        z: 2.5,
                    },
                ],
            },
            {
                shape: meshShape,
                ballPositions: [
                    {
                        x: 2.5,
                        z: -2.5,
                    },
                    {
                        x: -2.5,
                        z: 2.5,
                    },
                ],
            },
            {
                shape: heightFieldShape,
                ballPositions: [
                    {
                        x: 2.5,
                        z: 2.5,
                    },
                    {
                        x: 7.5,
                        z: 2.5,
                    },
                    {
                        x: 7.5,
                        z: 7.5,
                    },
                ],
            },
        ];
        const setMaterialFloors = [
            undefined,
            {
                restitution: 0,
            },
        ] as const;
        const balls = setMaterialFloors.flatMap((runtimeMaterial, copyIndex) => {
            return floors.flatMap(({shape, ballPositions}, floorIndex) => {
                const position = {
                    x: floorIndex * 30 - 30,
                    y: 0,
                    z: copyIndex * 30,
                };
                const floor = world.createBody({
                    definition: {
                        type: BodyType.Static,
                        shapes: [shape],
                    },
                    filter: touchingFilter,
                    entityId: 1,
                    bodyState: {
                        position,
                    },
                });
                if (runtimeMaterial) {
                    floor.setMaterial(runtimeMaterial);
                }
                return ballPositions.map((ballPosition) => {
                    return world.createBody({
                        definition: ballDefinition,
                        filter: touchingFilter,
                        entityId: 2,
                        bodyState: {
                            position: {
                                x: position.x + ballPosition.x,
                                y: 3,
                                z: position.z + ballPosition.z,
                            },
                        },
                    });
                });
            });
        });
        const bounced = stepAndFindBounces(world, balls);

        assert.deepEquals(
            balls.map((ball, index) => {
                return ball.getPosition().y < 0 ? 'fell' : bounced[index];
            }),
            [
                'fell',
                false,
                true,
                false,
                true,
                false,
                'fell',
                'fell',
                false,
                false,
                false,
                false,
                false,
                'fell',
            ],
        );
        world.destroy();
    });

    it('turns height fields upside down', async () => {
        const world = await PhysicsWorld3d.create();
        const hits = [
            false,
            true,
        ].map((isUpsideDown, index) => {
            const z = index * 10;
            world.createBody({
                definition: {
                    type: BodyType.Static,
                    shapes: [
                        {
                            type: ShapeType.HeightField,
                            heights: [
                                [
                                    0,
                                    0,
                                ],
                                [
                                    0,
                                    1,
                                ],
                            ],
                            scale: {
                                x: 4,
                                y: 1,
                                z: 4,
                            },
                            isUpsideDown,
                        },
                    ],
                },
                filter: touchingFilter,
                entityId: 1,
                bodyState: {
                    position: {
                        x: 0,
                        y: 0,
                        z,
                    },
                },
            });
            return [
                10,
                -10,
            ].map((y) => {
                const hit = world.castRay({
                    origin: {
                        x: 3,
                        y,
                        z: z + 3,
                    },
                    translation: {
                        x: 0,
                        y: -2 * y,
                        z: 0,
                    },
                });
                return (
                    hit && {
                        y: round(hit.point.y, {
                            digits: 3,
                        }),
                        normal: roundCoords(hit.normal),
                    }
                );
            });
        });

        assert.deepEquals(hits, [
            [
                {
                    y: 0.5,
                    normal: {
                        x: -0.236,
                        y: 0.943,
                        z: -0.236,
                    },
                },
                undefined,
            ],
            [
                undefined,
                {
                    y: 0.5,
                    normal: {
                        x: 0.236,
                        y: -0.943,
                        z: 0.236,
                    },
                },
            ],
        ]);
        world.destroy();
    });

    it('rotates shapes and compound children around their offsets', async () => {
        const world = await PhysicsWorld3d.create();
        world.setGravity(downwardGravity);
        const rotatedShapes = [
            {
                type: ShapeType.Sphere,
                radius: 1,
            },
            {
                type: ShapeType.Box,
                width: 2,
                height: 2,
                depth: 2,
                offset: {
                    x: 5,
                    y: 0,
                    z: 0,
                },
                /** A quarter of a half turn around y. */
                rotation: {
                    x: 0,
                    y: 0.382683,
                    z: 0,
                    w: 0.92388,
                },
            },
            {
                type: ShapeType.Capsule,
                radius: 0.5,
                height: 4,
                offset: {
                    x: 10,
                    y: 0,
                    z: 0,
                },
                /** A quarter turn around z, so it lies along x. */
                rotation: {
                    x: 0,
                    y: 0,
                    z: 0.707107,
                    w: 0.707107,
                },
            },
            {
                type: ShapeType.Hull,
                points: [
                    {
                        x: 0,
                        y: 0,
                        z: 0,
                    },
                    {
                        x: 1,
                        y: 0,
                        z: 0,
                    },
                    {
                        x: 0,
                        y: 1,
                        z: 0,
                    },
                    {
                        x: 0,
                        y: 0,
                        z: 1,
                    },
                ],
                offset: {
                    x: 15,
                    y: 0,
                    z: 0,
                },
                /** A half turn around x, so it points down. */
                rotation: {
                    x: 1,
                    y: 0,
                    z: 0,
                    w: 0,
                },
            },
        ] as const satisfies ReadonlyArray<PhysicsShapeDefinition & CompoundChildDefinition>;
        const meshChild = {
            type: ShapeType.Mesh,
            offset: {
                x: 20,
                y: -1,
                z: 0,
            },
            vertices: [
                {
                    x: -2,
                    y: 0,
                    z: -2,
                },
                {
                    x: 2,
                    y: 0,
                    z: -2,
                },
                {
                    x: 2,
                    y: 0,
                    z: 2,
                },
                {
                    x: -2,
                    y: 0,
                    z: 2,
                },
            ],
            triangles: [
                [
                    0,
                    2,
                    1,
                ],
                [
                    0,
                    3,
                    2,
                ],
            ],
        } as const satisfies CompoundChildDefinition;
        world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: rotatedShapes,
            },
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        const compound = world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.Compound,
                        material: {
                            restitution: 1,
                        },
                        children: [
                            {
                                ...rotatedShapes[0],
                                material: {
                                    friction: 0.5,
                                    rollingResistance: 0.1,
                                    tangentVelocity: {
                                        x: 0,
                                        y: 0,
                                        z: 0,
                                    },
                                },
                            },
                            ...rotatedShapes.slice(1),
                            {
                                ...meshChild,
                                triangleMaterials: [
                                    {
                                        restitution: 0,
                                    },
                                    {},
                                ],
                            },
                            {
                                ...meshChild,
                                offset: {
                                    ...meshChild.offset,
                                    x: 25,
                                },
                                material: {
                                    restitution: 0,
                                },
                            },
                        ],
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 2,
            bodyState: {
                position: {
                    x: 0,
                    y: 0,
                    z: 20,
                },
            },
        });
        /** Each only hits its shape when the shape is rotated. */
        const castPoints = [
            {
                x: 0,
                z: 0,
            },
            {
                x: 6.1,
                z: 0,
            },
            {
                x: 11.5,
                z: 0,
            },
            {
                x: 15.2,
                z: -0.2,
            },
            {
                x: 20,
                z: 0,
            },
            {
                x: 25,
                z: 0,
            },
        ];
        function castHeights(z: number) {
            return castPoints.map((castPoint) => {
                const hit = world.castRay({
                    origin: {
                        x: castPoint.x,
                        y: 10,
                        z: z + castPoint.z,
                    },
                    translation: {
                        x: 0,
                        y: -20,
                        z: 0,
                    },
                });
                return (
                    hit &&
                    round(hit.point.y, {
                        digits: 3,
                    }) + 0
                );
            });
        }
        const heights = [
            castHeights(0),
            castHeights(20),
        ];
        function dropBalls() {
            return [
                5,
                21,
                19,
                25,
            ].map((x, index) => {
                return world.createBody({
                    definition: ballDefinition,
                    filter: touchingFilter,
                    entityId: 3,
                    bodyState: {
                        position: {
                            x,
                            y: 3,
                            z: 20 + (index === 1 ? -1 : index === 2 ? 1 : 0),
                        },
                    },
                });
            });
        }
        const bouncedBalls = dropBalls();
        const bounced = stepAndFindBounces(world, bouncedBalls);
        bouncedBalls.forEach((ball) => world.destroyBody(ball));
        compound.setMaterial({
            restitution: 0,
        });
        const settled = stepAndFindBounces(world, dropBalls());

        assert.deepEquals(
            {
                heights,
                bounced,
                settled,
                compoundMaterial: compound.getMaterial(),
            },
            {
                heights: [
                    [
                        1,
                        1,
                        0.5,
                        0,
                        undefined,
                        undefined,
                    ],
                    [
                        1,
                        1,
                        0.5,
                        0,
                        -1,
                        -1,
                    ],
                ],
                bounced: [
                    true,
                    false,
                    true,
                    false,
                ],
                settled: [
                    false,
                    false,
                    false,
                    false,
                ],
                compoundMaterial: {
                    restitution: 0,
                },
            },
        );
        world.destroy();
    });
});
