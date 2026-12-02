import {BodyType} from '@antha/entity-core';
import {assert, assertWrap} from '@augment-vir/assert';
import {
    createArray,
    mapObjectValues,
    removeDuplicates,
    round,
    selectFrom,
} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {geometryShapes} from './physics-geometry.mock.js';
import {PhysicsWorld3d} from './physics-world.js';
import {
    ballDefinition,
    createWall,
    downwardGravity,
    roundCoords,
    stepWorld,
    touchingFilter,
} from './physics-world.mock.js';
import {ShapeType, type PhysicsShapeDefinition} from './shape-definitions.js';
import {type WorldHooks3d} from './world-settings.js';

describe(PhysicsWorld3d.name, () => {
    it('throws when used after being destroyed', async () => {
        const world = await PhysicsWorld3d.create();
        world.destroy();

        world.destroy();

        assert.throws(() => world.step(1), {
            matchMessage: 'The physics world has been destroyed.',
        });
    });

    it('applies gravity changes between steps', async () => {
        const world = await PhysicsWorld3d.create();
        world.setGravity({
            x: 1,
            y: 0,
            z: 0,
        });
        const ball = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        world.step(1);
        const afterFirstStep = ball.getVelocity();
        world.setGravity({
            x: 0,
            y: 0,
            z: -2,
        });
        world.step(1);

        assert.deepEquals(
            {
                afterFirstStep,
                afterSecondStep: ball.getVelocity(),
                gravity: world.getGravity(),
            },
            {
                afterFirstStep: {
                    x: 1,
                    y: 0,
                    z: 0,
                },
                afterSecondStep: {
                    x: 1,
                    y: 0,
                    z: -2,
                },
                gravity: {
                    x: 0,
                    y: 0,
                    z: -2,
                },
            },
        );
        world.destroy();
    });

    it('creates bodies with every body type, shape type, and setting', async () => {
        const world = await PhysicsWorld3d.create();
        const bodies = [
            BodyType.Static,
            BodyType.Kinematic,
            BodyType.Dynamic,
        ].map((type, index) => {
            return world.createBody({
                definition: {
                    type,
                    motionLocks: {
                        angularX: true,
                    },
                    gravityScale: 2,
                    isBullet: true,
                    enableHitEvents: true,
                    linearDamping: 1,
                    angularDamping: 1,
                    shapes: [
                        {
                            type: ShapeType.Sphere,
                            radius: 1,
                            offset: {
                                x: 1,
                                y: 0,
                                z: 0,
                            },
                            material: {
                                density: 2,
                                friction: 0.1,
                                restitution: 0.5,
                            },
                        },
                        {
                            type: ShapeType.Box,
                            width: 2,
                            height: 4,
                            depth: 1,
                            material: {
                                density: 1,
                            },
                        },
                        {
                            type: ShapeType.Box,
                            width: 1,
                            height: 1,
                            depth: 1,
                            offset: {
                                x: 0,
                                y: 5,
                                z: 0,
                            },
                            material: {
                                density: 1,
                            },
                        },
                        {
                            type: ShapeType.Capsule,
                            radius: 1,
                            height: 4,
                            offset: {
                                x: 0,
                                y: 0,
                                z: 5,
                            },
                            material: {
                                density: 1,
                            },
                        },
                    ],
                },
                filter: {
                    category: 1n << 63n,
                    mask: 0n,
                },
                entityId: index + 1,
                bodyState: {
                    position: {
                        x: index * 10,
                        y: 0,
                        z: 0,
                    },
                },
            });
        });

        assert.deepEquals(
            bodies.map((body) => Math.round(body.getMass())),
            [
                0,
                0,
                /**
                 * A density 2 sphere of radius 1, a 2 by 4 by 1 box, a 1 by 1 by 1 box, and a
                 * capsule of radius 1 with a cylinder 2 long between its ends.
                 */
                Math.round(2 * ((4 / 3) * Math.PI) + 8 + 1 + (Math.PI * 2 + (4 / 3) * Math.PI)),
            ],
        );
        world.destroy();
    });

    it('reads contact normals pointing toward each body', async () => {
        const world = await PhysicsWorld3d.create();
        const ball = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        const wall = world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.Box,
                        width: 1,
                        height: 10,
                        depth: 10,
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 2,
            bodyState: {
                position: {
                    x: 1.25,
                    y: 0,
                    z: 0,
                },
            },
        });
        const contactsBeforeStep = ball.getContacts();
        world.step(1 / 60);
        const [
            ballContact,
        ] = ball.getContacts();
        const [
            wallContact,
        ] = wall.getContacts();

        assert.deepEquals(
            {
                contactsBeforeStep,
                ballNormal: roundCoords(
                    ballContact?.normal || {
                        x: 0,
                        y: 0,
                        z: 0,
                    },
                ),
                wallNormal: roundCoords(
                    wallContact?.normal || {
                        x: 0,
                        y: 0,
                        z: 0,
                    },
                ),
                isOverlapping: (ballContact?.separation ?? 0) < 0,
                otherBodyTypes: [
                    ballContact?.otherBodyType,
                    wallContact?.otherBodyType,
                ],
            },
            {
                contactsBeforeStep: [],
                ballNormal: {
                    x: -1,
                    y: 0,
                    z: 0,
                },
                wallNormal: {
                    x: 1,
                    y: 0,
                    z: 0,
                },
                isOverlapping: true,
                otherBodyTypes: [
                    BodyType.Static,
                    BodyType.Dynamic,
                ],
            },
        );
        world.destroy();
    });

    it('reports contacts between entity ids', async () => {
        const world = await PhysicsWorld3d.create();
        world.createBody({
            definition: {
                type: BodyType.Dynamic,
                shapes: [
                    {
                        type: ShapeType.Sphere,
                        radius: 1,
                        material: {
                            restitution: 1,
                        },
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 7,
            bodyState: {
                velocity: {
                    x: 10,
                    y: 0,
                    z: 0,
                },
            },
        });
        world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.Box,
                        width: 1,
                        height: 10,
                        depth: 10,
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 9,
            bodyState: {
                position: {
                    x: 3,
                    y: 0,
                    z: 0,
                },
            },
        });
        const results = createArray(60, () => world.step(1 / 60));

        assert.deepEquals(
            {
                started: results.flatMap((result) => result.started).map((pair) => pair.toSorted()),
                ended: results.flatMap((result) => result.ended).map((pair) => pair.toSorted()),
            },
            {
                started: [
                    [
                        7,
                        9,
                    ],
                ],
                ended: [
                    [
                        7,
                        9,
                    ],
                ],
            },
        );
        world.destroy();
    });

    it('reports hits faster than the threshold, as each entity sees them', async () => {
        async function collectHits(threshold: number | undefined) {
            const world = await PhysicsWorld3d.create();
            if (threshold != undefined) {
                world.setHitEventThreshold(threshold);
            }
            world.createBody({
                definition: {
                    ...ballDefinition,
                    enableHitEvents: true,
                },
                filter: touchingFilter,
                entityId: 1,
                bodyState: {
                    velocity: {
                        x: 10,
                        y: 0,
                        z: 0,
                    },
                },
            });
            createWall(world);
            const hits = createArray(60, () => world.step(1 / 60)).flatMap((events) => {
                return events.hits;
            });
            const hitEventThreshold = world.getHitEventThreshold();
            world.reset();
            world.destroy();
            return {
                hitEventThreshold,
                hits: hits
                    .toSorted((first, second) => first.entityId - second.entityId)
                    .map((hit) => {
                        return {
                            ...hit,
                            hit: {
                                point: mapObjectValues(hit.hit.point, (axis, value) => {
                                    return Math.round(value);
                                }),
                                normal: roundCoords(hit.hit.normal),
                                approachSpeed: Math.round(hit.hit.approachSpeed),
                            },
                        };
                    }),
            };
        }

        assert.deepEquals(
            {
                defaultThreshold: await collectHits(undefined),
                highThreshold: await collectHits(100),
            },
            {
                defaultThreshold: {
                    hitEventThreshold: 1,
                    hits: [
                        {
                            entityId: 1,
                            otherEntityId: 3,
                            hit: {
                                point: {
                                    x: 4,
                                    y: 0,
                                    z: 0,
                                },
                                normal: {
                                    x: -1,
                                    y: 0,
                                    z: 0,
                                },
                                approachSpeed: 10,
                            },
                        },
                        {
                            entityId: 3,
                            otherEntityId: 1,
                            hit: {
                                point: {
                                    x: 4,
                                    y: 0,
                                    z: 0,
                                },
                                normal: {
                                    x: 1,
                                    y: 0,
                                    z: 0,
                                },
                                approachSpeed: 10,
                            },
                        },
                    ],
                },
                highThreshold: {
                    hitEventThreshold: 100,
                    hits: [],
                },
            },
        );
    });

    it('reports entities entering and leaving sensors', async () => {
        const world = await PhysicsWorld3d.create();
        world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.Box,
                        width: 2,
                        height: 2,
                        depth: 2,
                        isSensor: true,
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 5,
            bodyState: {
                position: {
                    x: 5,
                    y: 0,
                    z: 0,
                },
            },
        });
        const passing = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {
                velocity: {
                    x: 10,
                    y: 0,
                    z: 0,
                },
            },
        });
        const destroyed = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 2,
            bodyState: {
                position: {
                    x: 5,
                    y: 0,
                    z: 0,
                },
            },
        });
        const firstStep = world.step(1 / 60);
        world.destroyBody(destroyed);
        const steps = [
            firstStep,
            ...createArray(119, () => world.step(1 / 60)),
        ];

        assert.deepEquals(
            {
                started: steps.flatMap((step) => step.sensorStarted),
                ended: steps.flatMap((step) => step.sensorEnded),
                contacts: steps.flatMap((step) => step.started),
                passedThrough: passing.getPosition().x > 10,
            },
            {
                started: [
                    [
                        5,
                        2,
                    ],
                    [
                        5,
                        1,
                    ],
                ],
                ended: [
                    [
                        5,
                        1,
                    ],
                ],
                contacts: [],
                passedThrough: true,
            },
        );
        world.destroy();
    });

    it('finds overlapping entities once each', async () => {
        const world = await PhysicsWorld3d.create();
        world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.Sphere,
                        radius: 1,
                    },
                    {
                        type: ShapeType.Sphere,
                        radius: 1,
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
        createWall(world);
        world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.Sphere,
                        radius: 1,
                        isSensor: true,
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 4,
            bodyState: {},
        });
        world.createBody({
            definition: ballDefinition,
            filter: {
                category: 2n,
                mask: 2n,
            },
            entityId: 5,
            bodyState: {},
        });
        const everything = {
            lowerBound: {
                x: -10,
                y: -10,
                z: -10,
            },
            upperBound: {
                x: 10,
                y: 10,
                z: 10,
            },
        };

        assert.deepEquals(
            {
                everything: world.overlapBox(everything).toSorted(),
                filtered: world
                    .overlapBox({
                        ...everything,
                        filter: touchingFilter,
                    })
                    .toSorted(),
                nearOrigin: world
                    .overlapShape({
                        shape: {
                            type: ShapeType.Box,
                            width: 1,
                            height: 1,
                            depth: 1,
                        },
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
                    })
                    .toSorted(),
                nearWall: world.overlapShape({
                    shape: {
                        type: ShapeType.Sphere,
                        radius: 0.5,
                    },
                    position: {
                        x: 3.75,
                        y: 0,
                        z: 0,
                    },
                    filter: touchingFilter,
                }),
                nothing: world.overlapShape({
                    shape: {
                        type: ShapeType.Sphere,
                        radius: 0.5,
                    },
                    position: {
                        x: 0,
                        y: 50,
                        z: 0,
                    },
                }),
            },
            {
                everything: [
                    1,
                    3,
                    4,
                    5,
                ],
                filtered: [
                    1,
                    3,
                    4,
                ],
                nearOrigin: [
                    1,
                    4,
                    5,
                ],
                nearWall: [
                    3,
                ],
                nothing: [],
            },
        );
        world.destroy();
    });

    it('skips end contacts of destroyed bodies', async () => {
        const world = await PhysicsWorld3d.create();
        const first = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 2,
            bodyState: {
                position: {
                    x: 1,
                    y: 0,
                    z: 0,
                },
            },
        });
        const firstStep = world.step(1 / 60);
        world.destroyBody(first);
        world.destroyBody(first);
        const secondStep = world.step(1 / 60);

        assert.deepEquals(
            {
                firstStarted: firstStep.started.map((pair) => pair.toSorted()),
                secondEnded: secondStep.ended,
            },
            {
                firstStarted: [
                    [
                        1,
                        2,
                    ],
                ],
                secondEnded: [],
            },
        );
        world.destroy();
    });

    it('removes every body on reset', async () => {
        const world = await PhysicsWorld3d.create();
        world.setGravity({
            x: 0,
            y: -1,
            z: 0,
        });
        const ball = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        world.reset();
        world.destroyBody(ball);
        const freshBall = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        world.step(1);

        assert.deepEquals(freshBall.getVelocity(), {
            x: 0,
            y: -1,
            z: 0,
        });
        world.destroy();
    });

    it('casts rays at the closest matching shape', async () => {
        const world = await PhysicsWorld3d.create();
        createWall(world);
        const ray = {
            origin: {
                x: 0,
                y: 0,
                z: 0,
            },
            translation: {
                x: 10,
                y: 0,
                z: 0,
            },
        };
        const hit = world.castRay(ray);

        assert.deepEquals(
            {
                hit: hit && {
                    ...hit,
                    point: roundCoords(hit.point),
                    normal: roundCoords(hit.normal),
                    fraction: round(hit.fraction, {
                        digits: 3,
                    }),
                },
                filtered: world.castRay({
                    ...ray,
                    filter: {
                        category: 1n,
                        mask: 2n,
                    },
                }),
                missed: world.castRay({
                    ...ray,
                    translation: {
                        x: 0,
                        y: 10,
                        z: 0,
                    },
                }),
            },
            {
                hit: {
                    entityId: 3,
                    point: {
                        x: 4,
                        y: 0,
                        z: 0,
                    },
                    normal: {
                        x: -1,
                        y: 0,
                        z: 0,
                    },
                    fraction: 0.4,
                },
                filtered: undefined,
                missed: undefined,
            },
        );
        world.destroy();
    });

    it('pushes bodies away from explosions', async () => {
        const world = await PhysicsWorld3d.create();
        const [
            near,
            far,
            masked,
        ] = [
            {
                position: {
                    x: 2,
                    y: 0,
                    z: 0,
                },
                category: 1n,
            },
            {
                position: {
                    x: 20,
                    y: 0,
                    z: 0,
                },
                category: 1n,
            },
            {
                position: {
                    x: 0,
                    y: 2,
                    z: 0,
                },
                category: 2n,
            },
        ].map(({position, category}, index) => {
            return world.createBody({
                definition: ballDefinition,
                filter: {
                    category,
                    mask: 0n,
                },
                entityId: index,
                bodyState: {
                    position,
                },
            });
        });
        world.explode({
            position: {
                x: 0,
                y: 0,
                z: 0,
            },
            radius: 3,
            impulsePerArea: 10_000,
            mask: 1n,
        });
        world.explode({
            position: {
                x: 0,
                y: 0,
                z: 0,
            },
            radius: 3,
            falloff: 1,
            impulsePerArea: 0,
        });

        assert.deepEquals(
            {
                isNearPushedAway: assertWrap.isDefined(near).getVelocity().x > 1,
                nearSideways: roundCoords(
                    selectFrom(assertWrap.isDefined(near).getVelocity(), {
                        y: true,
                        z: true,
                    }),
                ),
                far: assertWrap.isDefined(far).getVelocity(),
                masked: assertWrap.isDefined(masked).getVelocity(),
            },
            {
                isNearPushedAway: true,
                nearSideways: {
                    y: 0,
                    z: 0,
                },
                far: {
                    x: 0,
                    y: 0,
                    z: 0,
                },
                masked: {
                    x: 0,
                    y: 0,
                    z: 0,
                },
            },
        );
        world.destroy();
    });

    it('moves character movers along surfaces', async () => {
        const world = await PhysicsWorld3d.create();
        createWall(world);
        const capsule = {
            center1: {
                x: 0,
                y: -0.25,
                z: 0,
            },
            center2: {
                x: 0,
                y: 0.25,
                z: 0,
            },
            radius: 0.5,
        };
        const origin = {
            x: 0,
            y: 0,
            z: 0,
        };
        const touchingPosition = {
            x: 3.5,
            y: 0,
            z: 0,
        };
        const planes = world.collideMover({
            capsule,
            position: touchingPosition,
        });
        const blockedPlane = assertWrap.isDefined(planes[0]);

        assert.deepEquals(
            {
                towardWall: round(
                    world.castMover({
                        capsule,
                        position: origin,
                        translation: {
                            x: 10,
                            y: 0,
                            z: 0,
                        },
                    }),
                    {
                        digits: 2,
                    },
                ),
                awayFromWall: world.castMover({
                    capsule,
                    position: origin,
                    translation: {
                        x: -10,
                        y: 0,
                        z: 0,
                    },
                }),
                filteredOut: world.castMover({
                    capsule,
                    position: origin,
                    translation: {
                        x: 10,
                        y: 0,
                        z: 0,
                    },
                    filter: {
                        category: 2n,
                        mask: 2n,
                    },
                }),
                planes: planes.map((plane) => {
                    return {
                        entityId: plane.entityId,
                        normal: roundCoords(plane.normal),
                        offset: round(plane.offset, {
                            digits: 2,
                        }),
                        point: roundCoords(plane.point),
                    };
                }),
                nothingNearby: world.collideMover({
                    capsule,
                    position: origin,
                }),
                filteredPlanes: world.collideMover({
                    capsule,
                    position: touchingPosition,
                    filter: {
                        category: 2n,
                        mask: 2n,
                    },
                }),
                solved: mapObjectValues(
                    world.solveMoverPlanes({
                        planes,
                        targetDelta: {
                            x: 1,
                            y: 1,
                            z: 0,
                        },
                        velocity: {
                            x: 5,
                            y: 5,
                            z: 0,
                        },
                    }),
                    (key, value) => {
                        return roundCoords(value);
                    },
                ),
                soft: world.solveMoverPlanes({
                    planes: [
                        {
                            ...blockedPlane,
                            pushLimit: 0,
                            isSoft: true,
                        },
                    ],
                    targetDelta: {
                        x: 1,
                        y: 1,
                        z: 0,
                    },
                    velocity: {
                        x: 5,
                        y: 5,
                        z: 0,
                    },
                }),
            },
            {
                towardWall: 0.35,
                awayFromWall: 1,
                filteredOut: 1,
                planes: [
                    {
                        entityId: 3,
                        normal: {
                            x: -1,
                            y: 0,
                            z: 0,
                        },
                        offset: 0,
                        point: {
                            x: 4,
                            y: 0,
                            z: 0,
                        },
                    },
                ],
                nothingNearby: [],
                filteredPlanes: [],
                solved: {
                    delta: {
                        x: 0.005,
                        y: 1,
                        z: 0,
                    },
                    velocity: {
                        x: 0,
                        y: 5,
                        z: 0,
                    },
                },
                soft: {
                    delta: {
                        x: 1,
                        y: 1,
                        z: 0,
                    },
                    velocity: {
                        x: 5,
                        y: 5,
                        z: 0,
                    },
                },
            },
        );
        world.destroy();
    });

    it('asks the custom filter hook about shapes that enable it, through resets', async () => {
        const world = await PhysicsWorld3d.create();
        const askedPairs: number[][] = [];
        const customFilter: NonNullable<WorldHooks3d['customFilter']> = ({entityA, entityB}) => {
            askedPairs.push(
                [
                    entityA,
                    entityB,
                ].toSorted(),
            );
            return entityA !== 2 && entityB !== 2;
        };
        world.setHooks({
            customFilter,
        });
        world.reset();
        const ballFilter = {
            category: 2n,
            mask: 1n,
        };
        [
            0,
            20,
        ].forEach((y, index) => {
            world.createBody({
                definition: {
                    type: BodyType.Static,
                    shapes: [
                        {
                            type: ShapeType.Box,
                            width: 2,
                            height: 2,
                            depth: 2,
                            enableCustomFiltering: index === 0,
                        },
                    ],
                },
                filter: {
                    category: 1n,
                    mask: 2n,
                },
                entityId: index === 0 ? 3 : 5,
                bodyState: {
                    position: {
                        x: 5,
                        y,
                        z: 0,
                    },
                },
            });
        });
        function createBall({entityId, y}: Readonly<{entityId: number; y: number}>) {
            return world.createBody({
                definition: ballDefinition,
                filter: ballFilter,
                entityId,
                bodyState: {
                    position: {
                        x: 0,
                        y,
                        z: 0,
                    },
                    velocity: {
                        x: 10,
                        y: 0,
                        z: 0,
                    },
                },
            });
        }
        const balls = [
            createBall({
                entityId: 1,
                y: 0,
            }),
            createBall({
                entityId: 2,
                y: 0,
            }),
            createBall({
                entityId: 4,
                y: 20,
            }),
        ];
        stepWorld(world, 60);
        const hooksBeforeRemoval = world.getHooks();
        world.setHooks({
            customFilter: undefined,
        });
        const askedCountBeforeRemoval = askedPairs.length;
        const unfilteredBall = createBall({
            entityId: 6,
            y: 0,
        });
        stepWorld(world, 60);

        assert.deepEquals(
            {
                askedPairs: removeDuplicates(askedPairs.map((pair) => pair.join())),
                passedWall: balls.map((ball) => ball.getPosition().x > 6),
                isSameHook: hooksBeforeRemoval.customFilter === customFilter,
                hooksAfterRemoval: world.getHooks(),
                askedAfterRemoval: askedPairs.length > askedCountBeforeRemoval,
                unfilteredPassedWall: unfilteredBall.getPosition().x > 6,
            },
            {
                askedPairs: [
                    '1,3',
                    '2,3',
                ],
                passedWall: [
                    false,
                    true,
                    false,
                ],
                isSameHook: true,
                hooksAfterRemoval: {
                    customFilter: undefined,
                },
                askedAfterRemoval: false,
                unfilteredPassedWall: false,
            },
        );
        world.destroy();
    });

    it('skips contacts the pre-solve hook rejects', async () => {
        const world = await PhysicsWorld3d.create();
        world.setGravity(downwardGravity);
        const contacts: Parameters<NonNullable<WorldHooks3d['preSolve']>>[0][] = [];
        world.setHooks({
            preSolve(contact) {
                contacts.push(contact);
                return contact.entityA !== 2 && contact.entityB !== 2;
            },
        });
        world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.Box,
                        width: 20,
                        height: 1,
                        depth: 20,
                        enablePreSolve: true,
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 3,
            bodyState: {},
        });
        const balls = [
            1,
            2,
        ].map((entityId) => {
            return world.createBody({
                definition: ballDefinition,
                filter: touchingFilter,
                entityId,
                bodyState: {
                    position: {
                        x: entityId === 1 ? -5 : 5,
                        y: 2,
                        z: 0,
                    },
                },
            });
        });
        stepWorld(world, 60);
        const firstContact = assertWrap.isDefined(
            contacts.find((contact) => contact.entityA === 1 || contact.entityB === 1),
        );

        assert.deepEquals(
            {
                heights: balls.map((ball) => {
                    return round(ball.getPosition().y, {
                        digits: 1,
                    });
                }),
                point: mapObjectValues(firstContact.point, (key, value) => {
                    return (
                        round(value, {
                            digits: 1,
                        }) + 0
                    );
                }),
                normalFromFloor: roundCoords(
                    firstContact.entityA === 3
                        ? firstContact.normal
                        : {
                              x: -firstContact.normal.x,
                              y: -firstContact.normal.y,
                              z: -firstContact.normal.z,
                          },
                ),
            },
            {
                heights: [
                    1.5,
                    -3,
                ],
                point: {
                    x: -5,
                    y: 0.5,
                    z: 0,
                },
                normalFromFloor: {
                    x: 0,
                    y: 1,
                    z: 0,
                },
            },
        );
        world.destroy();
    });

    it('mixes friction and restitution with hooks that see user material ids', async () => {
        const world = await PhysicsWorld3d.create();
        world.setGravity(downwardGravity);
        const seenIds = {
            friction: [] as string[],
            restitution: [] as string[],
        };
        world.setHooks({
            mixFriction(surfaceA, surfaceB) {
                seenIds.friction.push(
                    [
                        surfaceA.userMaterialId,
                        surfaceB.userMaterialId,
                    ]
                        .toSorted()
                        .join(),
                );
                return surfaceA.userMaterialId === 4 || surfaceB.userMaterialId === 4
                    ? 0
                    : Math.sqrt(surfaceA.value * surfaceB.value);
            },
            mixRestitution(surfaceA, surfaceB) {
                seenIds.restitution.push(
                    [
                        surfaceA.userMaterialId,
                        surfaceB.userMaterialId,
                    ]
                        .toSorted()
                        .join(),
                );
                return surfaceA.userMaterialId === 5 || surfaceB.userMaterialId === 5 ? 1 : 0;
            },
        });
        world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.Mesh,
                        vertices: [
                            {
                                x: -10,
                                y: 0,
                                z: -10,
                            },
                            {
                                x: 10,
                                y: 0,
                                z: -10,
                            },
                            {
                                x: 10,
                                y: 0,
                                z: 10,
                            },
                            {
                                x: -10,
                                y: 0,
                                z: 10,
                            },
                        ],
                        /** The first triangle covers the corner at x = 10, z = -10. */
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
                        material: {
                            userMaterialId: 9,
                        },
                        triangleMaterials: [
                            {
                                userMaterialId: 5,
                            },
                            {},
                        ],
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        const floor = world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.Box,
                        width: 20,
                        height: 1,
                        depth: 20,
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 2,
            bodyState: {
                position: {
                    x: 0,
                    y: 50,
                    z: 0,
                },
            },
        });
        floor.setMaterial({
            userMaterialId: 4,
        });
        const balls = [
            -5,
            5,
        ].map((x, index) => {
            return world.createBody({
                definition: {
                    type: BodyType.Dynamic,
                    shapes: [
                        {
                            ...ballDefinition.shapes[0],
                            material: {
                                userMaterialId: 7,
                            },
                        },
                    ],
                },
                filter: touchingFilter,
                entityId: 10 + index,
                bodyState: {
                    position: {
                        x,
                        y: 3,
                        z: -x,
                    },
                },
            });
        });
        const slider = world.createBody({
            definition: {
                type: BodyType.Dynamic,
                shapes: [
                    {
                        type: ShapeType.Box,
                        width: 1,
                        height: 1,
                        depth: 1,
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 12,
            bodyState: {
                position: {
                    x: 0,
                    y: 51,
                    z: 0,
                },
                velocity: {
                    x: 4,
                    y: 0,
                    z: 0,
                },
            },
        });
        stepWorld(world, 45);

        assert.deepEquals(
            {
                bounced: balls.map((ball) => ball.getVelocity().y > 1),
                sliderSpeed: round(slider.getVelocity().x, {
                    digits: 1,
                }),
                floorMaterial: floor.getState().material,
                frictionIds: removeDuplicates(seenIds.friction).toSorted(),
                restitutionIds: removeDuplicates(seenIds.restitution).toSorted(),
            },
            {
                bounced: [
                    false,
                    true,
                ],
                sliderSpeed: 4,
                floorMaterial: {
                    userMaterialId: 4,
                },
                frictionIds: [
                    '0,4',
                    '5,7',
                    '7,9',
                ],
                restitutionIds: [
                    '0,4',
                    '5,7',
                    '7,9',
                ],
            },
        );
        world.destroy();
    });

    it('restores physics states into other worlds, keeping one-way passes and current world settings', async () => {
        /** A ball partway through rising past a one-way platform. */
        async function createPassingWorld() {
            const world = await PhysicsWorld3d.create();
            world.setGravity(downwardGravity);
            const bodies = [
                world.createBody({
                    definition: {
                        type: BodyType.Static,
                        shapes: [
                            {
                                type: ShapeType.Box,
                                width: 20,
                                height: 2,
                                depth: 20,
                                oneWayDirection: {
                                    x: 0,
                                    y: 1,
                                    z: 0,
                                },
                            },
                        ],
                    },
                    filter: touchingFilter,
                    entityId: 1,
                    bodyState: {},
                }),
                world.createBody({
                    definition: ballDefinition,
                    filter: touchingFilter,
                    entityId: 2,
                    bodyState: {
                        position: {
                            x: 0,
                            y: -3,
                            z: 0,
                        },
                        velocity: {
                            x: 0,
                            y: 8.4,
                            z: 0,
                        },
                    },
                }),
            ];
            return {
                world,
                bodies,
                ball: assertWrap.isDefined(bodies[1]),
            };
        }
        function readHeights(passing: Readonly<Awaited<ReturnType<typeof createPassingWorld>>>) {
            return createArray(90, () => {
                passing.world.step(1 / 60);
                return passing.ball.getPosition().y;
            });
        }

        const original = await createPassingWorld();
        stepWorld(original.world, 45);
        const state = original.world.createPhysicsState({
            bodies: original.bodies,
            droppedBodies: [],
            joints: [],
        });
        const restored = await createPassingWorld();
        restored.world.restorePhysicsState({
            state,
            bodies: restored.bodies,
            joints: [],
        });
        const floating = await createPassingWorld();
        floating.world.setGravity({
            x: 0,
            y: 0,
            z: 0,
        });
        floating.world.restorePhysicsState({
            state,
            bodies: floating.bodies,
            joints: [],
        });
        const floatingVelocity = floating.ball.getVelocity();
        stepWorld(floating.world, 90);

        assert.deepEquals(
            {
                heights: readHeights(restored),
                floatingVelocity: floating.ball.getVelocity(),
            },
            {
                heights: readHeights(original),
                floatingVelocity,
            },
        );

        original.world.destroy();
        restored.world.destroy();
        floating.world.destroy();
    });

    it('restores mesh, height field, compound, and hull geometry from physics states', async () => {
        const square = {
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
        } as const;
        function placeStatic({
            shape,
            entityId,
            x,
        }: Readonly<{
            shape: PhysicsShapeDefinition;
            entityId: number;
            x: number;
        }>) {
            return {
                definition: {
                    type: BodyType.Static,
                    shapes: [
                        shape,
                    ],
                },
                entityId,
                x,
                y: 0,
            };
        }
        function dropAbove({
            shape,
            entityId,
            x,
        }: Readonly<{
            shape: PhysicsShapeDefinition;
            entityId: number;
            x: number;
        }>) {
            return {
                definition: {
                    type: BodyType.Dynamic,
                    shapes: [
                        shape,
                    ],
                },
                entityId,
                x,
                y: 4,
            };
        }
        const ballShape = {
            type: ShapeType.Sphere,
            radius: 0.5,
        } as const;
        const placements = [
            placeStatic({
                shape: {
                    type: ShapeType.Mesh,
                    ...square,
                },
                entityId: 1,
                x: 0,
            }),
            /** The same mesh again, which Box3D's state stores only once. */
            placeStatic({
                shape: {
                    type: ShapeType.Mesh,
                    ...square,
                },
                entityId: 2,
                x: 10,
            }),
            placeStatic({
                shape: {
                    type: ShapeType.HeightField,
                    heights: createArray(3, () => {
                        return [
                            0,
                            0,
                            0,
                        ];
                    }),
                    scale: {
                        x: 2,
                        y: 1,
                        z: 2,
                    },
                },
                entityId: 3,
                x: 20,
            }),
            placeStatic({
                shape: {
                    type: ShapeType.Compound,
                    children: [
                        {
                            type: ShapeType.Mesh,
                            ...square,
                        },
                    ],
                },
                entityId: 4,
                x: 30,
            }),
            dropAbove({
                shape: ballShape,
                entityId: 5,
                x: 0.3,
            }),
            dropAbove({
                shape: ballShape,
                entityId: 6,
                x: 22,
            }),
            dropAbove({
                shape: {
                    type: ShapeType.Hull,
                    points: geometryShapes.hull.points,
                },
                entityId: 7,
                x: 30,
            }),
        ];
        async function createGeometryWorld() {
            const world = await PhysicsWorld3d.create();
            world.setGravity(downwardGravity);
            const bodies = placements.map((placement) => {
                return world.createBody({
                    definition: placement.definition,
                    filter: touchingFilter,
                    entityId: placement.entityId,
                    bodyState: {
                        position: {
                            x: placement.x,
                            y: placement.y,
                            z: 0,
                        },
                    },
                });
            });
            return {
                world,
                bodies,
            };
        }
        function readPositions(
            geometryWorld: Readonly<Awaited<ReturnType<typeof createGeometryWorld>>>,
        ) {
            stepWorld(geometryWorld.world, 60);
            return geometryWorld.bodies.map((body) => roundCoords(body.getPosition()));
        }
        function castDown(world: Readonly<PhysicsWorld3d>, x: number) {
            return world.castRay({
                origin: {
                    x,
                    y: 10,
                    z: 1,
                },
                translation: {
                    x: 0,
                    y: -20,
                    z: 0,
                },
            })?.entityId;
        }

        const original = await createGeometryWorld();
        stepWorld(original.world, 20);
        const state = original.world.createPhysicsState({
            bodies: original.bodies,
            droppedBodies: [],
            joints: [],
        });
        const restored = await createGeometryWorld();
        restored.world.restorePhysicsState({
            state,
            bodies: restored.bodies,
            joints: [],
        });
        const expectedPositions = readPositions(original);
        original.world.destroy();
        const restoredPositions = readPositions(restored);
        restored.world.destroyBody(assertWrap.isDefined(restored.bodies[0]));

        assert.deepEquals(
            {
                restoredPositions,
                hits: [
                    0,
                    10,
                    20,
                    30,
                ].map((x) => castDown(restored.world, x)),
            },
            {
                restoredPositions: expectedPositions,
                hits: [
                    undefined,
                    2,
                    3,
                    4,
                ],
            },
        );
        restored.world.destroy();
    });

    it('rejects physics states that do not match', async () => {
        const world = await PhysicsWorld3d.create();
        const ball = world.createBody({
            definition: {
                type: BodyType.Dynamic,
                shapes: [
                    {
                        type: ShapeType.Hull,
                        points: geometryShapes.hull.points,
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        const state = world.createPhysicsState({
            bodies: [
                ball,
            ],
            droppedBodies: [],
            joints: [],
        });
        const header = new DataView(state.buffer);
        const box3dSize = header.getInt32(9 * 4, true);
        const corrupted = state.slice();
        corrupted[state.length - box3dSize] = 0;
        const badGeometry = state.slice();
        const geometryOffset = state.length - box3dSize - header.getInt32(8 * 4, true);
        new DataView(badGeometry.buffer).setInt32(geometryOffset, 9, true);

        assert.throws(
            () => {
                world.assertValidPhysicsState({
                    state,
                    bodyCount: 2,
                    jointCount: 0,
                });
            },
            {
                matchMessage: 'it has 1 bodies and 0 joints, not 2 and 0',
            },
        );
        [
            state.slice(0, 10),
            corrupted,
            badGeometry,
        ].forEach((invalidState) => {
            assert.throws(
                () => {
                    world.assertValidPhysicsState({
                        state: invalidState,
                        bodyCount: 1,
                        jointCount: 0,
                    });
                },
                {
                    matchMessage: 'it is not from createPhysicsState',
                },
            );
        });
        assert.throws(
            () => {
                world.restorePhysicsState({
                    state: corrupted,
                    bodies: [
                        ball,
                    ],
                    joints: [],
                });
            },
            {
                matchMessage: 'Box3D could not restore the physics state',
            },
        );
        world.assertValidPhysicsState({
            state,
            bodyCount: 1,
            jointCount: 0,
        });
        ball.setVelocity({
            x: 1,
            y: 0,
            z: 0,
        });
        stepWorld(world, 60);
        assert.deepEquals(roundCoords(ball.getPosition()), {
            x: 1,
            y: 0,
            z: 0,
        });

        world.destroy();
    });

    it('reads awake bodies, step timings, and counters', async () => {
        const world = await PhysicsWorld3d.create();
        world.setGravity(downwardGravity);
        world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.Box,
                        width: 40,
                        height: 2,
                        depth: 40,
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 0,
            bodyState: {},
        });
        createArray(100, (index) => {
            return world.createBody({
                definition: ballDefinition,
                filter: touchingFilter,
                entityId: index + 1,
                bodyState: {
                    position: {
                        x: (index % 10) * 2 - 9,
                        y: Math.floor(index / 10) * 2 + 2,
                        z: 0,
                    },
                },
            });
        });
        const awakeBodyCount = world.getAwakeBodyCount();
        /** Browsers coarsen timers, so one fast step can take no measurable time. */
        const profiles = createArray(60, () => {
            world.step(1 / 60);
            return world.getProfile();
        });
        const counters = world.getCounters();

        assert.isTrue(profiles.some((profile) => profile.step > 0));
        assert.isTrue(
            profiles.every((profile) => {
                return profile.step >= profile.collide && profile.step >= profile.solve;
            }),
        );
        assert.deepEquals(
            {
                awakeBodyCount,
                ...selectFrom(counters, {
                    bodyCount: true,
                    shapeCount: true,
                    jointCount: true,
                }),
                colorCountCount: counters.colorCounts.length,
                manifoldCountCount: counters.manifoldCounts.length,
            },
            {
                awakeBodyCount: 100,
                bodyCount: 101,
                shapeCount: 101,
                jointCount: 0,
                colorCountCount: 24,
                manifoldCountCount: 8,
            },
        );
        assert.isAbove(counters.contactCount, 0);
        assert.isAbove(counters.recycledContactCount, 0);
        assert.isAbove(counters.byteCount, 0);

        world.destroy();
    });
});
