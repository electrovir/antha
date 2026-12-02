import {BodyType} from '@antha/entity-core';
import {assert, assertWrap} from '@augment-vir/assert';
import {createArray, mapObjectValues, round, selectFrom} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {checkValidShape} from 'object-shape-tester';
import {bodyStateShape, type Quaternion} from './body-state.js';
import {EntityPhysics3d} from './entity-physics.js';
import {PhysicsWorld3d} from './physics-world.js';
import {
    ballDefinition,
    createWall,
    downwardGravity,
    roundCoords,
    startContactsWithWall,
    stepWorld,
    touchingFilter,
} from './physics-world.mock.js';
import {ShapeType, type PhysicsShapeDefinition} from './shape-definitions.js';

describe(EntityPhysics3d.name, () => {
    it('reads and writes body state', async () => {
        const world = await PhysicsWorld3d.create();
        const quarterTurnAroundY = {
            x: 0,
            y: Math.SQRT1_2,
            z: 0,
            w: Math.SQRT1_2,
        };
        const ball = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {
                position: {
                    x: 1,
                    y: 2,
                    z: 3,
                },
                rotation: quarterTurnAroundY,
                velocity: {
                    x: 3,
                    y: 4,
                    z: 5,
                },
                angularVelocity: {
                    x: 0,
                    y: 1,
                    z: 0,
                },
            },
        });
        const initialState = ball.getState();

        ball.setPosition({
            x: 10,
            y: 20,
            z: 30,
        });
        ball.setRotation({
            x: 0,
            y: 0,
            z: 0,
            w: 1,
        });
        ball.setVelocity({
            x: 0,
            y: 0,
            z: 0,
        });
        ball.setAngularVelocity({
            x: 2,
            y: 0,
            z: 0,
        });

        assert.deepEquals(
            {
                initialState: {
                    ...initialState,
                    rotation: roundCoords(initialState.rotation),
                    sleepThreshold: round(initialState.sleepThreshold, {
                        digits: 3,
                    }),
                },
                position: ball.getPosition(),
                rotation: ball.getRotation(),
                velocity: ball.getVelocity(),
                angularVelocity: ball.getAngularVelocity(),
            },
            {
                initialState: {
                    position: {
                        x: 1,
                        y: 2,
                        z: 3,
                    },
                    rotation: roundCoords(quarterTurnAroundY),
                    velocity: {
                        x: 3,
                        y: 4,
                        z: 5,
                    },
                    angularVelocity: {
                        x: 0,
                        y: 1,
                        z: 0,
                    },
                    type: BodyType.Dynamic,
                    gravityScale: 1,
                    linearDamping: 0,
                    angularDamping: 0,
                    sleepThreshold: 0.05,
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
                    material: {},
                    shapes: undefined,
                    massData: undefined,
                },
                position: {
                    x: 10,
                    y: 20,
                    z: 30,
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
                    x: 2,
                    y: 0,
                    z: 0,
                },
            },
        );
        world.destroy();
    });

    it('snaps the previous transform on teleports but not on steps', async () => {
        const world = await PhysicsWorld3d.create();
        const ball = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {
                velocity: {
                    x: 1,
                    y: 0,
                    z: 0,
                },
            },
        });

        world.step(1);
        ball.recordStep();
        const afterStep = {
            previous: ball.previousTransform.position.x,
            current: ball.currentTransform.position.x,
        };
        ball.setPosition({
            x: 5,
            y: 0,
            z: 0,
        });
        const afterTeleport = {
            previous: ball.previousTransform.position.x,
            current: ball.currentTransform.position.x,
        };
        ball.setRotation({
            x: 1,
            y: 0,
            z: 0,
            w: 0,
        });

        assert.deepEquals(
            {
                afterStep,
                afterTeleport,
                rotationsMatch: ball.previousTransform.rotation === ball.currentTransform.rotation,
            },
            {
                afterStep: {
                    previous: 0,
                    current: 1,
                },
                afterTeleport: {
                    previous: 5,
                    current: 5,
                },
                rotationsMatch: true,
            },
        );
        world.destroy();
    });

    it('keeps bodies without shapes moving', async () => {
        const world = await PhysicsWorld3d.create();
        const spinner = world.createBody({
            definition: {
                type: BodyType.Kinematic,
            },
            filter: touchingFilter,
            entityId: 1,
            bodyState: {
                angularVelocity: {
                    x: 0,
                    y: 2,
                    z: 0,
                },
            },
        });
        createArray(240, () => world.step(1 / 120));

        assert.deepEquals(spinner.getAngularVelocity(), {
            x: 0,
            y: 2,
            z: 0,
        });
        world.destroy();
    });

    it('applies forces and impulses', async () => {
        const world = await PhysicsWorld3d.create();
        const pushed = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        const kicked = world.createBody({
            definition: ballDefinition,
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

        pushed.applyForce({
            x: pushed.getMass(),
            y: 0,
            z: 0,
        });
        kicked.applyImpulse({
            x: 0,
            y: 0,
            z: kicked.getMass(),
        });
        world.step(1);

        assert.deepEquals(
            {
                pushed: roundCoords(pushed.getVelocity()),
                kicked: roundCoords(kicked.getVelocity()),
            },
            {
                pushed: {
                    x: 1,
                    y: 0,
                    z: 0,
                },
                kicked: {
                    x: 0,
                    y: 0,
                    z: 1,
                },
            },
        );
        world.destroy();
    });

    it('only touches bodies whose filters accept each other', async () => {
        assert.deepEquals(
            {
                crossed: await startContactsWithWall({
                    ballFilter: {
                        category: 1n,
                        mask: 2n,
                    },
                    wallFilter: {
                        category: 2n,
                        mask: 1n,
                    },
                }),
                separate: await startContactsWithWall({
                    ballFilter: {
                        category: 1n,
                        mask: 1n,
                    },
                    wallFilter: {
                        category: 2n,
                        mask: 2n,
                    },
                }),
            },
            {
                crossed: 1,
                separate: 0,
            },
        );
    });

    it('locks motion along and around locked axes', async () => {
        const world = await PhysicsWorld3d.create();
        const body = world.createBody({
            definition: {
                ...ballDefinition,
                motionLocks: {
                    linearY: true,
                    angularX: true,
                    angularY: true,
                    angularZ: true,
                },
            },
            filter: touchingFilter,
            entityId: 1,
            bodyState: {
                velocity: {
                    x: 1,
                    y: 2,
                    z: 3,
                },
                angularVelocity: {
                    x: 1,
                    y: 2,
                    z: 3,
                },
            },
        });
        world.step(1 / 60);

        assert.deepEquals(
            {
                velocity: roundCoords(body.getVelocity()),
                angularVelocity: roundCoords(body.getAngularVelocity()),
            },
            {
                velocity: {
                    x: 1,
                    y: 0,
                    z: 3,
                },
                angularVelocity: {
                    x: 0,
                    y: 0,
                    z: 0,
                },
            },
        );
        world.destroy();
    });

    it('reads and changes body settings', async () => {
        const world = await PhysicsWorld3d.create();
        world.setGravity({
            x: 0,
            y: -10,
            z: 0,
        });
        const floating = world.createBody({
            definition: {
                ...ballDefinition,
                gravityScale: 0,
                isBullet: true,
                motionLocks: {
                    linearZ: true,
                },
            },
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        const disabled = world.createBody({
            definition: {
                ...ballDefinition,
                isDisabled: true,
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
        /** Body state wins over the definition, as when loading a snapshot. */
        const restored = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 3,
            bodyState: {
                ...floating.getState(),
                position: {
                    x: 20,
                    y: 0,
                    z: 0,
                },
            },
        });
        world.step(1 / 60);
        const initial = {
            floating: floating.getState(),
            disabled: disabled.getState(),
            restoredVelocityY: restored.getVelocity().y,
        };

        floating.setType(BodyType.Kinematic);
        floating.setBullet(false);
        floating.setGravityScale(3);
        floating.setMotionLocks({
            angularY: true,
        });
        disabled.setEnabled(true);
        restored.setAwake(false);

        assert.deepEquals(
            {
                floating: selectFrom(initial.floating, {
                    velocity: true,
                    type: true,
                    gravityScale: true,
                    isDisabled: true,
                    isBullet: true,
                    motionLocks: {
                        linearZ: true,
                        angularY: true,
                    },
                }),
                disabledPosition: initial.disabled.position,
                disabledIsDisabled: initial.disabled.isDisabled,
                restoredVelocityY: initial.restoredVelocityY,
                changed: {
                    type: floating.getType(),
                    isBullet: floating.isBullet(),
                    gravityScale: floating.getGravityScale(),
                    motionLocks: selectFrom(floating.getMotionLocks(), {
                        linearZ: true,
                        angularY: true,
                    }),
                    disabledIsEnabled: disabled.isEnabled(),
                    restoredIsAwake: restored.isAwake(),
                    floatingIsAwake: floating.isAwake(),
                },
            },
            {
                floating: {
                    velocity: {
                        x: 0,
                        y: 0,
                        z: 0,
                    },
                    type: BodyType.Dynamic,
                    gravityScale: 0,
                    isDisabled: false,
                    isBullet: true,
                    motionLocks: {
                        linearZ: true,
                        angularY: false,
                    },
                },
                disabledPosition: {
                    x: 10,
                    y: 0,
                    z: 0,
                },
                disabledIsDisabled: true,
                restoredVelocityY: 0,
                changed: {
                    type: BodyType.Kinematic,
                    isBullet: false,
                    gravityScale: 3,
                    motionLocks: {
                        linearZ: false,
                        angularY: true,
                    },
                    disabledIsEnabled: true,
                    restoredIsAwake: false,
                    floatingIsAwake: true,
                },
            },
        );
        world.destroy();
    });

    it('slows bodies with damping', async () => {
        const world = await PhysicsWorld3d.create();
        world.setGravity({
            x: 0,
            y: 0,
            z: 0,
        });
        const body = world.createBody({
            definition: {
                ...ballDefinition,
                linearDamping: 1,
                angularDamping: 1,
            },
            filter: touchingFilter,
            entityId: 1,
            bodyState: {
                velocity: {
                    x: 1,
                    y: 0,
                    z: 0,
                },
                angularVelocity: {
                    x: 1,
                    y: 0,
                    z: 0,
                },
            },
        });
        world.step(1);

        assert.deepEquals(
            {
                velocity: roundCoords(body.getVelocity()),
                angularVelocity: roundCoords(body.getAngularVelocity()),
            },
            {
                velocity: {
                    x: 0.41,
                    y: 0,
                    z: 0,
                },
                angularVelocity: {
                    x: 0.402,
                    y: 0,
                    z: 0,
                },
            },
        );
        world.destroy();
    });

    it('pushes and spins bodies at points', async () => {
        const world = await PhysicsWorld3d.create();
        const [
            pushed,
            kicked,
            twisted,
            spun,
        ] = createArray(4, (index) => {
            return world.createBody({
                definition: ballDefinition,
                filter: {
                    category: 1n,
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
        /** A solid sphere of radius 1 resists spinning with 2/5 of its mass. */
        const inertia = (pushed.getMass() * 2) / 5;
        const stepSeconds = 1 / 60;

        pushed.applyForceAtPoint({
            force: {
                x: 0,
                y: pushed.getMass() / stepSeconds,
                z: 0,
            },
            point: {
                x: 1,
                y: 0,
                z: 0,
            },
        });
        kicked.applyImpulseAtPoint({
            impulse: {
                x: 0,
                y: kicked.getMass(),
                z: 0,
            },
            point: {
                x: 11,
                y: 0,
                z: 0,
            },
        });
        twisted.applyTorque({
            x: inertia / stepSeconds,
            y: 0,
            z: 0,
        });
        spun.applyAngularImpulse({
            x: 0,
            y: inertia,
            z: 0,
        });
        world.step(stepSeconds);

        assert.deepEquals(
            [
                pushed,
                kicked,
                twisted,
                spun,
            ].map((body) => {
                return {
                    velocity: roundCoords(body.getVelocity()),
                    angularVelocity: roundCoords(body.getAngularVelocity()),
                };
            }),
            [
                {
                    velocity: {
                        x: 0,
                        y: 1,
                        z: 0,
                    },
                    angularVelocity: {
                        x: 0,
                        y: 0,
                        z: 2.5,
                    },
                },
                {
                    velocity: {
                        x: 0,
                        y: 1,
                        z: 0,
                    },
                    angularVelocity: {
                        x: 0,
                        y: 0,
                        z: 2.5,
                    },
                },
                {
                    velocity: {
                        x: 0,
                        y: 0,
                        z: 0,
                    },
                    angularVelocity: {
                        x: 1,
                        y: 0,
                        z: 0,
                    },
                },
                {
                    velocity: {
                        x: 0,
                        y: 0,
                        z: 0,
                    },
                    angularVelocity: {
                        x: 0,
                        y: 1,
                        z: 0,
                    },
                },
            ],
        );
        world.destroy();
    });

    it('converts points and vectors between body and world space', async () => {
        const world = await PhysicsWorld3d.create();
        const body = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {
                position: {
                    x: 1,
                    y: 2,
                    z: 3,
                },
                rotation: {
                    x: 0,
                    y: Math.SQRT1_2,
                    z: 0,
                    w: Math.SQRT1_2,
                },
                angularVelocity: {
                    x: 0,
                    y: 0,
                    z: 1,
                },
            },
        });

        assert.deepEquals(
            {
                worldPoint: roundCoords(
                    body.getWorldPoint({
                        x: 1,
                        y: 0,
                        z: 0,
                    }),
                ),
                localPoint: roundCoords(
                    body.getLocalPoint({
                        x: 1,
                        y: 2,
                        z: 2,
                    }),
                ),
                worldVector: roundCoords(
                    body.getWorldVector({
                        x: 1,
                        y: 0,
                        z: 0,
                    }),
                ),
                localVector: roundCoords(
                    body.getLocalVector({
                        x: 0,
                        y: 0,
                        z: -1,
                    }),
                ),
                pointVelocity: roundCoords(
                    body.getPointVelocity({
                        x: 2,
                        y: 2,
                        z: 3,
                    }),
                ),
            },
            {
                worldPoint: {
                    x: 1,
                    y: 2,
                    z: 2,
                },
                localPoint: {
                    x: 1,
                    y: 0,
                    z: 0,
                },
                worldVector: {
                    x: 0,
                    y: 0,
                    z: -1,
                },
                localVector: {
                    x: 1,
                    y: 0,
                    z: 0,
                },
                pointVelocity: {
                    x: 0,
                    y: 1,
                    z: 0,
                },
            },
        );
        world.destroy();
    });

    it('changes shape materials and keeps them in body state', async () => {
        const world = await PhysicsWorld3d.create();
        const wall = createWall(world);
        const ball = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {
                position: {
                    x: 5,
                    y: 3,
                    z: 0,
                },
                velocity: {
                    x: 0,
                    y: -10,
                    z: 0,
                },
            },
        });
        const originalMass = ball.getMass();
        ball.setMaterial({
            density: 2000,
            restitution: 1,
        });
        ball.setMaterial({
            friction: 0.1,
            restitution: undefined,
        });
        const copy = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 2,
            bodyState: {
                position: {
                    x: 20,
                    y: 0,
                    z: 0,
                },
                material: ball.getState().material,
            },
        });
        stepWorld(world, 30);

        assert.deepEquals(
            {
                masses: [
                    originalMass,
                    ball.getMass(),
                    copy.getMass(),
                ].map((mass) => {
                    return round(mass, {
                        digits: 0,
                    });
                }),
                material: ball.getMaterial(),
                copyMaterial: copy.getMaterial(),
                isBouncingUp: ball.getVelocity().y > 5,
                wallMaterial: wall.getState().material,
            },
            {
                masses: [
                    4189,
                    8378,
                    8378,
                ],
                material: {
                    density: 2000,
                    restitution: 1,
                    friction: 0.1,
                },
                copyMaterial: {
                    density: 2000,
                    restitution: 1,
                    friction: 0.1,
                },
                isBouncingUp: true,
                wallMaterial: {},
            },
        );
        world.destroy();
    });

    it('moves kinematic bodies to their target transforms', async () => {
        const world = await PhysicsWorld3d.create();
        const platform = world.createBody({
            definition: {
                type: BodyType.Kinematic,
                shapes: ballDefinition.shapes,
            },
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        const tilt = {
            x: 0,
            y: 0,
            z: Math.sin(0.1),
            w: Math.cos(0.1),
        };
        platform.setTargetTransform({
            position: {
                x: 1,
                y: 2,
                z: 3,
            },
            rotation: tilt,
            stepSeconds: 1 / 60,
        });
        world.step(1 / 60);
        const first = {
            position: roundCoords(platform.getPosition()),
            rotation: roundCoords(platform.getRotation()),
        };
        platform.setTargetTransform({
            position: {
                x: 3,
                y: 2,
                z: 3,
            },
            stepSeconds: 1 / 60,
        });
        world.step(1 / 60);

        assert.deepEquals(
            {
                first,
                second: {
                    position: roundCoords(platform.getPosition()),
                    rotation: roundCoords(platform.getRotation()),
                },
            },
            {
                first: {
                    position: {
                        x: 1,
                        y: 2,
                        z: 3,
                    },
                    rotation: roundCoords(tilt),
                },
                second: {
                    position: {
                        x: 3,
                        y: 2,
                        z: 3,
                    },
                    rotation: roundCoords(tilt),
                },
            },
        );
        world.destroy();
    });

    it('only collides one-way shapes from the side they point to', async () => {
        /** A 20 wide, 2 tall, 20 deep platform centered on the origin, under downward gravity. */
        async function createPlatformWorld(rotation: Readonly<Quaternion>) {
            const world = await PhysicsWorld3d.create();
            world.setGravity(downwardGravity);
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
                entityId: 0,
                bodyState: {
                    rotation,
                },
            });
            return world;
        }
        const world = await createPlatformWorld({
            x: 0,
            y: 0,
            z: 0,
            w: 1,
        });
        const [
            landing,
            risingThrough,
            fastRising,
            fastFalling,
            stoppingHalfway,
        ] = [
            {
                x: -8,
                y: 3,
                velocityY: 0,
            },
            {
                x: -4,
                y: -3,
                velocityY: 12,
            },
            {
                x: 0,
                y: -3,
                velocityY: 400,
            },
            {
                x: 4,
                y: 3,
                velocityY: -400,
            },
            /** Peaks with its center half a meter above the platform's center. */
            {
                x: 8,
                y: -3,
                velocityY: Math.sqrt(2 * 10 * 3.5),
            },
        ].map(({x, y, velocityY}, index) => {
            return world.createBody({
                definition: ballDefinition,
                filter: touchingFilter,
                entityId: index + 1,
                bodyState: {
                    position: {
                        x,
                        y,
                        z: 0,
                    },
                    velocity: {
                        x: 0,
                        y: velocityY,
                        z: 0,
                    },
                },
            });
        });
        world.step(1 / 60);
        const fastRisingAfterOneStep = assertWrap.isDefined(fastRising).getPosition().y;
        stepWorld(world, 179);

        const flippedWorld = await createPlatformWorld({
            x: 0,
            y: 0,
            z: 1,
            w: 0,
        });
        const fallingThroughFlipped = flippedWorld.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {
                position: {
                    x: 0,
                    y: 3,
                    z: 0,
                },
            },
        });
        stepWorld(flippedWorld, 120);

        assert.deepEquals(
            {
                isFastRisingAboveAfterOneStep: fastRisingAfterOneStep > 1,
                restingHeights: [
                    landing,
                    risingThrough,
                    fastFalling,
                ].map((ball) => {
                    return round(assertWrap.isDefined(ball).getPosition().y, {
                        digits: 1,
                    });
                }),
                isStoppingHalfwayBelow: assertWrap.isDefined(stoppingHalfway).getPosition().y < -3,
                isFallingThroughFlipped: fallingThroughFlipped.getPosition().y < -3,
            },
            {
                isFastRisingAboveAfterOneStep: true,
                restingHeights: [
                    2,
                    2,
                    2,
                ],
                isStoppingHalfwayBelow: true,
                isFallingThroughFlipped: true,
            },
        );
        world.destroy();
        flippedWorld.destroy();
    });

    it('collides shapes by collision group over their filters', async () => {
        const world = await PhysicsWorld3d.create();
        const pairs = (
            [
                {
                    collisionGroup: 1,
                    filter: {
                        category: 1n,
                        mask: 0n,
                    },
                },
                {
                    collisionGroup: -1,
                    filter: touchingFilter,
                },
                {
                    collisionGroup: undefined,
                    filter: touchingFilter,
                },
            ] as const
        ).map(({collisionGroup, filter}, pairIndex) => {
            return createArray(2, (index) => {
                return world.createBody({
                    definition: {
                        type: BodyType.Dynamic,
                        shapes: [
                            {
                                ...ballDefinition.shapes[0],
                                collisionGroup,
                            },
                        ],
                    },
                    filter,
                    entityId: pairIndex * 2 + index + 1,
                    bodyState: {
                        position: {
                            x: index,
                            y: pairIndex * 10,
                            z: 0,
                        },
                    },
                });
            });
        });
        stepWorld(world, 30);

        assert.deepEquals(
            pairs.map(
                ([
                    first,
                    second,
                ]) => {
                    return second.getPosition().x - first.getPosition().x > 1.9;
                },
            ),
            [
                true,
                false,
                true,
            ],
        );
        world.destroy();
    });

    it('rolls and slides bodies by surface material', async () => {
        const world = await PhysicsWorld3d.create();
        world.setGravity(downwardGravity);
        const bodies = (
            [
                {
                    rollingResistance: 0,
                },
                {
                    rollingResistance: 0.5,
                },
                {
                    tangentVelocity: {
                        x: 2,
                        y: 0,
                        z: 0,
                    },
                },
            ] as const
        ).map((floorMaterial, index) => {
            const floor = world.createBody({
                definition: {
                    type: BodyType.Static,
                    shapes: [
                        {
                            type: ShapeType.Box,
                            width: 10,
                            height: 1,
                            depth: 10,
                            material: floorMaterial,
                        },
                    ],
                },
                filter: touchingFilter,
                entityId: index * 2 + 1,
                bodyState: {
                    position: {
                        x: index * 20,
                        y: 0,
                        z: 0,
                    },
                },
            });
            if (index === 2) {
                floor.setMaterial({
                    tangentVelocity: {
                        x: -2,
                        y: 0,
                        z: 0,
                    },
                });
            }
            return world.createBody({
                definition: {
                    type: BodyType.Dynamic,
                    shapes: [
                        index === 2
                            ? {
                                  type: ShapeType.Box,
                                  width: 1,
                                  height: 1,
                                  depth: 1,
                              }
                            : ballDefinition.shapes[0],
                    ],
                },
                filter: touchingFilter,
                entityId: index * 2 + 2,
                bodyState: {
                    position: {
                        x: index * 20,
                        y: index === 2 ? 1 : 1.5,
                        z: 0,
                    },
                    velocity: {
                        x: index === 2 ? 0 : 4,
                        y: 0,
                        z: 0,
                    },
                },
            });
        });
        stepWorld(world, 60);

        assert.deepEquals(
            {
                rolledSpeeds: bodies.slice(0, 2).map((body) => body.getVelocity().x > 2),
                conveyorSpeed: round(assertWrap.isDefined(bodies[2]).getVelocity().x, {
                    digits: 1,
                }),
            },
            {
                rolledSpeeds: [
                    true,
                    false,
                ],
                conveyorSpeed: -2,
            },
        );
        world.destroy();
    });

    it('ignores explosions on shapes without an explosion scale', async () => {
        const world = await PhysicsWorld3d.create();
        const balls = [
            undefined,
            0,
        ].map((explosionScale, index) => {
            return world.createBody({
                definition: {
                    type: BodyType.Dynamic,
                    shapes: [
                        {
                            ...ballDefinition.shapes[0],
                            explosionScale,
                        },
                    ],
                },
                filter: touchingFilter,
                entityId: index,
                bodyState: {
                    position: {
                        x: index ? -2 : 2,
                        y: 0,
                        z: 0,
                    },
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
        });

        assert.deepEquals(
            balls.map((ball) => ball.getVelocity().x !== 0),
            [
                true,
                false,
            ],
        );
        world.destroy();
    });

    it('replaces shapes and keeps them in body state', async () => {
        const world = await PhysicsWorld3d.create();
        const boxShapes = [
            {
                type: ShapeType.Box,
                width: 2,
                height: 4,
                depth: 2,
            },
        ] as const satisfies ReadonlyArray<PhysicsShapeDefinition>;
        const ball = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        const definitionShapes = ball.getShapes();
        ball.setMaterial({
            density: 2,
        });
        ball.setShapes(boxShapes);
        const state = ball.getState();
        const copy = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 2,
            bodyState: {
                ...state,
                position: {
                    x: 20,
                    y: 0,
                    z: 0,
                },
            },
        });
        const flatPoints = createArray(4, (index) => {
            return {
                x: index % 2,
                y: 0,
                z: Math.floor(index / 2),
            };
        });
        const floor = world.createBody({
            definition: {
                type: BodyType.Static,
            },
            filter: touchingFilter,
            entityId: 3,
            bodyState: {},
        });
        function readFailure(callback: () => void) {
            try {
                callback();
                return undefined;
            } catch (error) {
                return assertWrap.instanceOf(error, Error).message;
            }
        }
        const floorShapes = [
            {
                type: ShapeType.Compound,
                children: boxShapes,
            },
        ] as const satisfies ReadonlyArray<PhysicsShapeDefinition>;
        floor.setShapes(floorShapes);
        const failureMessages = [
            readFailure(() => {
                ball.setShapes([
                    {
                        type: ShapeType.Hull,
                        points: flatPoints,
                    },
                ]);
            }),
            readFailure(() => {
                ball.setShapes([
                    {
                        type: ShapeType.Compound,
                        children: boxShapes,
                    },
                ]);
            }),
            readFailure(() => {
                floor.setShapes([
                    {
                        type: ShapeType.Compound,
                        children: [
                            {
                                type: ShapeType.Hull,
                                points: flatPoints,
                            },
                        ],
                    },
                ]);
            }),
        ];

        assert.deepEquals(
            {
                definitionShapes,
                stateShapes: state.shapes,
                shapes: ball.getShapes(),
                floorShapes: floor.getShapes(),
                masses: [
                    ball.getMass(),
                    copy.getMass(),
                ],
                failureMessages,
                isValidState: checkValidShape(state, bodyStateShape),
            },
            {
                definitionShapes: [...ballDefinition.shapes],
                stateShapes: [...boxShapes],
                shapes: [...boxShapes],
                floorShapes: [...floorShapes],
                masses: [
                    32,
                    32,
                ],
                failureMessages: [
                    'Hull points must not all lie on one plane.',
                    'A compound shape is only allowed on a static body.',
                    'Compound hulls and meshes must be valid.',
                ],
                isValidState: true,
            },
        );
        world.destroy();
    });

    it('lets shapeless bodies sleep once they get shapes', async () => {
        const world = await PhysicsWorld3d.create();
        const body = world.createBody({
            definition: {
                type: BodyType.Dynamic,
            },
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        body.setShapes(ballDefinition.shapes);
        stepWorld(world, 120);

        assert.isFalse(body.isAwake());
        world.destroy();
    });

    it('records the final transform of a body that falls asleep, then records again once it wakes', async () => {
        const world = await PhysicsWorld3d.create();
        const body = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {
                position: {
                    x: 3,
                    y: 0,
                    z: 0,
                },
            },
        });
        stepWorld(world, 120);
        body.recordStep();
        const asleepTransform = body.currentTransform;
        body.recordStep();

        assert.deepEquals(
            {
                isAwake: body.isAwake(),
                previousIsCurrent: body.previousTransform === body.currentTransform,
                x: body.currentTransform.position.x,
                unchangedWhileAsleep: body.currentTransform === asleepTransform,
            },
            {
                isAwake: false,
                previousIsCurrent: true,
                x: 3,
                unchangedWhileAsleep: true,
            },
        );

        body.setVelocity({
            x: 1,
            y: 0,
            z: 0,
        });
        world.step(1 / 60);
        body.recordStep();

        assert.deepEquals(
            {
                previousIsAsleepTransform: body.previousTransform === asleepTransform,
                currentIsNew: body.currentTransform !== asleepTransform,
            },
            {
                previousIsAsleepTransform: true,
                currentIsNew: true,
            },
        );
        world.destroy();
    });

    it('changes damping, sleep, and hit event settings and keeps them in body state', async () => {
        const world = await PhysicsWorld3d.create();
        const body = world.createBody({
            definition: {
                ...ballDefinition,
                linearDamping: 1,
                angularDamping: 1,
            },
            filter: touchingFilter,
            entityId: 1,
            bodyState: {
                linearDamping: 2,
                sleepThreshold: 3,
                isSleepDisabled: true,
                enableHitEvents: true,
            },
        });
        const initialSettings = {
            linearDamping: body.getLinearDamping(),
            angularDamping: body.getAngularDamping(),
            sleepThreshold: body.getSleepThreshold(),
            isSleepEnabled: body.isSleepEnabled(),
            areHitEventsEnabled: body.areHitEventsEnabled(),
        };
        body.setLinearDamping(4);
        body.setAngularDamping(5);
        body.setSleepThreshold(6);
        body.setSleepEnabled(true);
        body.setHitEventsEnabled(false);

        assert.deepEquals(
            {
                initialSettings,
                state: selectFrom(body.getState(), {
                    linearDamping: true,
                    angularDamping: true,
                    sleepThreshold: true,
                    isSleepDisabled: true,
                    enableHitEvents: true,
                }),
            },
            {
                initialSettings: {
                    linearDamping: 2,
                    angularDamping: 1,
                    sleepThreshold: 3,
                    isSleepEnabled: false,
                    areHitEventsEnabled: true,
                },
                state: {
                    linearDamping: 4,
                    angularDamping: 5,
                    sleepThreshold: 6,
                    isSleepDisabled: false,
                    enableHitEvents: false,
                },
            },
        );
        world.destroy();
    });

    it('only lets bodies sleep while sleep is enabled and they are slower than the threshold', async () => {
        const world = await PhysicsWorld3d.create();
        const bodies = [
            {
                isSleepDisabled: true,
            },
            {
                isSleepDisabled: false,
            },
            {
                sleepThreshold: 3,
                velocity: {
                    x: 1,
                    y: 0,
                    z: 0,
                },
            },
            {
                velocity: {
                    x: 1,
                    y: 0,
                    z: 0,
                },
            },
        ].map((bodyState, index) => {
            return world.createBody({
                definition: ballDefinition,
                filter: {
                    category: 1n,
                    mask: 0n,
                },
                entityId: index,
                bodyState: {
                    ...bodyState,
                    position: {
                        x: index * 10,
                        y: 0,
                        z: 0,
                    },
                },
            });
        });
        stepWorld(world, 120);
        const awakeAfterSteps = bodies.map((body) => body.isAwake());
        assertWrap.isDefined(bodies[1]).setSleepEnabled(false);

        assert.deepEquals(
            {
                awakeAfterSteps,
                awakeAfterDisablingSleep: assertWrap.isDefined(bodies[1]).isAwake(),
            },
            {
                awakeAfterSteps: [
                    true,
                    false,
                    false,
                    true,
                ],
                awakeAfterDisablingSleep: true,
            },
        );
        world.destroy();
    });

    it('reports hits only while hit events are enabled', async () => {
        const world = await PhysicsWorld3d.create();
        const ball = world.createBody({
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
        createWall(world);
        function restart() {
            ball.setPosition({
                x: 0,
                y: 0,
                z: 0,
            });
            ball.setVelocity({
                x: 10,
                y: 0,
                z: 0,
            });
        }
        const hitsWhileDisabled = stepWorld(world, 60).flatMap((events) => events.hits);
        ball.setHitEventsEnabled(true);
        restart();
        const hitsWhileEnabled = stepWorld(world, 60).flatMap((events) => events.hits);
        ball.setShapes(ballDefinition.shapes);
        restart();
        const hitsWithNewShapes = stepWorld(world, 60).flatMap((events) => events.hits);

        assert.deepEquals(
            [
                hitsWhileDisabled,
                hitsWhileEnabled,
                hitsWithNewShapes,
            ].map((hits) => hits.length),
            [
                0,
                2,
                2,
            ],
        );
        world.destroy();
    });

    it('overrides mass data through shape, density, and type changes', async () => {
        const world = await PhysicsWorld3d.create();
        const massData = {
            mass: 10,
            center: {
                x: 0.5,
                y: 0,
                z: 0,
            },
            rotationalInertia: {
                x: {
                    x: 2,
                    y: 0,
                    z: 0,
                },
                y: {
                    x: 0,
                    y: 3,
                    z: 0,
                },
                z: {
                    x: 0,
                    y: 0,
                    z: 4,
                },
            },
        };
        const body = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        const massFromShapes = round(body.getMass(), {
            digits: 3,
        });
        body.setMassData(massData);
        const overridden = body.getMassData();
        body.setShapes([
            {
                type: ShapeType.Box,
                width: 2,
                height: 2,
                depth: 2,
            },
        ]);
        const afterShapes = body.getMass();
        body.setMaterial({
            density: 3,
        });
        const afterDensity = body.getMass();
        body.setType(BodyType.Static);
        const whileStatic = body.getMass();
        body.setType(BodyType.Dynamic);
        const afterType = body.getMass();
        const state = body.getState().massData;
        body.setMassData(undefined);
        const loaded = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 2,
            bodyState: {
                massData,
            },
        });

        assert.deepEquals(
            {
                massFromShapes,
                overridden,
                afterShapes,
                afterDensity,
                whileStatic,
                afterType,
                state,
                restored: body.getMass(),
                restoredState: body.getState().massData,
                loaded: loaded.getMassData(),
                invalid: [
                    () => {
                        return body.setMassData({
                            ...massData,
                            mass: -1,
                        });
                    },
                    () => {
                        return world.createBody({
                            definition: ballDefinition,
                            filter: touchingFilter,
                            entityId: 4,
                            bodyState: {
                                massData: {
                                    ...massData,
                                    rotationalInertia: {
                                        ...massData.rotationalInertia,
                                        y: {
                                            x: 0,
                                            y: Number.NaN,
                                            z: 0,
                                        },
                                    },
                                },
                            },
                        });
                    },
                ].map((callback) => {
                    try {
                        callback();
                        return undefined;
                    } catch (error) {
                        return (error as Error).message;
                    }
                }),
            },
            {
                massFromShapes: 4188.791,
                overridden: massData,
                afterShapes: 10,
                afterDensity: 10,
                whileStatic: 0,
                afterType: 10,
                state: massData,
                restored: 24,
                restoredState: undefined,
                loaded: massData,
                invalid: [
                    "Mass and the rotational inertia's x.x, y.y, and z.z must be 0 or more, got -1, 2, 3, and 4.",
                    "Mass and the rotational inertia's x.x, y.y, and z.z must be 0 or more, got 10, 2, NaN, and 4.",
                ],
            },
        );
        world.destroy();
    });

    it('finds points, rays, and bounds on one body', async () => {
        const world = await PhysicsWorld3d.create();
        const wall = createWall(world);
        world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 4,
            bodyState: {
                position: {
                    x: 2,
                    y: 0,
                    z: 0,
                },
                gravityScale: 0,
            },
        });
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
                        ],
                        triangles: [
                            [
                                0,
                                2,
                                1,
                            ],
                        ],
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 5,
            bodyState: {
                position: {
                    x: 0,
                    y: 10,
                    z: 0,
                },
            },
        });
        const shapeless = world.createBody({
            definition: undefined,
            filter: touchingFilter,
            entityId: 6,
            bodyState: {
                position: {
                    x: 0,
                    y: -10,
                    z: 0,
                },
            },
        });
        const hit = assertWrap.isDefined(
            wall.castRay({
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
            }),
        );
        const floorHit = assertWrap.isDefined(
            floor.castRay({
                origin: {
                    x: 0.5,
                    y: 15,
                    z: 0,
                },
                translation: {
                    x: 0,
                    y: -10,
                    z: 0,
                },
            }),
        );

        assert.deepEquals(
            {
                bounds: mapObjectValues(wall.getBounds(), (corner, coords) => {
                    return roundCoords(coords);
                }),
                shapelessBounds: shapeless.getBounds(),
                hit: {
                    ...hit,
                    point: roundCoords(hit.point),
                    normal: roundCoords(hit.normal),
                    fraction: round(hit.fraction, {
                        digits: 3,
                    }),
                },
                floorHit: {
                    ...floorHit,
                    point: roundCoords(floorHit.point),
                    normal: roundCoords(floorHit.normal),
                    fraction: round(floorHit.fraction, {
                        digits: 3,
                    }),
                },
                miss: wall.castRay({
                    origin: {
                        x: 0,
                        y: 5,
                        z: 0,
                    },
                    translation: {
                        x: 10,
                        y: 0,
                        z: 0,
                    },
                }),
                shapelessHit: shapeless.castRay({
                    origin: {
                        x: 0,
                        y: -10,
                        z: 0,
                    },
                    translation: {
                        x: 1,
                        y: 0,
                        z: 0,
                    },
                }),
                closestOutside: roundCoords(
                    assertWrap.isDefined(
                        wall.getClosestPoint({
                            x: 0,
                            y: 0,
                            z: 0,
                        }),
                    ),
                ),
                closestInside: wall.getClosestPoint({
                    x: 5,
                    y: 0.5,
                    z: 0,
                }),
                closestOnMesh: floor.getClosestPoint({
                    x: 0,
                    y: 12,
                    z: 0,
                }),
                closestShapeless: shapeless.getClosestPoint({
                    x: 0,
                    y: 0,
                    z: 0,
                }),
            },
            {
                /** Box3D pads bounds by its speculative distance. */
                bounds: {
                    lowerBound: {
                        x: 3.98,
                        y: -1.02,
                        z: -1.02,
                    },
                    upperBound: {
                        x: 6.02,
                        y: 1.02,
                        z: 1.02,
                    },
                },
                shapelessBounds: {
                    lowerBound: {
                        x: 0,
                        y: -10,
                        z: 0,
                    },
                    upperBound: {
                        x: 0,
                        y: -10,
                        z: 0,
                    },
                },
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
                floorHit: {
                    entityId: 5,
                    point: {
                        x: 0.5,
                        y: 10,
                        z: 0,
                    },
                    normal: {
                        x: 0,
                        y: 1,
                        z: 0,
                    },
                    fraction: 0.5,
                },
                miss: undefined,
                shapelessHit: undefined,
                closestOutside: {
                    x: 4,
                    y: 0,
                    z: 0,
                },
                closestInside: {
                    x: 5,
                    y: 0.5,
                    z: 0,
                },
                closestOnMesh: undefined,
                closestShapeless: undefined,
            },
        );
        world.destroy();
    });

    it('reads velocities at points that move with the body', async () => {
        const world = await PhysicsWorld3d.create();
        const body = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {
                position: {
                    x: 2,
                    y: 0,
                    z: 0,
                },
                /** A quarter turn around z. */
                rotation: {
                    x: 0,
                    y: 0,
                    z: Math.SQRT1_2,
                    w: Math.SQRT1_2,
                },
                velocity: {
                    x: 1,
                    y: 0,
                    z: 0,
                },
                angularVelocity: {
                    x: 0,
                    y: 0,
                    z: 1,
                },
            },
        });

        assert.deepEquals(
            {
                local: roundCoords(
                    body.getLocalPointVelocity({
                        x: 1,
                        y: 0,
                        z: 0,
                    }),
                ),
                world: roundCoords(
                    body.getPointVelocity({
                        x: 2,
                        y: 1,
                        z: 0,
                    }),
                ),
            },
            {
                local: {
                    x: 0,
                    y: 0,
                    z: 0,
                },
                world: {
                    x: 0,
                    y: 0,
                    z: 0,
                },
            },
        );
        world.destroy();
    });

    it('blows bodies with wind', async () => {
        const world = await PhysicsWorld3d.create();
        /** A cube's lift cancels out between its faces that face the wind. */
        const tiltedPlate = [
            {
                type: ShapeType.Box,
                width: 2,
                height: 0.2,
                depth: 2,
            },
        ] as const;
        const bodies = [
            {
                shapes: ballDefinition.shapes,
                drag: 1,
            },
            {
                shapes: ballDefinition.shapes,
                drag: 1,
                velocity: 10,
            },
            {
                shapes: ballDefinition.shapes,
                drag: 0,
                velocity: 10,
            },
            {
                shapes: ballDefinition.shapes,
                drag: 1,
                maxSpeed: 1,
            },
            {
                shapes: tiltedPlate,
                drag: 1,
            },
            {
                shapes: tiltedPlate,
                drag: 1,
                lift: 1,
            },
        ].map(({shapes, drag, lift, velocity, maxSpeed}, index) => {
            const body = world.createBody({
                definition: {
                    type: BodyType.Dynamic,
                    shapes: shapes.map((shape) => {
                        return {
                            ...shape,
                            material: {
                                density: 1,
                            },
                        };
                    }),
                },
                filter: {
                    category: 1n,
                    mask: 0n,
                },
                entityId: index,
                bodyState: {
                    position: {
                        x: index * 10,
                        y: 0,
                        z: 0,
                    },
                    /** An eighth turn around z. */
                    rotation: {
                        x: 0,
                        y: 0,
                        z: Math.sin(Math.PI / 16),
                        w: Math.cos(Math.PI / 16),
                    },
                    velocity: {
                        x: velocity ?? 0,
                        y: 0,
                        z: 0,
                    },
                },
            });
            body.applyWind({
                wind: {
                    x: 10,
                    y: 0,
                    z: 0,
                },
                drag,
                lift,
                maxSpeed: maxSpeed ?? 100,
            });
            return body;
        });
        world.step(1 / 60);

        assert.deepEquals(
            bodies.map((body) => {
                return roundCoords(body.getVelocity());
            }),
            [
                {
                    x: 0.766,
                    y: 0,
                    z: 0,
                },
                {
                    x: 10,
                    y: 0,
                    z: 0,
                },
                {
                    x: 10.766,
                    y: 0,
                    z: 0,
                },
                {
                    x: 0.008,
                    y: 0,
                    z: 0,
                },
                {
                    x: 2.425,
                    y: 0,
                    z: 0,
                },
                {
                    x: 2.425,
                    y: -1.624,
                    z: 0,
                },
            ],
        );
        world.destroy();
    });

    it('reads which entities are inside sensor shapes', async () => {
        const world = await PhysicsWorld3d.create();
        const sensor = world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.Box,
                        width: 4,
                        height: 4,
                        depth: 4,
                        isSensor: true,
                    },
                    {
                        type: ShapeType.Box,
                        width: 4,
                        height: 4,
                        depth: 4,
                        isSensor: true,
                    },
                    {
                        type: ShapeType.Sphere,
                        radius: 1,
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 5,
            bodyState: {},
        });
        const [
            kept,
            destroyed,
        ] = [
            1,
            2,
        ].map((entityId) => {
            return world.createBody({
                definition: ballDefinition,
                filter: touchingFilter,
                entityId,
                bodyState: {},
            });
        });
        const beforeStep = sensor.getSensorOverlaps();
        world.step(1 / 60);
        world.destroyBody(assertWrap.isDefined(destroyed));

        assert.deepEquals(
            {
                beforeStep,
                afterStep: sensor.getSensorOverlaps(),
                notSensor: assertWrap.isDefined(kept).getSensorOverlaps(),
            },
            {
                beforeStep: [],
                afterStep: [
                    1,
                ],
                notSensor: [],
            },
        );
        world.destroy();
    });
});
