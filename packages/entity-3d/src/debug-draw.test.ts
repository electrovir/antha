import {BodyType} from '@antha/entity-core';
import {assert} from '@augment-vir/assert';
import {createArray, mapObjectValues} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {JointType} from './joint-settings.js';
import {PhysicsWorld3d} from './physics-world.js';
import {
    createJoinedPair,
    createWall,
    downwardGravity,
    roundCoords,
    stepWorld,
    touchingFilter,
} from './physics-world.mock.js';
import {ShapeType} from './shape-definitions.js';

describe('drawDebug', () => {
    it('draws only the enabled parts of the world', async () => {
        const world = await PhysicsWorld3d.create();
        world.setGravity(downwardGravity);
        createWall(world);
        createJoinedPair(world, {
            type: JointType.Weld,
        });
        createJoinedPair(world, {
            type: JointType.Revolute,
        });
        const flatSquare = {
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
        } as const;
        world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
                    {
                        type: ShapeType.Mesh,
                        ...flatSquare,
                    },
                    {
                        type: ShapeType.HeightField,
                        heights: createArray(3, () => {
                            return [
                                0,
                                0,
                                0,
                            ];
                        }),
                        scale: {
                            x: 1,
                            y: 1,
                            z: 1,
                        },
                    },
                    {
                        type: ShapeType.Compound,
                        children: [
                            {
                                type: ShapeType.Sphere,
                                radius: 1,
                            },
                            {
                                type: ShapeType.Capsule,
                                radius: 0.5,
                                height: 4,
                                offset: {
                                    x: 4,
                                    y: 0,
                                    z: 0,
                                },
                            },
                            {
                                type: ShapeType.Box,
                                width: 2,
                                height: 2,
                                depth: 2,
                                offset: {
                                    x: 8,
                                    y: 0,
                                    z: 0,
                                },
                            },
                            {
                                type: ShapeType.Mesh,
                                ...flatSquare,
                                offset: {
                                    x: 12,
                                    y: 0,
                                    z: 0,
                                },
                            },
                        ],
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 4,
            bodyState: {
                position: {
                    x: 0,
                    y: -20,
                    z: 0,
                },
            },
        });
        world.createBody({
            definition: {
                type: BodyType.Dynamic,
                shapes: [
                    {
                        type: ShapeType.Capsule,
                        radius: 0.5,
                        height: 4,
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 5,
            bodyState: {
                position: {
                    x: 5,
                    y: 3.5,
                    z: 0,
                },
            },
        });
        const shapes = world.drawDebug({
            drawShapes: true,
        });
        stepWorld(world, 2);
        const everything = world.drawDebug({
            drawContacts: true,
            drawAnchorA: true,
            drawShapes: true,
            drawJoints: true,
            drawJointExtras: true,
            drawBounds: true,
            drawMass: true,
            drawBodyNames: true,
            drawGraphColors: true,
            drawContactFeatures: true,
            drawContactNormals: true,
            drawContactForces: true,
            drawFrictionForces: true,
            drawIslands: true,
        });

        assert.deepEquals(
            shapes.shapes.map((shape) => {
                return {
                    owner: shape.owner,
                    position: roundCoords(shape.transform.position),
                    spheres: shape.spheres.map((sphere) => {
                        return {
                            center: roundCoords(sphere.center),
                            radius: sphere.radius,
                        };
                    }),
                    capsules: shape.capsules.map((capsule) => {
                        return {
                            start: roundCoords(capsule.start),
                            end: roundCoords(capsule.end),
                            radius: capsule.radius,
                        };
                    }),
                    triangleCount: shape.triangles.length,
                };
            }),
            [
                {
                    owner: 4,
                    position: {
                        x: 0,
                        y: -20,
                        z: 0,
                    },
                    spheres: [
                        {
                            center: {
                                x: 0,
                                y: 0,
                                z: 0,
                            },
                            radius: 1,
                        },
                    ],
                    capsules: [
                        {
                            start: {
                                x: 4,
                                y: -1.5,
                                z: 0,
                            },
                            end: {
                                x: 4,
                                y: 1.5,
                                z: 0,
                            },
                            radius: 0.5,
                        },
                    ],
                    triangleCount: 14,
                },
                {
                    owner: 4,
                    position: {
                        x: 0,
                        y: -20,
                        z: 0,
                    },
                    spheres: [],
                    capsules: [],
                    triangleCount: 8,
                },
                {
                    owner: 4,
                    position: {
                        x: 0,
                        y: -20,
                        z: 0,
                    },
                    spheres: [],
                    capsules: [],
                    triangleCount: 2,
                },
                {
                    owner: 3,
                    position: {
                        x: 5,
                        y: 0,
                        z: 0,
                    },
                    spheres: [],
                    capsules: [],
                    triangleCount: 12,
                },
                {
                    owner: 5,
                    position: {
                        x: 5,
                        y: 3.5,
                        z: 0,
                    },
                    spheres: [],
                    capsules: [
                        {
                            start: {
                                x: 0,
                                y: -1.5,
                                z: 0,
                            },
                            end: {
                                x: 0,
                                y: 1.5,
                                z: 0,
                            },
                            radius: 0.5,
                        },
                    ],
                    triangleCount: 0,
                },
                {
                    owner: 2,
                    position: {
                        x: 4,
                        y: 0,
                        z: 0,
                    },
                    spheres: [
                        {
                            center: {
                                x: 0,
                                y: 0,
                                z: 0,
                            },
                            radius: 1,
                        },
                    ],
                    capsules: [],
                    triangleCount: 0,
                },
                {
                    owner: 2,
                    position: {
                        x: 4,
                        y: 0,
                        z: 0,
                    },
                    spheres: [
                        {
                            center: {
                                x: 0,
                                y: 0,
                                z: 0,
                            },
                            radius: 1,
                        },
                    ],
                    capsules: [],
                    triangleCount: 0,
                },
            ],
        );
        assert.deepEquals(
            mapObjectValues(everything, (key, drawn) => drawn.length),
            {
                shapes: 7,
                segments: 5,
                transforms: 3,
                points: 2,
                spheres: 0,
                capsules: 0,
                bounds: 10,
                boxes: 2,
                strings: 5,
            },
        );
        assert.deepEquals(
            mapObjectValues(
                world.drawDebug({
                    drawShapes: true,
                    bounds: {
                        lower: {
                            x: 100,
                            y: 100,
                            z: 100,
                        },
                        upper: {
                            x: 101,
                            y: 101,
                            z: 101,
                        },
                    },
                }),
                (key, drawn) => drawn.length,
            ),
            mapObjectValues(world.drawDebug({}), () => 0),
        );
        assert.deepEquals(
            world
                .drawDebug({
                    drawShapes: true,
                    mask: 0n,
                })
                .shapes.map((shape) => shape.owner),
            [],
        );
        assert.isTrue(everything.strings.every((drawn) => drawn.text.length > 0));

        world.destroy();
    });
});
