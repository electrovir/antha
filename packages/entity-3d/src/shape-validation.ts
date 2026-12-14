import {BodyType, recordingPreSolveMessage} from '@antha/entity-core';
import {getObjectTypedEntries, type SelectFrom} from '@augment-vir/common';
import {
    countSurfaceMaterials,
    maxCompoundMeshMaterialCount,
    maxHeightFieldMaterialCount,
    maxMeshMaterialCount,
} from './shape-creators.js';
import {
    type CompoundChildDefinition,
    type PhysicsShapeDefinition,
    ShapeType,
    type SurfaceMaterial,
} from './shape-definitions.js';

/**
 * Throws for a geometry Box3D would reject or crash on.
 *
 * @throws Error describing what is invalid.
 */
function assertValidGeometry(
    shape: Readonly<PhysicsShapeDefinition | CompoundChildDefinition>,
    maxMaterialCount: number,
) {
    assertValidUserMaterialId(shape.material || {});
    const sizes: Partial<Record<'radius' | 'width' | 'height' | 'depth', number>> =
        shape.type === ShapeType.Sphere ||
        shape.type === ShapeType.Box ||
        shape.type === ShapeType.Capsule
            ? shape
            : {};
    const invalidSizeKey = (
        [
            'radius',
            'width',
            'height',
            'depth',
        ] as const
    ).find((key) => {
        return key in sizes && !(Number.isFinite(sizes[key]) && Number(sizes[key]) > 0);
    });
    if (invalidSizeKey) {
        throw new Error(
            `A ${shape.type} shape's ${invalidSizeKey} must be a finite number above 0, got ${String(sizes[invalidSizeKey])}.`,
        );
    } else if (shape.type === ShapeType.Capsule && shape.height < shape.radius * 2) {
        throw new Error(
            `Capsule height (${shape.height}) must be at least twice its radius (${shape.radius}).`,
        );
    } else if (shape.type === ShapeType.Hull && shape.points.length < 4) {
        throw new Error(`A hull needs at least 4 points, got ${shape.points.length}.`);
    } else if (shape.type === ShapeType.Mesh) {
        const vertexCount = shape.vertices.length;
        if (vertexCount < 3 || !shape.triangles.length) {
            throw new Error('A mesh needs at least 3 vertices and 1 triangle.');
        }
        const invalidIndex = shape.triangles
            .flat()
            .find((index) => !Number.isInteger(index) || index < 0 || index >= vertexCount);
        if (invalidIndex != undefined) {
            throw new Error(
                `Mesh triangle index ${invalidIndex} is not a vertex index from 0 to ${vertexCount - 1}.`,
            );
        } else if (
            shape.triangleMaterials &&
            shape.triangleMaterials.length !== shape.triangles.length
        ) {
            throw new Error(
                `A mesh with ${shape.triangles.length} triangles needs ${shape.triangles.length} triangle materials, got ${shape.triangleMaterials.length}.`,
            );
        }
        shape.triangleMaterials?.forEach(assertValidUserMaterialId);
        const materialCount = countSurfaceMaterials(shape.triangleMaterials || []);
        if (materialCount > maxMaterialCount) {
            throw new Error(
                `This mesh can have at most ${maxMaterialCount} different triangle materials, got ${materialCount}.`,
            );
        }
    }
}

/** Box3D stores `userMaterialId` as 64 bits, but the bindings pass it as a float. */
const maxUserMaterialId = 2 ** 24;

/**
 * Throws for a `userMaterialId` that is not a whole number the bindings can pass to Box3D without
 * losing it.
 *
 * @category Internal
 */
export function assertValidUserMaterialId(
    material: Readonly<SelectFrom<SurfaceMaterial, {userMaterialId: true}>>,
) {
    if (
        material.userMaterialId != undefined &&
        !(
            Number.isInteger(material.userMaterialId) &&
            material.userMaterialId >= 0 &&
            material.userMaterialId <= maxUserMaterialId
        )
    ) {
        throw new Error(
            `A userMaterialId must be a whole number from 0 to ${maxUserMaterialId}, got ${material.userMaterialId}.`,
        );
    }
}

/**
 * Throws for shapes Box3D would reject or crash on, before any of them are created.
 *
 * @category Internal
 * @throws Error describing the first invalid shape.
 */
export function assertValidShapes({
    shapes,
    bodyType,
    isRecording,
}: Readonly<{
    shapes: ReadonlyArray<Readonly<PhysicsShapeDefinition>>;
    bodyType: BodyType;
    isRecording: boolean;
}>) {
    shapes.forEach((shape) => {
        if (isRecording && (shape.oneWayDirection || shape.enablePreSolve)) {
            throw new Error(recordingPreSolveMessage);
        } else if (
            bodyType !== BodyType.Static &&
            (shape.type === ShapeType.Mesh ||
                shape.type === ShapeType.HeightField ||
                shape.type === ShapeType.Compound)
        ) {
            throw new Error(`A ${shape.type} shape is only allowed on a static body.`);
        }
        assertValidShape(shape);
    });
}

/**
 * @category Internal
 * @throws Error describing what is invalid about the shape.
 */
export function assertValidShape(shape: Readonly<PhysicsShapeDefinition>) {
    assertValidGeometry(shape, maxMeshMaterialCount);
    if (shape.type === ShapeType.HeightField) {
        assertValidHeightField(shape);
    } else if (shape.type === ShapeType.Compound) {
        if (!shape.children.length) {
            throw new Error('A compound needs at least 1 child.');
        }
        shape.children.forEach((child) => {
            assertValidGeometry(child, maxCompoundMeshMaterialCount);
        });
    }
}

/** @throws Error describing what is invalid about the height field. */
function assertValidHeightField(
    shape: Readonly<Extract<PhysicsShapeDefinition, {type: ShapeType.HeightField}>>,
) {
    const columnCount = shape.heights[0]?.length ?? 0;
    if (
        shape.heights.length < 2 ||
        columnCount < 2 ||
        shape.heights.some((row) => row.length !== columnCount)
    ) {
        throw new Error(
            'Height field heights must be at least 2 rows of the same length, each at least 2 long.',
        );
    } else if (shape.scale.x <= 0 || shape.scale.y <= 0 || shape.scale.z <= 0) {
        throw new Error('Every height field scale component must be positive.');
    } else if (
        shape.cellMaterials &&
        (shape.cellMaterials.length !== shape.heights.length - 1 ||
            shape.cellMaterials.some((row) => row.length !== columnCount - 1))
    ) {
        throw new Error(
            `Height field cell materials must be ${shape.heights.length - 1} rows of ${columnCount - 1}, one less than the heights each way.`,
        );
    } else if (shape.heightRange && shape.heightRange.minimum > shape.heightRange.maximum) {
        throw new Error(
            `Height field height range minimum (${shape.heightRange.minimum}) must not be above its maximum (${shape.heightRange.maximum}).`,
        );
    }
    shape.cellMaterials?.flat().forEach(assertValidUserMaterialId);
    const materialCount = countSurfaceMaterials(shape.cellMaterials?.flat() || []);
    if (materialCount > maxHeightFieldMaterialCount) {
        throw new Error(
            `A height field can have at most ${maxHeightFieldMaterialCount} different cell materials, got ${materialCount}.`,
        );
    }
    const invalidHole = shape.holes?.find((hole) => {
        return (
            !Number.isInteger(hole.row) ||
            !Number.isInteger(hole.column) ||
            hole.row < 0 ||
            hole.column < 0 ||
            hole.row >= shape.heights.length - 1 ||
            hole.column >= columnCount - 1
        );
    });
    if (invalidHole) {
        throw new Error(
            `Height field hole at row ${invalidHole.row}, column ${invalidHole.column} is not a cell.`,
        );
    }
}

/**
 * @category Internal
 * @throws Error naming the first value that isn't a positive number.
 */
export function assertPositive(values: Readonly<Record<string, number>>) {
    getObjectTypedEntries(values).forEach(
        ([
            name,
            value,
        ]) => {
            if (Number.isNaN(value) || value <= 0) {
                throw new Error(`${name} must be positive, got ${value}.`);
            }
        },
    );
}

/**
 * @category Internal
 * @throws Error naming the first value that isn't a positive whole number.
 */
export function assertPositiveWholeNumbers(values: Readonly<Record<string, number>>) {
    getObjectTypedEntries(values).forEach(
        ([
            name,
            value,
        ]) => {
            if (!Number.isInteger(value) || value < 1) {
                throw new Error(`${name} must be a positive whole number, got ${value}.`);
            }
        },
    );
}

/**
 * @category Internal
 * @throws Error unless `value` is a whole number from `minimum` to `maximum`.
 */
export function assertWholeNumberInRange({
    name,
    value,
    minimum,
    maximum,
}: Readonly<{
    name: string;
    value: number;
    minimum: number;
    maximum: number;
}>) {
    if (!Number.isInteger(value) || value < minimum || value > maximum) {
        throw new Error(
            `${name} must be a whole number from ${minimum} to ${maximum}, got ${value}.`,
        );
    }
}

/**
 * Box3D's `B3_HULL_LIMIT`.
 *
 * @category Internal
 */
export const maxHullVertexCount = 255;
