import {BodyType} from '@antha/entity-core';
import {assert} from '@augment-vir/assert';
import {createArray} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {PhysicsWorld3d} from './physics-world.js';
import {touchingFilter} from './physics-world.mock.js';
import {ShapeType, type EntityPhysicsDefinition} from './shape-definitions.js';

describe('shape validation', () => {
    it('rejects capsules shorter than their width', async () => {
        const world = await PhysicsWorld3d.create();

        assert.throws(
            () => {
                return world.createBody({
                    definition: {
                        type: BodyType.Dynamic,
                        shapes: [
                            {
                                type: ShapeType.Capsule,
                                radius: 1,
                                height: 1,
                            },
                        ],
                    },
                    filter: touchingFilter,
                    entityId: 1,
                    bodyState: {},
                });
            },
            {
                matchMessage: 'Capsule height (1) must be at least twice its radius (1).',
            },
        );
        world.destroy();
    });

    it('rejects shapes with sizes that are not positive', async () => {
        const world = await PhysicsWorld3d.create();

        assert.throws(
            () => {
                return world.createBody({
                    definition: {
                        type: BodyType.Dynamic,
                        shapes: [
                            {
                                type: ShapeType.Sphere,
                                radius: -1,
                            },
                        ],
                    },
                    filter: touchingFilter,
                    entityId: 1,
                    bodyState: {},
                });
            },
            {
                matchMessage: "A sphere shape's radius must be a finite number above 0, got -1.",
            },
        );
        assert.throws(
            () => {
                return world.createBody({
                    definition: {
                        type: BodyType.Dynamic,
                        shapes: [
                            {
                                type: ShapeType.Box,
                                width: 1,
                                height: Number.NaN,
                                depth: 1,
                            },
                        ],
                    },
                    filter: touchingFilter,
                    entityId: 1,
                    bodyState: {},
                });
            },
            {
                matchMessage: "A box shape's height must be a finite number above 0, got NaN.",
            },
        );
        world.destroy();
    });

    it('rejects invalid shapes before creating the body', async () => {
        const world = await PhysicsWorld3d.create();
        const flatSquare = {
            vertices: [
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
                    y: 0,
                    z: 1,
                },
            ],
            triangles: [
                [
                    0,
                    1,
                    2,
                ],
            ],
        } as const;
        const flatHeights = createArray(2, () => {
            return [
                0,
                0,
            ];
        });
        const invalidShapes: ReadonlyArray<
            Readonly<{
                definition: EntityPhysicsDefinition;
                message: string;
            }>
        > = [
            {
                definition: {
                    type: BodyType.Dynamic,
                    shapes: [
                        {
                            type: ShapeType.Mesh,
                            ...flatSquare,
                        },
                    ],
                },
                message: 'A mesh shape is only allowed on a static body.',
            },
            {
                definition: {
                    type: BodyType.Static,
                    shapes: [
                        {
                            type: ShapeType.Mesh,
                            ...flatSquare,
                            triangleMaterials: [],
                        },
                    ],
                },
                message: 'A mesh with 1 triangles needs 1 triangle materials, got 0.',
            },
            {
                definition: {
                    type: BodyType.Static,
                    shapes: [
                        {
                            type: ShapeType.Compound,
                            children: [
                                {
                                    type: ShapeType.Mesh,
                                    vertices: flatSquare.vertices,
                                    triangles: createArray(5, () => flatSquare.triangles[0]),
                                    triangleMaterials: createArray(5, (index) => {
                                        return {
                                            friction: index,
                                        };
                                    }),
                                },
                            ],
                        },
                    ],
                },
                message: 'This mesh can have at most 4 different triangle materials, got 5.',
            },
            {
                definition: {
                    type: BodyType.Static,
                    shapes: [
                        {
                            type: ShapeType.Compound,
                            children: [],
                        },
                    ],
                },
                message: 'A compound needs at least 1 child.',
            },
            {
                definition: {
                    type: BodyType.Static,
                    shapes: [
                        {
                            type: ShapeType.HeightField,
                            heights: flatHeights,
                            scale: {
                                x: 1,
                                y: 1,
                                z: 1,
                            },
                            cellMaterials: [
                                [
                                    {},
                                ],
                                [
                                    {},
                                ],
                            ],
                        },
                    ],
                },
                message:
                    'Height field cell materials must be 1 rows of 1, one less than the heights each way.',
            },
            {
                definition: {
                    type: BodyType.Static,
                    shapes: [
                        {
                            type: ShapeType.HeightField,
                            heights: flatHeights,
                            scale: {
                                x: 1,
                                y: 1,
                                z: 1,
                            },
                            heightRange: {
                                minimum: 1,
                                maximum: 0,
                            },
                        },
                    ],
                },
                message: 'Height field height range minimum (1) must not be above its maximum (0).',
            },
            {
                definition: {
                    type: BodyType.Static,
                    shapes: [
                        {
                            type: ShapeType.HeightField,
                            heights: createArray(17, () => createArray(17, () => 0)),
                            scale: {
                                x: 1,
                                y: 1,
                                z: 1,
                            },
                            cellMaterials: createArray(16, (row) => {
                                return createArray(16, (column) => {
                                    return {
                                        friction: row * 16 + column,
                                    };
                                });
                            }),
                        },
                    ],
                },
                message: 'A height field can have at most 255 different cell materials, got 256.',
            },
            {
                definition: {
                    type: BodyType.Static,
                    shapes: [
                        {
                            type: ShapeType.HeightField,
                            heights: flatHeights,
                            scale: {
                                x: 1,
                                y: 1,
                                z: 1,
                            },
                            holes: [
                                {
                                    row: 0,
                                    column: 1,
                                },
                            ],
                        },
                    ],
                },
                message: 'Height field hole at row 0, column 1 is not a cell.',
            },
            {
                definition: {
                    type: BodyType.Dynamic,
                    shapes: [
                        {
                            type: ShapeType.Hull,
                            points: flatSquare.vertices,
                        },
                    ],
                },
                message: 'A hull needs at least 4 points, got 3.',
            },
            {
                definition: {
                    type: BodyType.Static,
                    shapes: [
                        {
                            type: ShapeType.Mesh,
                            vertices: flatSquare.vertices,
                            triangles: [],
                        },
                    ],
                },
                message: 'A mesh needs at least 3 vertices and 1 triangle.',
            },
            {
                definition: {
                    type: BodyType.Static,
                    shapes: [
                        {
                            type: ShapeType.Mesh,
                            vertices: flatSquare.vertices,
                            triangles: [
                                [
                                    0,
                                    1,
                                    3,
                                ],
                            ],
                        },
                    ],
                },
                message: 'Mesh triangle index 3 is not a vertex index from 0 to 2.',
            },
            {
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
                                ],
                            ],
                            scale: {
                                x: 1,
                                y: 1,
                                z: 1,
                            },
                        },
                    ],
                },
                message:
                    'Height field heights must be at least 2 rows of the same length, each at least 2 long.',
            },
            {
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
                                    0,
                                ],
                            ],
                            scale: {
                                x: 1,
                                y: 0,
                                z: 1,
                            },
                        },
                    ],
                },
                message: 'Every height field scale component must be positive.',
            },
            {
                definition: {
                    type: BodyType.Static,
                    shapes: [
                        {
                            type: ShapeType.HeightField,
                            heights: [],
                            scale: {
                                x: 1,
                                y: 1,
                                z: 1,
                            },
                        },
                    ],
                },
                message:
                    'Height field heights must be at least 2 rows of the same length, each at least 2 long.',
            },
        ];

        invalidShapes.forEach(({definition, message}) => {
            assert.throws(
                () => {
                    return world.createBody({
                        definition,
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

    it('rejects user material ids that floats cannot hold exactly', async () => {
        const world = await PhysicsWorld3d.create();
        const body = world.createBody({
            definition: {
                type: BodyType.Static,
            },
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
                        type: ShapeType.Sphere,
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
                        type: ShapeType.Mesh,
                        vertices: [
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
                        triangleMaterials: [
                            {
                                userMaterialId: 2 ** 24 + 1,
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
            'A userMaterialId must be a whole number from 0 to 16777216, got -1.',
            'A userMaterialId must be a whole number from 0 to 16777216, got 1.5.',
            'A userMaterialId must be a whole number from 0 to 16777216, got 16777217.',
        ]);
        world.destroy();
    });
});
