import {BodyType} from '@antha/entity-core';
import {assert} from '@augment-vir/assert';
import {createArray} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {PhysicsWorld2d} from './physics-world.js';
import {ballDefinition, touchingFilter} from './physics-world.mock.js';
import {ShapeType, type PhysicsShapeDefinition} from './shape-definitions.js';

describe('shape validation', () => {
    it('rejects invalid shapes before creating the body', async () => {
        const world = await PhysicsWorld2d.create();
        const invalidShapes: ReadonlyArray<
            Readonly<{
                shape: PhysicsShapeDefinition[];
                message: string;
            }>
        > = [
            {
                shape: [
                    {
                        type: ShapeType.Polygon,
                        points: createArray(2, (index) => {
                            return {
                                x: index,
                                y: 0,
                            };
                        }),
                    },
                ],
                message: 'A polygon needs 3 to 8 points, got 2.',
            },
            {
                shape: [
                    {
                        type: ShapeType.Polygon,
                        points: createArray(9, (index) => {
                            return {
                                x: Math.cos(index),
                                y: Math.sin(index),
                            };
                        }),
                    },
                ],
                message: 'A polygon needs 3 to 8 points, got 9.',
            },
            {
                shape: [
                    {
                        type: ShapeType.Chain,
                        points: [
                            {
                                x: 0,
                                y: 0,
                            },
                        ],
                    },
                ],
                message: 'A chain needs at least 2 points, got 1.',
            },
            {
                shape: [
                    {
                        type: ShapeType.Chain,
                        isLoop: true,
                        points: createArray(2, (index) => {
                            return {
                                x: index,
                                y: 0,
                            };
                        }),
                    },
                ],
                message: 'A chain loop needs at least 3 points, got 2.',
            },
        ];

        invalidShapes.forEach(({shape, message}) => {
            assert.throws(
                () => {
                    return world.createBody({
                        definition: {
                            type: BodyType.Static,
                            shapes: shape,
                        },
                        filter: touchingFilter,
                        entityId: 1,
                        bodyState: {},
                    });
                },
                {
                    matchMessage: message,
                },
            );
        });
        world.destroy();
    });

    it('rejects mismatched chain segment materials and negative corner radii', async () => {
        const world = await PhysicsWorld2d.create();
        const invalidShapes = [
            {
                shape: {
                    type: ShapeType.Chain,
                    isLoop: true,
                    points: createArray(3, (index) => {
                        return {
                            x: index,
                            y: index % 2,
                        };
                    }),
                    segmentMaterials: [{}],
                },
                message: 'A chain with 3 segments needs 3 segment materials, got 1.',
            },
            {
                shape: {
                    type: ShapeType.Polygon,
                    cornerRadius: -1,
                    points: createArray(3, (index) => {
                        return {
                            x: index,
                            y: index % 2,
                        };
                    }),
                },
                message:
                    'A polygon corner radius must be from 0 to half its smallest side, got -1.',
            },
        ] as const satisfies ReadonlyArray<{
            shape: PhysicsShapeDefinition;
            message: string;
        }>;

        invalidShapes.forEach(({shape, message}) => {
            assert.throws(
                () => {
                    world.createBody({
                        definition: {
                            type: BodyType.Static,
                            shapes: [shape],
                        },
                        filter: touchingFilter,
                        entityId: 1,
                        bodyState: {},
                    });
                },
                {
                    matchMessage: message,
                },
            );
        });
        world.destroy();
    });

    it('rejects user material ids that are not 32-bit whole numbers', async () => {
        const world = await PhysicsWorld2d.create();
        const body = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {},
        });
        const errors = [
            () => {
                body.setMaterial({
                    userMaterialId: -1,
                });
            },
            () => {
                body.setShapes([
                    {
                        type: ShapeType.Circle,
                        radius: 1,
                        material: {
                            userMaterialId: 1.5,
                        },
                    },
                ]);
            },
            () => {
                body.setShapes([
                    {
                        type: ShapeType.Chain,
                        points: [
                            {
                                x: 0,
                                y: 0,
                            },
                            {
                                x: 1,
                                y: 0,
                            },
                        ],
                        segmentMaterials: [
                            {
                                userMaterialId: 2 ** 31,
                            },
                        ],
                    },
                ]);
            },
        ].map((callback) => {
            try {
                callback();
                return undefined;
            } catch (error) {
                return (error as Error).message;
            }
        });

        assert.deepEquals(errors, [
            'A userMaterialId must be a whole number from 0 to 2147483647, got -1.',
            'A userMaterialId must be a whole number from 0 to 2147483647, got 1.5.',
            'A userMaterialId must be a whole number from 0 to 2147483647, got 2147483648.',
        ]);
        world.destroy();
    });
});
