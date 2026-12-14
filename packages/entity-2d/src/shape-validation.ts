import {recordingPreSolveMessage} from '@antha/entity-core';
import {type SelectFrom} from '@augment-vir/common';
import {type PhysicsMaterial, type PhysicsShapeDefinition, ShapeType} from './shape-definitions.js';

/**
 * The error message for a polygon whose points all lie on one line.
 *
 * @category Internal
 */
export const collinearPolygonMessage = 'Polygon points must not all lie on one line.';

/**
 * Box2D's `B2_MAX_POLYGON_VERTICES`.
 *
 * @category Internal
 */
export const maxPolygonPointCount = 8;

/** Box2D stores `userMaterialId` as 64 bits, but the bindings pass it as a signed 32-bit integer. */
const maxUserMaterialId = 2 ** 31 - 1;

/**
 * Throws for a `userMaterialId` that is not a whole number the bindings can pass to Box2D without
 * losing it.
 *
 * @category Internal
 */
export function assertValidUserMaterialId(
    material: Readonly<SelectFrom<PhysicsMaterial, {userMaterialId: true}>>,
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
 * Throws for shapes Box2D would reject, before any of the body is created.
 *
 * @category Internal
 * @throws Error describing the first invalid shape.
 */
export function assertValidShapes(
    shapes: ReadonlyArray<Readonly<PhysicsShapeDefinition>>,
    isRecording = false,
) {
    shapes.forEach((shape) => {
        assertValidUserMaterialId(shape.material || {});
        if (isRecording && (shape.oneWayDirection || shape.enablePreSolve)) {
            throw new Error(recordingPreSolveMessage);
        } else if (
            shape.type === ShapeType.Polygon &&
            (shape.points.length < 3 || shape.points.length > maxPolygonPointCount)
        ) {
            throw new Error(
                `A polygon needs 3 to ${maxPolygonPointCount} points, got ${shape.points.length}.`,
            );
        } else if (
            (shape.type === ShapeType.Box &&
                (shape.cornerRadius ?? 0) > Math.min(shape.width, shape.height) / 2) ||
            ((shape.type === ShapeType.Box || shape.type === ShapeType.Polygon) &&
                (shape.cornerRadius ?? 0) < 0)
        ) {
            throw new Error(
                `A ${shape.type} corner radius must be from 0 to half its smallest side, got ${shape.cornerRadius}.`,
            );
        } else if (shape.type === ShapeType.Chain) {
            const minimumCount = shape.isLoop ? 3 : 2;
            if (shape.points.length < minimumCount) {
                throw new Error(
                    `A chain${shape.isLoop ? ' loop' : ''} needs at least ${minimumCount} points, got ${shape.points.length}.`,
                );
            }
            const segmentCount = shape.isLoop ? shape.points.length : shape.points.length - 1;
            if (shape.segmentMaterials && shape.segmentMaterials.length !== segmentCount) {
                throw new Error(
                    `A chain with ${segmentCount} segments needs ${segmentCount} segment materials, got ${shape.segmentMaterials.length}.`,
                );
            }
            shape.segmentMaterials?.forEach((material) => {
                assertValidUserMaterialId(material);
            });
        }
    });
}
