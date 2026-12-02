import {BodyType} from '@antha/entity-core';
import {assert, assertWrap} from '@augment-vir/assert';
import {awaitedForEach, createArray, round, selectFrom} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {PhysicsWorld2d} from './physics-world.js';
import {ballDefinition, createWall, stepWorld, touchingFilter} from './physics-world.mock.js';
import {
    ShapeType,
    type CastShapeDefinition,
    type PhysicsShapeDefinition,
} from './shape-definitions.js';

describe('shape creation', () => {
    it('casts every cast shape type', async () => {
        const world = await PhysicsWorld2d.create();
        createWall(world);
        const casts: ReadonlyArray<
            Readonly<{
                shape: CastShapeDefinition;
                rotation?: number | undefined;
            }>
        > = [
            {
                shape: {
                    type: ShapeType.Circle,
                    radius: 1,
                },
            },
            {
                shape: {
                    type: ShapeType.Circle,
                    radius: 1,
                    offset: {
                        x: 1,
                        y: 0,
                    },
                },
            },
            {
                shape: {
                    type: ShapeType.Box,
                    width: 2,
                    height: 2,
                },
            },
            {
                shape: {
                    type: ShapeType.Box,
                    width: 4,
                    height: 2,
                },
                rotation: Math.PI / 2,
            },
            {
                shape: {
                    type: ShapeType.Box,
                    width: 2,
                    height: 2,
                    cornerRadius: 0.5,
                },
            },
            {
                shape: {
                    type: ShapeType.Capsule,
                    center1: {
                        x: -1,
                        y: 0,
                    },
                    center2: {
                        x: 1,
                        y: 0,
                    },
                    radius: 0.5,
                },
            },
            {
                shape: {
                    type: ShapeType.Segment,
                    point1: {
                        x: 0,
                        y: -1,
                    },
                    point2: {
                        x: 0,
                        y: 1,
                    },
                },
            },
            {
                shape: {
                    type: ShapeType.Polygon,
                    points: [
                        {
                            x: 1,
                            y: 0,
                        },
                        {
                            x: -1,
                            y: 1,
                        },
                        {
                            x: -1,
                            y: -1,
                        },
                    ],
                },
            },
            {
                shape: {
                    type: ShapeType.Polygon,
                    cornerRadius: 0.5,
                    points: [
                        {
                            x: 1,
                            y: 0,
                        },
                        {
                            x: -1,
                            y: 1,
                        },
                        {
                            x: -1,
                            y: -1,
                        },
                    ],
                },
            },
        ];

        assert.deepEquals(
            {
                fractions: casts.map(({shape, rotation}) => {
                    const hit = world.castShape({
                        shape,
                        rotation,
                        position: {
                            x: 0,
                            y: 0,
                        },
                        translation: {
                            x: 10,
                            y: 0,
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
                    },
                    translation: {
                        x: 10,
                        y: 0,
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
                    0.3,
                    0.3,
                    0.25,
                    0.4,
                    0.3,
                    0.25,
                ],
                filtered: undefined,
            },
        );
        world.destroy();
    });

    it('creates polygon shapes', async () => {
        const world = await PhysicsWorld2d.create();
        const triangle = world.createBody({
            definition: {
                type: BodyType.Dynamic,
                shapes: [
                    {
                        type: ShapeType.Polygon,
                        points: [
                            {
                                x: 0,
                                y: 0,
                            },
                            {
                                x: 2,
                                y: 0,
                            },
                            {
                                x: 0,
                                y: 2,
                            },
                        ],
                        offset: {
                            x: 1,
                            y: 0,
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
                                type: ShapeType.Polygon,
                                points: createArray(3, (index) => {
                                    return {
                                        x: index,
                                        y: index,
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
                matchMessage: 'Polygon points must not all lie on one line.',
            },
        );
        assert.deepEquals(
            {
                mass: round(triangle.getMass(), {
                    digits: 3,
                }),
                rayHit: world.castRay({
                    origin: {
                        x: 5,
                        y: 0.5,
                    },
                    translation: {
                        x: -10,
                        y: 0,
                    },
                })?.point,
            },
            {
                mass: 2,
                rayHit: {
                    x: 2.5,
                    y: 0.5,
                },
            },
        );
        world.destroy();
    });

    it('creates chain shapes', async () => {
        const world = await PhysicsWorld2d.create();
        world.setGravity({
            x: 0,
            y: 10,
        });
        const ball = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.Chain,
                        points: [
                            {
                                x: -5,
                                y: 0,
                            },
                            {
                                x: 5,
                                y: 0,
                            },
                        ],
                        offset: {
                            x: 0,
                            y: 2,
                        },
                    },
                    {
                        type: ShapeType.Chain,
                        isLoop: true,
                        points: [
                            {
                                x: 19,
                                y: -1,
                            },
                            {
                                x: 21,
                                y: -1,
                            },
                            {
                                x: 21,
                                y: 1,
                            },
                            {
                                x: 19,
                                y: 1,
                            },
                        ],
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 2,
            bodyState: {},
        });
        const results: ReturnType<PhysicsWorld2d['step']>[] = [];
        await awaitedForEach(
            createArray(120, () => undefined),
            () => {
                results.push(world.step(1 / 60));
            },
        );

        assert.deepEquals(
            {
                ballY: round(ball.getPosition().y, {
                    digits: 1,
                }),
                started: results.flatMap((result) => result.started).map((pair) => pair.toSorted()),
                loopHit: world.castRay({
                    origin: {
                        x: 15,
                        y: 0,
                    },
                    translation: {
                        x: 10,
                        y: 0,
                    },
                })?.point,
            },
            {
                ballY: 1,
                started: [
                    [
                        1,
                        2,
                    ],
                ],
                loopHit: {
                    x: 19,
                    y: 0,
                },
            },
        );
        world.destroy();
    });

    it('creates capsule, segment, and rounded shapes', async () => {
        const world = await PhysicsWorld2d.create();
        const masses = (
            [
                {
                    type: ShapeType.Capsule,
                    center1: {
                        x: -1,
                        y: 0,
                    },
                    center2: {
                        x: 1,
                        y: 0,
                    },
                    radius: 0.5,
                    offset: {
                        x: 0,
                        y: 1,
                    },
                },
                {
                    type: ShapeType.Capsule,
                    center1: {
                        x: 0,
                        y: -1,
                    },
                    center2: {
                        x: 0,
                        y: 1,
                    },
                    radius: 0.5,
                },
                {
                    type: ShapeType.Box,
                    width: 2,
                    height: 2,
                    cornerRadius: 0.5,
                },
                {
                    type: ShapeType.Polygon,
                    cornerRadius: 0.5,
                    points: [
                        {
                            x: 0,
                            y: 0,
                        },
                        {
                            x: 1,
                            y: 0,
                        },
                        {
                            x: 0,
                            y: 1,
                        },
                    ],
                },
            ] as const satisfies ReadonlyArray<PhysicsShapeDefinition>
        ).map((shape, index) => {
            return round(
                world
                    .createBody({
                        definition: {
                            type: BodyType.Dynamic,
                            shapes: [shape],
                        },
                        filter: touchingFilter,
                        entityId: index + 1,
                        bodyState: {
                            position: {
                                x: index * 10,
                                y: 0,
                            },
                        },
                    })
                    .getMass(),
                {
                    digits: 2,
                },
            );
        });
        world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.Segment,
                        point1: {
                            x: -1,
                            y: 0,
                        },
                        point2: {
                            x: 1,
                            y: 0,
                        },
                        offset: {
                            x: 0,
                            y: 20,
                        },
                    },
                    {
                        type: ShapeType.Segment,
                        point1: {
                            x: -1,
                            y: 0,
                        },
                        point2: {
                            x: 1,
                            y: 0,
                        },
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 9,
            bodyState: {},
        });

        assert.deepEquals(
            {
                masses,
                segmentHit: selectFrom(
                    assertWrap.isDefined(
                        world.castRay({
                            origin: {
                                x: 0,
                                y: 15,
                            },
                            translation: {
                                x: 0,
                                y: 10,
                            },
                        }),
                    ),
                    {
                        entityId: true,
                        point: true,
                    },
                ),
            },
            {
                masses: [
                    /** A 2 by 1 rectangle plus two half circles of radius 0.5. */
                    round(2 + Math.PI / 4, {
                        digits: 2,
                    }),
                    round(2 + Math.PI / 4, {
                        digits: 2,
                    }),
                    /**
                     * Box2D approximates the mass of rounded boxes and polygons by pushing their
                     * corners outward.
                     */
                    3.99,
                    2.29,
                ],
                segmentHit: {
                    entityId: 9,
                    point: {
                        x: 0,
                        y: 20,
                    },
                },
            },
        );
        world.destroy();
    });

    it('gives chain segments their own materials', async () => {
        const world = await PhysicsWorld2d.create();
        world.setGravity({
            x: 0,
            y: -10,
        });
        const chainShape = {
            type: ShapeType.Chain,
            /** Right to left, since chains only collide on their right side. */
            points: [
                {
                    x: 10,
                    y: 0,
                },
                {
                    x: 0,
                    y: 0,
                },
                {
                    x: -10,
                    y: 0,
                },
            ],
            material: {
                restitution: 1,
            },
            segmentMaterials: [
                {
                    restitution: 0,
                },
                {},
            ],
        } as const satisfies PhysicsShapeDefinition;
        const floors = [
            {},
            {
                restitution: 0,
            },
        ].map((material, index) => {
            return world.createBody({
                definition: {
                    type: BodyType.Static,
                    shapes: [chainShape],
                },
                filter: touchingFilter,
                entityId: index + 1,
                bodyState: {
                    position: {
                        x: 0,
                        y: index * 50,
                    },
                    material,
                },
            });
        });
        const balls = floors.flatMap((floor, floorIndex) => {
            return [
                -5,
                5,
            ].map((x, index) => {
                return world.createBody({
                    definition: ballDefinition,
                    filter: touchingFilter,
                    entityId: 10 + floorIndex * 2 + index,
                    bodyState: {
                        position: {
                            x,
                            y: floorIndex * 50 + 3,
                        },
                    },
                });
            });
        });
        stepWorld(world, 45);

        assert.deepEquals(
            balls.map((ball) => ball.getVelocity().y > 1),
            [
                true,
                false,
                false,
                false,
            ],
        );
        world.destroy();
    });
});
