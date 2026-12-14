import {type CollisionFilter} from '@antha/entity-core';
import {assertWrap} from '@augment-vir/assert';
import {
    type Coords3d,
    createArray,
    type PartialWithUndefined,
    removeDuplicates,
} from '@augment-vir/common';
import {bodyStateShape, type Box3dId, type Quaternion} from './body-state.js';
import {type InputSegment, rotateVector, writeInput} from './box3d-bindings.js';
import {type MainModule as Box3dModule} from './box3d/box3d.mjs';
import {
    type CapsuleGeometry,
    type CastShapeDefinition,
    type CastShapeType,
    type CompoundChildDefinition,
    type CompoundChildType,
    type MeshGeometry,
    type PhysicsMaterial,
    type PhysicsShapeDefinition,
    ShapeType,
    type SurfaceMaterial,
} from './shape-definitions.js';
import {type assertValidShapes} from './shape-validation.js';

/**
 * Where a shape sits on its body.
 *
 * @category Internal
 */
export type ShapePlacement = Readonly<
    PartialWithUndefined<{
        offset: Readonly<Coords3d>;
        rotation: Readonly<Quaternion>;
    }>
>;

/**
 * Moves a point from a shape's own frame into its body's frame.
 *
 * @category Internal
 */
export function placePoint({offset, rotation}: ShapePlacement, point: Readonly<Coords3d>) {
    const rotated = rotation ? rotateVector(rotation, point) : point;
    return {
        x: rotated.x + (offset?.x ?? 0),
        y: rotated.y + (offset?.y ?? 0),
        z: rotated.z + (offset?.z ?? 0),
    };
}

function flattenPoints(points: ReadonlyArray<Readonly<Coords3d>>, placement: ShapePlacement) {
    return points.flatMap((point) => {
        const placed = placePoint(placement, point);
        return [
            placed.x,
            placed.y,
            placed.z,
        ];
    });
}

/** A capsule's end centers in its body's frame. */
function placeCapsule(shape: Readonly<CapsuleGeometry> & ShapePlacement) {
    const halfSegment = shape.height / 2 - shape.radius;
    return [
        placePoint(shape, {
            x: 0,
            y: -halfSegment,
            z: 0,
        }),
        placePoint(shape, {
            x: 0,
            y: halfSegment,
            z: 0,
        }),
    ] as const;
}

/**
 * The 7 values `loadSurfaceMaterial` in `bindings.c` reads, taking each from the first material
 * that has it. NaN leaves it to the shape definition.
 */
function flattenSurfaceMaterial(materials: ReadonlyArray<Readonly<SurfaceMaterial> | undefined>) {
    const friction = materials.find((material) => material?.friction != undefined)?.friction;
    const restitution = materials.find(
        (material) => material?.restitution != undefined,
    )?.restitution;
    const rollingResistance = materials.find(
        (material) => material?.rollingResistance != undefined,
    )?.rollingResistance;
    const tangentVelocity = materials.find(
        (material) => material?.tangentVelocity != undefined,
    )?.tangentVelocity;
    const userMaterialId = materials.find(
        (material) => material?.userMaterialId != undefined,
    )?.userMaterialId;
    return [
        friction ?? Number.NaN,
        restitution ?? Number.NaN,
        rollingResistance ?? Number.NaN,
        tangentVelocity?.x ?? Number.NaN,
        tangentVelocity?.y ?? Number.NaN,
        tangentVelocity?.z ?? Number.NaN,
        userMaterialId ?? Number.NaN,
    ];
}

/**
 * Flattens per-triangle or per-cell materials into the distinct ones Box3D stores and each one's
 * index into them. `override` values replace theirs and `fallback` values fill in theirs.
 */
function indexSurfaceMaterials({
    materials,
    override,
    fallback,
}: Readonly<
    {
        materials: ReadonlyArray<Readonly<SurfaceMaterial>>;
    } & PartialWithUndefined<{
        override: Readonly<SurfaceMaterial>;
        fallback: Readonly<SurfaceMaterial>;
    }>
>) {
    const flattened = materials.map((material) => {
        return flattenSurfaceMaterial([
            override,
            material,
            fallback,
        ]);
    });
    const keys = flattened.map((values) => values.join(','));
    const distinctKeys = removeDuplicates(keys);
    return {
        materials: distinctKeys.flatMap((key) => {
            return assertWrap.isDefined(flattened[keys.indexOf(key)]);
        }),
        materialCount: distinctKeys.length,
        indexes: keys.map((key) => distinctKeys.indexOf(key)),
    };
}

/**
 * How many distinct materials Box3D would store for these.
 *
 * @category Internal
 */
export function countSurfaceMaterials(materials: ReadonlyArray<Readonly<SurfaceMaterial>>) {
    return indexSurfaceMaterials({
        materials,
    }).materialCount;
}

/** Box3D's `B3_MAX_SHAPE_CAST_POINTS`. */
const maxCastPointCount = 64;

/**
 * Inputs for creating one shape on a body.
 *
 * @category Internal
 */
export type ShapeCreatorParams<Shape extends PhysicsShapeDefinition> = {
    box3d: Box3dModule;
    bodyId: Readonly<Box3dId>;
    shape: Readonly<Shape>;
    materialOverride: Readonly<PhysicsMaterial>;
};

/**
 * Box3D's `B3_HEIGHT_FIELD_HOLE`.
 *
 * @category Internal
 */
export const heightFieldHole = 255;

/**
 * The most distinct triangle materials a mesh can have, since Box3D stores their indexes as bytes.
 *
 * @category Internal
 */
export const maxMeshMaterialCount = 256;

/**
 * One less than {@link maxMeshMaterialCount}, since {@link heightFieldHole} is reserved.
 *
 * @category Internal
 */
export const maxHeightFieldMaterialCount = 255;

/**
 * Box3D's `B3_MAX_COMPOUND_MESH_MATERIALS`.
 *
 * @category Internal
 */
export const maxCompoundMeshMaterialCount = 4;

/** Writes a mesh's geometry and materials as `createMesh` in `bindings.c` reads them. */
function flattenMesh({
    shape,
    materialOverride,
    fallbackMaterial,
}: Readonly<{
    shape: Readonly<MeshGeometry> & ShapePlacement;
    materialOverride: Readonly<SurfaceMaterial>;
    /** Used for every triangle when the mesh has no triangle materials. */
    fallbackMaterial: Readonly<SurfaceMaterial> | undefined;
}>) {
    const indexed = indexSurfaceMaterials({
        materials: shape.triangleMaterials || [
            {},
        ],
        override: materialOverride,
        fallback: fallbackMaterial,
    });
    return {
        ...indexed,
        vertices: flattenPoints(shape.vertices, shape),
        triangles: shape.triangles.flat(),
    };
}

const shapeCreators: {
    [Type in ShapeType]: (
        params: Readonly<ShapeCreatorParams<Extract<PhysicsShapeDefinition, {type: Type}>>>,
    ) => void;
} = {
    [ShapeType.Sphere]({box3d, bodyId, shape}) {
        const center = placePoint(shape, {
            x: 0,
            y: 0,
            z: 0,
        });
        box3d._addSphere(bodyId.index, bodyId.tag, center.x, center.y, center.z, shape.radius);
    },
    [ShapeType.Box]({box3d, bodyId, shape}) {
        const rotation = shape.rotation || bodyStateShape.default.rotation;
        box3d._addBox(
            bodyId.index,
            bodyId.tag,
            shape.offset?.x ?? 0,
            shape.offset?.y ?? 0,
            shape.offset?.z ?? 0,
            rotation.x,
            rotation.y,
            rotation.z,
            rotation.w,
            shape.width / 2,
            shape.height / 2,
            shape.depth / 2,
        );
    },
    [ShapeType.Capsule]({box3d, bodyId, shape}) {
        const [
            center1,
            center2,
        ] = placeCapsule(shape);
        box3d._addCapsule(
            bodyId.index,
            bodyId.tag,
            center1.x,
            center1.y,
            center1.z,
            center2.x,
            center2.y,
            center2.z,
            shape.radius,
        );
    },
    [ShapeType.Hull]({box3d, bodyId, shape}) {
        writeInput(box3d, {
            floats: flattenPoints(shape.points, shape),
        });
        if (!box3d._addHull(bodyId.index, bodyId.tag, shape.points.length)) {
            throw new Error('Hull points must not all lie on one plane.');
        }
    },
    [ShapeType.Mesh]({box3d, bodyId, shape, materialOverride}) {
        const mesh = flattenMesh({
            shape,
            materialOverride,
            fallbackMaterial: undefined,
        });
        const hasTriangleMaterials = !!shape.triangleMaterials;
        writeInput(
            box3d,
            {
                floats: mesh.vertices,
                integers: mesh.triangles,
            },
            hasTriangleMaterials
                ? {
                      floats: mesh.materials,
                      integers: mesh.indexes,
                  }
                : {},
        );
        box3d._addMesh(
            bodyId.index,
            bodyId.tag,
            shape.vertices.length,
            shape.triangles.length,
            hasTriangleMaterials ? mesh.materialCount : 0,
            shape.weldTolerance ?? Number.NaN,
            Number(!!shape.useMedianSplit),
        );
    },
    [ShapeType.HeightField]({box3d, bodyId, shape, materialOverride}) {
        const cells = shape.cellMaterials
            ? indexSurfaceMaterials({
                  materials: shape.cellMaterials.flat(),
                  override: materialOverride,
              })
            : undefined;
        const columnCount = assertWrap.isDefined(shape.heights[0]).length;
        const holeIndexes = (shape.holes || []).map((hole) => {
            return hole.row * (columnCount - 1) + hole.column;
        });
        const hasCellValues = !!cells || !!holeIndexes.length;
        writeInput(
            box3d,
            {
                floats: shape.heights.flat(),
            },
            hasCellValues
                ? {
                      floats: cells?.materials || [],
                      integers: createArray(
                          (columnCount - 1) * (shape.heights.length - 1),
                          (cellIndex) => {
                              return holeIndexes.includes(cellIndex)
                                  ? heightFieldHole
                                  : (cells?.indexes[cellIndex] ?? 0);
                          },
                      ),
                  }
                : {},
        );
        box3d._addHeightField(
            bodyId.index,
            bodyId.tag,
            columnCount,
            shape.heights.length,
            shape.scale.x,
            shape.scale.y,
            shape.scale.z,
            cells?.materialCount ?? 0,
            Number(!!holeIndexes.length),
            shape.heightRange?.minimum ?? Number.NaN,
            shape.heightRange?.maximum ?? Number.NaN,
            Number(!!shape.isUpsideDown),
        );
    },
    [ShapeType.Compound]({box3d, bodyId, shape, materialOverride}) {
        writeInput(
            box3d,
            ...shape.children.flatMap((child) => {
                return (
                    compoundChildWriters[
                        child.type
                    ] satisfies (typeof compoundChildWriters)[CompoundChildType] as (
                        params: Readonly<CompoundChildWriterParams<CompoundChildDefinition>>,
                    ) => InputSegment[]
                )({
                    child,
                    materialOverride,
                });
            }),
        );
        if (!box3d._addCompound(bodyId.index, bodyId.tag, shape.children.length)) {
            throw new Error('Compound hulls and meshes must be valid.');
        }
    },
};

type CompoundChildWriterParams<Child extends CompoundChildDefinition> = {
    child: Readonly<Child>;
    materialOverride: Readonly<SurfaceMaterial>;
};

/** The values of `CompoundChildKind` in `bindings.c`. */
const compoundChildKinds: Record<CompoundChildType, number> = {
    [ShapeType.Sphere]: 0,
    [ShapeType.Capsule]: 1,
    [ShapeType.Box]: 2,
    [ShapeType.Hull]: 3,
    [ShapeType.Mesh]: 4,
};

/** Writes each kind of compound child as `addCompound` in `bindings.c` reads it. */
const compoundChildWriters: {
    [Type in CompoundChildType]: (
        params: Readonly<CompoundChildWriterParams<Extract<CompoundChildDefinition, {type: Type}>>>,
    ) => InputSegment[];
} = {
    [ShapeType.Sphere]({child, materialOverride}) {
        const center = placePoint(child, {
            x: 0,
            y: 0,
            z: 0,
        });
        return [
            {
                floats: [
                    compoundChildKinds[child.type],
                    ...flattenSurfaceMaterial([
                        materialOverride,
                        child.material,
                    ]),
                    center.x,
                    center.y,
                    center.z,
                    child.radius,
                ],
            },
        ];
    },
    [ShapeType.Capsule]({child, materialOverride}) {
        const [
            center1,
            center2,
        ] = placeCapsule(child);
        return [
            {
                floats: [
                    compoundChildKinds[child.type],
                    ...flattenSurfaceMaterial([
                        materialOverride,
                        child.material,
                    ]),
                    center1.x,
                    center1.y,
                    center1.z,
                    center2.x,
                    center2.y,
                    center2.z,
                    child.radius,
                ],
            },
        ];
    },
    [ShapeType.Box]({child, materialOverride}) {
        const rotation = child.rotation || bodyStateShape.default.rotation;
        return [
            {
                floats: [
                    compoundChildKinds[child.type],
                    ...flattenSurfaceMaterial([
                        materialOverride,
                        child.material,
                    ]),
                    child.offset?.x ?? 0,
                    child.offset?.y ?? 0,
                    child.offset?.z ?? 0,
                    rotation.x,
                    rotation.y,
                    rotation.z,
                    rotation.w,
                    child.width / 2,
                    child.height / 2,
                    child.depth / 2,
                ],
            },
        ];
    },
    [ShapeType.Hull]({child, materialOverride}) {
        return [
            {
                floats: [
                    compoundChildKinds[child.type],
                    ...flattenSurfaceMaterial([
                        materialOverride,
                        child.material,
                    ]),
                    child.points.length,
                    ...flattenPoints(child.points, child),
                ],
            },
        ];
    },
    [ShapeType.Mesh]({child, materialOverride}) {
        const mesh = flattenMesh({
            shape: child,
            materialOverride,
            fallbackMaterial: child.material,
        });
        return [
            {
                floats: [
                    compoundChildKinds[child.type],
                    child.vertices.length,
                    child.triangles.length,
                    mesh.materialCount,
                    child.weldTolerance ?? Number.NaN,
                    Number(!!child.useMedianSplit),
                    ...mesh.materials,
                    ...mesh.vertices,
                ],
                integers: mesh.triangles,
            },
            mesh.materialCount > 1
                ? {
                      integers: mesh.indexes,
                  }
                : {},
        ];
    },
};

/**
 * Adds shapes to a body. Values in `materialOverride` replace the shapes' own material values.
 *
 * @category Internal
 * @throws Error if Box3D rejects a hull or compound. Call {@link assertValidShapes} first to catch
 *   the rest.
 */
export function addShapes({
    box3d,
    bodyId,
    shapes,
    materialOverride,
    filter,
    entityId,
    enableHitEvents,
}: Readonly<{
    box3d: Box3dModule;
    bodyId: Readonly<Box3dId>;
    shapes: ReadonlyArray<Readonly<PhysicsShapeDefinition>>;
    materialOverride: Readonly<PhysicsMaterial>;
    filter: Readonly<CollisionFilter>;
    entityId: number;
    enableHitEvents: boolean;
}>) {
    shapes.forEach((shape) => {
        const tangentVelocity = materialOverride.tangentVelocity || shape.material?.tangentVelocity;
        box3d._setShapeDefinition(
            filter.category,
            filter.mask,
            shape.collisionGroup ?? 0,
            entityId,
            materialOverride.density ?? shape.material?.density ?? Number.NaN,
            materialOverride.friction ?? shape.material?.friction ?? Number.NaN,
            materialOverride.restitution ?? shape.material?.restitution ?? Number.NaN,
            materialOverride.rollingResistance ?? shape.material?.rollingResistance ?? Number.NaN,
            tangentVelocity?.x ?? Number.NaN,
            tangentVelocity?.y ?? Number.NaN,
            tangentVelocity?.z ?? Number.NaN,
            materialOverride.userMaterialId ?? shape.material?.userMaterialId ?? Number.NaN,
            shape.explosionScale ?? Number.NaN,
            Number(!!shape.isSensor),
            Number(enableHitEvents),
            Number(!!shape.enableCustomFiltering),
            Number(!!shape.enablePreSolve),
            shape.oneWayDirection?.x ?? Number.NaN,
            shape.oneWayDirection?.y ?? Number.NaN,
            shape.oneWayDirection?.z ?? Number.NaN,
        );
        createShape({
            box3d,
            bodyId,
            shape,
            materialOverride,
        });
    });
}

/**
 * Creates one shape on a body, picking the creator for the shape's type.
 *
 * @category Internal
 */
export function createShape(params: Readonly<ShapeCreatorParams<PhysicsShapeDefinition>>) {
    (
        shapeCreators[params.shape.type] satisfies (typeof shapeCreators)[ShapeType] as (
            params: Readonly<ShapeCreatorParams<PhysicsShapeDefinition>>,
        ) => void
    )(params);
}

/** Points in the cast shape's own frame, plus the radius that rounds them. */
const castShapeProxies: {
    [Type in CastShapeType]: (shape: Readonly<Extract<CastShapeDefinition, {type: Type}>>) => {
        points: Coords3d[];
        radius: number;
    };
} = {
    [ShapeType.Sphere](shape) {
        return {
            points: [
                {
                    x: 0,
                    y: 0,
                    z: 0,
                },
            ],
            radius: shape.radius,
        };
    },
    [ShapeType.Box](shape) {
        return {
            points: createArray(8, (corner) => {
                return {
                    x: (corner & 1 ? 1 : -1) * (shape.width / 2),
                    y: (corner & 2 ? 1 : -1) * (shape.height / 2),
                    z: (corner & 4 ? 1 : -1) * (shape.depth / 2),
                };
            }),
            radius: 0,
        };
    },
    [ShapeType.Capsule](shape) {
        const halfSegment = shape.height / 2 - shape.radius;
        return {
            points: [
                {
                    x: 0,
                    y: -halfSegment,
                    z: 0,
                },
                {
                    x: 0,
                    y: halfSegment,
                    z: 0,
                },
            ],
            radius: shape.radius,
        };
    },
    [ShapeType.Hull](shape) {
        return {
            points: [...shape.points],
            radius: 0,
        };
    },
};

/**
 * Converts a cast or overlap shape to the points and radius Box3D casts with, in the shape's own
 * frame. Unlike {@link readCastShapeProxy}, this does not check the point count.
 *
 * @category Internal
 */
export function castShapeProxy(shape: Readonly<CastShapeDefinition>) {
    return (
        castShapeProxies[shape.type] satisfies (shape: any) => unknown as (
            shape: Readonly<CastShapeDefinition>,
        ) => ReturnType<(typeof castShapeProxies)[CastShapeType]>
    )(shape);
}

/**
 * @category Internal
 * @throws Error if the shape has too many points for Box3D.
 */
export function readCastShapeProxy(shape: Readonly<CastShapeDefinition>) {
    const proxy = castShapeProxy(shape);
    if (proxy.points.length > maxCastPointCount) {
        throw new Error(
            `A cast shape can have at most ${maxCastPointCount} points, got ${proxy.points.length}.`,
        );
    }
    return proxy;
}

/**
 * Writes a cast or overlap shape's points where the next binding call reads them.
 *
 * @category Internal
 * @returns The number of points written.
 * @throws Error if the shape has too many points for Box3D.
 */
export function writeCastShape(box3d: Box3dModule, shape: Readonly<CastShapeDefinition>) {
    const {points} = readCastShapeProxy(shape);
    writeInput(box3d, {
        floats: flattenPoints(points, shape),
    });
    return points.length;
}
