import {type CollisionFilter} from '@antha/entity-core';
import {type Coords} from '@augment-vir/common';
import {type Box2dId} from './body-state.js';
import {writePoints} from './box2d-bindings.js';
import {type MainModule as Box2dModule} from './box2d/box2d.mjs';
import {
    type CastShapeDefinition,
    type CastShapeType,
    type PhysicsMaterial,
    type PhysicsShapeDefinition,
    ShapeType,
} from './shape-definitions.js';
import {assertValidShapes, collinearPolygonMessage} from './shape-validation.js';

type ShapeCreatorParams<Shape extends PhysicsShapeDefinition> = {
    box2d: Box2dModule;
    bodyId: Readonly<Box2dId>;
    shape: Readonly<Shape>;
    materialOverride: Readonly<PhysicsMaterial>;
};

const shapeCreators: {
    [Type in ShapeType]: (
        params: Readonly<ShapeCreatorParams<Extract<PhysicsShapeDefinition, {type: Type}>>>,
    ) => void;
} = {
    [ShapeType.Circle]({box2d, bodyId, shape}) {
        box2d._addCircle(
            bodyId.index,
            bodyId.tag,
            shape.offset?.x ?? 0,
            shape.offset?.y ?? 0,
            shape.radius,
        );
    },
    [ShapeType.Capsule]({box2d, bodyId, shape}) {
        box2d._addCapsule(
            bodyId.index,
            bodyId.tag,
            shape.center1.x + (shape.offset?.x ?? 0),
            shape.center1.y + (shape.offset?.y ?? 0),
            shape.center2.x + (shape.offset?.x ?? 0),
            shape.center2.y + (shape.offset?.y ?? 0),
            shape.radius,
        );
    },
    [ShapeType.Segment]({box2d, bodyId, shape}) {
        box2d._addSegment(
            bodyId.index,
            bodyId.tag,
            shape.point1.x + (shape.offset?.x ?? 0),
            shape.point1.y + (shape.offset?.y ?? 0),
            shape.point2.x + (shape.offset?.x ?? 0),
            shape.point2.y + (shape.offset?.y ?? 0),
        );
    },
    [ShapeType.Box]({box2d, bodyId, shape}) {
        const cornerRadius = shape.cornerRadius ?? 0;
        box2d._addBox(
            bodyId.index,
            bodyId.tag,
            shape.offset?.x ?? 0,
            shape.offset?.y ?? 0,
            shape.width / 2 - cornerRadius,
            shape.height / 2 - cornerRadius,
            cornerRadius,
        );
    },
    [ShapeType.Polygon]({box2d, bodyId, shape}) {
        writePoints(box2d, shape.points, shape.offset);
        if (
            !box2d._addPolygon(
                bodyId.index,
                bodyId.tag,
                shape.points.length,
                shape.cornerRadius ?? 0,
            )
        ) {
            throw new Error(collinearPolygonMessage);
        }
    },
    [ShapeType.Chain]({box2d, bodyId, shape, materialOverride}) {
        const segmentMaterials = shape.segmentMaterials || [];
        const floats = [
            ...shape.points.flatMap((point) => {
                return [
                    point.x + (shape.offset?.x ?? 0),
                    point.y + (shape.offset?.y ?? 0),
                ];
            }),
            ...segmentMaterials.flatMap((material) => {
                return [
                    materialOverride.friction ?? material.friction ?? Number.NaN,
                    materialOverride.restitution ?? material.restitution ?? Number.NaN,
                    materialOverride.rollingResistance ?? material.rollingResistance ?? Number.NaN,
                    materialOverride.tangentSpeed ?? material.tangentSpeed ?? Number.NaN,
                ];
            }),
        ];
        const pointer = box2d._reserveInput(
            (floats.length + segmentMaterials.length) * Float32Array.BYTES_PER_ELEMENT,
        );
        box2d.HEAPF32.set(floats, pointer / Float32Array.BYTES_PER_ELEMENT);
        box2d.HEAP32.set(
            segmentMaterials.map((material) => {
                return materialOverride.userMaterialId ?? material.userMaterialId ?? -1;
            }),
            pointer / Int32Array.BYTES_PER_ELEMENT + floats.length,
        );
        box2d._addChain(
            bodyId.index,
            bodyId.tag,
            shape.points.length,
            Number(!!shape.isLoop),
            shape.segmentMaterials?.length ?? 0,
        );
    },
};

/**
 * Adds shapes to a body. Values in `materialOverride` replace the shapes' own material values.
 *
 * @category Internal
 * @throws Error if Box2D rejects a polygon. Call {@link assertValidShapes} first to catch the rest.
 */
export function addShapes({
    box2d,
    bodyId,
    shapes,
    materialOverride,
    filter,
    entityId,
    enableHitEvents,
}: Readonly<{
    box2d: Box2dModule;
    bodyId: Readonly<Box2dId>;
    shapes: ReadonlyArray<Readonly<PhysicsShapeDefinition>>;
    materialOverride: Readonly<PhysicsMaterial>;
    filter: Readonly<CollisionFilter>;
    entityId: number;
    enableHitEvents: boolean;
}>) {
    shapes.forEach((shape) => {
        box2d._setShapeDefinition(
            filter.category,
            filter.mask,
            shape.collisionGroup ?? 0,
            entityId,
            materialOverride.density ?? shape.material?.density ?? Number.NaN,
            materialOverride.friction ?? shape.material?.friction ?? Number.NaN,
            materialOverride.restitution ?? shape.material?.restitution ?? Number.NaN,
            materialOverride.rollingResistance ?? shape.material?.rollingResistance ?? Number.NaN,
            materialOverride.tangentSpeed ?? shape.material?.tangentSpeed ?? Number.NaN,
            materialOverride.userMaterialId ?? shape.material?.userMaterialId ?? -1,
            Number(!!shape.isSensor),
            Number(enableHitEvents),
            Number(!!shape.enableCustomFiltering),
            Number(!!shape.enablePreSolve),
            shape.oneWayDirection?.x ?? Number.NaN,
            shape.oneWayDirection?.y ?? Number.NaN,
        );
        (
            shapeCreators[shape.type] satisfies (typeof shapeCreators)[ShapeType] as (
                params: Readonly<ShapeCreatorParams<PhysicsShapeDefinition>>,
            ) => void
        )({
            box2d,
            bodyId,
            shape,
            materialOverride,
        });
    });
}

/** Points around the cast shape's position, before its rotation, plus the radius that rounds them. */
const castShapeProxies: {
    [Type in CastShapeType]: (shape: Readonly<Extract<CastShapeDefinition, {type: Type}>>) => {
        points: ReadonlyArray<Readonly<Coords>>;
        radius: number;
    };
} = {
    [ShapeType.Circle](shape) {
        return {
            points: [
                {
                    x: 0,
                    y: 0,
                },
            ],
            radius: shape.radius,
        };
    },
    [ShapeType.Capsule](shape) {
        return {
            points: [
                shape.center1,
                shape.center2,
            ],
            radius: shape.radius,
        };
    },
    [ShapeType.Segment](shape) {
        return {
            points: [
                shape.point1,
                shape.point2,
            ],
            radius: 0,
        };
    },
    [ShapeType.Box](shape) {
        const cornerRadius = shape.cornerRadius ?? 0;
        const halfWidth = shape.width / 2 - cornerRadius;
        const halfHeight = shape.height / 2 - cornerRadius;
        return {
            points: [
                {
                    x: -halfWidth,
                    y: -halfHeight,
                },
                {
                    x: halfWidth,
                    y: -halfHeight,
                },
                {
                    x: halfWidth,
                    y: halfHeight,
                },
                {
                    x: -halfWidth,
                    y: halfHeight,
                },
            ],
            radius: cornerRadius,
        };
    },
    [ShapeType.Polygon](shape) {
        return {
            points: shape.points,
            radius: shape.cornerRadius ?? 0,
        };
    },
};

/**
 * @category Internal
 * @throws Error if the shape is invalid.
 */
export function readCastShapeProxy(shape: Readonly<CastShapeDefinition>) {
    assertValidShapes([shape]);
    return (
        castShapeProxies[shape.type] satisfies (shape: any) => unknown as (
            shape: Readonly<CastShapeDefinition>,
        ) => ReturnType<(typeof castShapeProxies)[CastShapeType]>
    )(shape);
}

/**
 * Writes a cast or overlap shape's points where the next binding call reads them.
 *
 * @category Internal
 * @throws Error if the shape is invalid.
 */
export function writeCastShape(box2d: Box2dModule, shape: Readonly<CastShapeDefinition>) {
    const proxy = readCastShapeProxy(shape);
    writePoints(box2d, proxy.points, shape.offset);
    return {
        pointCount: proxy.points.length,
        radius: proxy.radius,
    };
}
