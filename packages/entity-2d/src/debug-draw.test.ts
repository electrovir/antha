import {BodyType} from '@antha/entity-core';
import {assert} from '@augment-vir/assert';
import {getObjectTypedValues, mapObjectValues} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {JointType} from './joint-settings.js';
import {PhysicsWorld2d} from './physics-world.js';
import {createJoinedPair, createWall, roundCoords, touchingFilter} from './physics-world.mock.js';
import {ShapeType} from './shape-definitions.js';

describe('drawDebug', () => {
    it('draws only the enabled parts of the world', async () => {
        const world = await PhysicsWorld2d.create();
        createWall(world);
        createJoinedPair(world, {
            type: JointType.Weld,
        });
        createJoinedPair(world, {
            type: JointType.Revolute,
        });
        world.createBody({
            definition: {
                type: BodyType.Static,
                shapes: [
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
                    },
                ],
            },
            filter: touchingFilter,
            entityId: 4,
            bodyState: {
                position: {
                    x: 0,
                    y: 10,
                },
            },
        });
        const shapes = world.drawDebug({
            drawShapes: true,
        });
        world.step(1 / 60);
        const everything = world.drawDebug({
            drawContacts: true,
            drawAnchorA: true,
            drawShapes: true,
            drawChainNormals: true,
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
            {
                wall: shapes.solidPolygons.map((polygon) => polygon.vertices.map(roundCoords)),
                ballCenters: shapes.solidCircles.map((circle) => roundCoords(circle.center)),
                capsules: shapes.solidCapsules.map((capsule) => {
                    return {
                        start: roundCoords(capsule.start),
                        end: roundCoords(capsule.end),
                        radius: capsule.radius,
                    };
                }),
                lineCount: shapes.lines.length,
            },
            {
                wall: [
                    [
                        {
                            x: 4,
                            y: -1,
                        },
                        {
                            x: 6,
                            y: -1,
                        },
                        {
                            x: 6,
                            y: 1,
                        },
                        {
                            x: 4,
                            y: 1,
                        },
                    ],
                ],
                ballCenters: [
                    {
                        x: 4,
                        y: 0,
                    },
                    {
                        x: 4,
                        y: 0,
                    },
                ],
                capsules: [
                    {
                        start: {
                            x: -1,
                            y: 10,
                        },
                        end: {
                            x: 1,
                            y: 10,
                        },
                        radius: 0.5,
                    },
                ],
                lineCount: 0,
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
                        },
                        upper: {
                            x: 101,
                            y: 101,
                        },
                    },
                }),
                (key, drawn) => drawn.length,
            ),
            mapObjectValues(world.drawDebug({}), () => 0),
        );
        assert.isTrue(getObjectTypedValues(everything).every((drawn) => drawn.length > 0));
        assert.isTrue(everything.strings.every((drawn) => drawn.text.length > 0));

        world.destroy();
    });
});
