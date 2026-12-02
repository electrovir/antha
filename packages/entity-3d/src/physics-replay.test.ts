import {BodyType} from '@antha/entity-core';
import {assert, assertWrap} from '@augment-vir/assert';
import {awaitedForEach, createArray, getObjectTypedValues, selectFrom} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {PhysicsReplay3d, ReplayQueryType3d} from './physics-replay.js';
import {PhysicsWorld3d} from './physics-world.js';
import {
    ballDefinition,
    downwardGravity,
    roundCoords,
    stepWorld,
    touchingFilter,
} from './physics-world.mock.js';
import {ShapeType, type EntityPhysicsDefinition} from './shape-definitions.js';

describe(PhysicsReplay3d.name, () => {
    it('records steps, changes, and queries for replays', async () => {
        const world = await PhysicsWorld3d.create();
        world.setGravity(downwardGravity);
        world.startRecording();
        world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.Box,
                        width: 20,
                        height: 2,
                        depth: 20,
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        const ball = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 2,
            bodyState: {
                position: {
                    x: 0,
                    y: 5,
                    z: 0,
                },
            },
        });
        const doomed = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 3,
            bodyState: {
                position: {
                    x: 8,
                    y: 5,
                    z: 0,
                },
            },
        });
        const heights = createArray(30, () => {
            world.step(1 / 60);
            return ball.getPosition().y;
        });
        [
            0,
            8,
        ].forEach((x) => {
            world.castRay({
                origin: {
                    x,
                    y: 10,
                    z: 0,
                },
                translation: {
                    x: 0,
                    y: -20,
                    z: 0,
                },
                filter: touchingFilter,
            });
        });
        world.destroyBody(doomed);
        world.step(1 / 60);
        [
            {
                type: ShapeType.Sphere,
                radius: 1,
            } as const,
            {
                type: ShapeType.Capsule,
                radius: 0.5,
                height: 2,
            } as const,
        ].forEach((shape) => {
            world.castShape({
                shape,
                position: {
                    x: 0,
                    y: 10,
                    z: 0,
                },
                translation: {
                    x: 0,
                    y: -20,
                    z: 0,
                },
                filter: touchingFilter,
            });
        });
        world.step(1 / 60);
        const isRecording = world.isRecording();
        const recording = world.stopRecording();

        const replay = await PhysicsReplay3d.create(recording);
        const replayedHeights = createArray(30, () => {
            replay.stepFrame();
            return assertWrap.isDefined(replay.getBodies()[1]).position.y;
        });
        replay.stepFrame();
        const queries = replay.getFrameQueries();
        function countDrawn(options: Parameters<PhysicsReplay3d['drawDebug']>[0]) {
            return getObjectTypedValues(replay.drawDebug(options)).flat().length;
        }
        const drawnQueries = {
            none: countDrawn({}),
            all: countDrawn({
                drawFrameQueries: true,
            }),
            second: countDrawn({
                drawFrameQueries: true,
                frameQueryIndex: 1,
            }),
            isHighlightRecolored:
                replay.drawDebug({
                    drawFrameQueries: true,
                    highlightedFrameQueryIndex: 0,
                }).segments[0]?.color !==
                replay.drawDebug({
                    drawFrameQueries: true,
                }).segments[0]?.color,
            missing: countDrawn({
                drawFrameQueries: true,
                frameQueryIndex: 5,
            }),
        };
        replay.stepFrame();
        const shapeCastDrawing = replay.drawDebug({
            drawFrameQueries: true,
        });
        const shapeCastQueryTypes = replay.getFrameQueries().map((query) => query.type);

        assert.deepEquals(
            {
                isRecording,
                isRecordingAfter: world.isRecording(),
                info: selectFrom(replay.getInfo(), {
                    frameCount: true,
                    subStepCount: true,
                }),
                replayedHeights,
                isAtEnd: !replay.stepFrame(),
                status: selectFrom(replay.getStatus(), {
                    frame: true,
                    isAtEnd: true,
                    divergedFrame: true,
                }),
                doomed: replay.getBodies()[2],
                shapeOwners: replay
                    .drawDebug({
                        drawShapes: true,
                    })
                    .shapes.map((shape) => shape.owner),
                queries: queries.map((query) => {
                    return {
                        ...selectFrom(query, {
                            type: true,
                            filter: true,
                            origin: true,
                            translation: true,
                        }),
                        hits: query.hits.map((hit) => {
                            return {
                                bodyIndex: hit.bodyIndex,
                                point: roundCoords(hit.point),
                                normal: roundCoords(hit.normal),
                            };
                        }),
                    };
                }),
                drawnQueries,
                drawnShapeCasts: {
                    queryTypes: shapeCastQueryTypes,
                    spheres: shapeCastDrawing.spheres.length,
                    capsules: shapeCastDrawing.capsules.length,
                },
            },
            {
                isRecording: true,
                isRecordingAfter: false,
                info: {
                    frameCount: 32,
                    subStepCount: 4,
                },
                replayedHeights: heights,
                isAtEnd: true,
                status: {
                    frame: 32,
                    isAtEnd: true,
                    divergedFrame: undefined,
                },
                doomed: undefined,
                shapeOwners: [
                    0,
                    1,
                ],
                queries: [
                    0,
                    8,
                ].map((x) => {
                    return {
                        type: ReplayQueryType3d.CastRayClosest,
                        filter: touchingFilter,
                        origin: {
                            x,
                            y: 10,
                            z: 0,
                        },
                        translation: {
                            x: 0,
                            y: -20,
                            z: 0,
                        },
                        hits: [
                            {
                                bodyIndex: x ? undefined : 1,
                                point: roundCoords({
                                    x,
                                    y: assertWrap.isDefined(heights.at(-1)) + 1,
                                    z: 0,
                                }),
                                normal: {
                                    x: 0,
                                    y: 1,
                                    z: 0,
                                },
                            },
                        ],
                    };
                }),
                drawnQueries: {
                    none: 0,
                    all: 6,
                    second: 3,
                    isHighlightRecolored: true,
                    missing: 0,
                },
                drawnShapeCasts: {
                    queryTypes: [
                        ReplayQueryType3d.CastShape,
                        ReplayQueryType3d.CastShape,
                    ],
                    spheres: 3,
                    capsules: 3,
                },
            },
        );

        replay.setKeyframePolicy({
            budgetBytes: 100_000,
            minInterval: 4,
        });
        replay.seekFrame(10);
        const seekedHeight = replay.getBodies()[1]?.position.y;
        replay.restart();

        assert.deepEquals(
            {
                seekedHeight,
                restarted: {
                    ...selectFrom(replay.getStatus(), {
                        frame: true,
                        keyframeBudgetBytes: true,
                        keyframeMinInterval: true,
                    }),
                    bodies: replay.getBodies(),
                },
                replaysExactly: await PhysicsReplay3d.replaysExactly(recording),
            },
            {
                seekedHeight: heights[9],
                restarted: {
                    frame: 0,
                    keyframeBudgetBytes: 100_000,
                    keyframeMinInterval: 4,
                    bodies: [],
                },
                replaysExactly: true,
            },
        );

        replay.destroy();
        replay.destroy();
        assert.throws(() => replay.stepFrame(), {
            matchMessage: 'The physics replay has been destroyed.',
        });
        assert.throws(() => world.stopRecording(), {
            matchMessage: 'The physics world is not recording.',
        });
        world.destroy();
    });

    it('rejects unreadable recordings and finds where edited ones diverge', async () => {
        const world = await PhysicsWorld3d.create();
        world.startRecording();
        world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {
                position: {
                    x: 0,
                    y: 5.25,
                    z: 0,
                },
            },
        });
        stepWorld(world, 10);
        const recording = world.stopRecording();
        const edited = recording.slice();
        const editedView = new DataView(edited.buffer);
        const [heightOffset] = assertWrap.isLengthExactly(
            createArray(edited.byteLength - 3, (offset) => offset).filter((offset) => {
                return editedView.getFloat32(offset, true) === 5.25;
            }),
            1,
        );
        editedView.setFloat32(heightOffset, 6, true);
        const replay = await PhysicsReplay3d.create(edited);

        await awaitedForEach(
            [
                new Uint8Array(4),
                recording.slice(0, 40),
            ],
            async (invalidRecording) => {
                await assert.throws(PhysicsReplay3d.create(invalidRecording), {
                    matchMessage: 'it is not from PhysicsWorld3d.stopRecording',
                });
                assert.isFalse(await PhysicsReplay3d.replaysExactly(invalidRecording));
            },
        );
        createArray(10, () => replay.stepFrame());
        assert.deepEquals(
            {
                divergedFrame: replay.getStatus().divergedFrame,
                replaysExactly: await PhysicsReplay3d.replaysExactly(edited),
            },
            {
                divergedFrame: 1,
                replaysExactly: false,
            },
        );

        replay.destroy();
        world.destroy();
    });

    it('refuses hooks and pre-solve shapes while recording', async () => {
        const world = await PhysicsWorld3d.create();
        world.setGravity(downwardGravity);
        const platformDefinition = {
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
        } as const satisfies EntityPhysicsDefinition;
        function createPlatform() {
            return world.createBody({
                definition: platformDefinition,
                filter: touchingFilter,
                entityId: 1,
                bodyState: {},
            });
        }
        world.setHooks({
            preSolve() {
                return true;
            },
        });
        assert.throws(() => world.startRecording(), {
            matchMessage: 'A recording physics world cannot have hooks.',
        });
        world.setHooks({
            preSolve: undefined,
        });
        const platform = createPlatform();
        assert.throws(() => world.startRecording(), {
            matchMessage: 'cannot have shapes with oneWayDirection or enablePreSolve',
        });
        world.destroyBody(platform);

        world.startRecording();
        const ball = world.createBody({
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
                    y: 12,
                    z: 0,
                },
            },
        });
        const state = world.createPhysicsState({
            bodies: [
                ball,
            ],
            droppedBodies: [],
            joints: [],
        });
        world.setHooks({});
        [
            {
                refuse() {
                    world.startRecording();
                },
                message: 'The physics world is already recording.',
            },
            {
                refuse() {
                    world.setHooks({
                        mixFriction() {
                            return 1;
                        },
                    });
                },
                message: 'A recording physics world cannot have hooks.',
            },
            {
                refuse() {
                    createPlatform();
                },
                message: 'cannot have shapes with oneWayDirection',
            },
            {
                refuse() {
                    ball.setShapes([
                        {
                            type: ShapeType.Sphere,
                            radius: 1,
                            enablePreSolve: true,
                        },
                    ]);
                },
                message: 'cannot have shapes with oneWayDirection',
            },
            {
                refuse() {
                    world.restorePhysicsState({
                        state,
                        bodies: [
                            ball,
                        ],
                        joints: [],
                    });
                },
                message: 'cannot restore a physics state while the world is recording',
            },
        ].forEach((refusal) => {
            assert.throws(() => refusal.refuse(), {
                matchMessage: refusal.message,
            });
        });
        world.stopRecording();
        createPlatform();
        stepWorld(world, 30);

        assert.isAbove(ball.getPosition().y, 1);

        world.reset();
        world.startRecording();
        world.reset();
        assert.isFalse(world.isRecording());

        world.destroy();
    });
});
