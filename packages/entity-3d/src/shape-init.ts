import {optionalShape} from 'object-shape-tester';

/**
 * The `defineShape` init for `Coords3d`.
 *
 * @category Internal
 */
export const coordsShapeInit = {
    x: 0,
    y: 0,
    z: 0,
};

/**
 * The `defineShape` init for every optional `SurfaceMaterial` property.
 *
 * @category Internal
 */
export const surfaceMaterialShapeInit = {
    friction: optionalShape(0, {
        alsoUndefined: true,
    }),
    restitution: optionalShape(0, {
        alsoUndefined: true,
    }),
    rollingResistance: optionalShape(0, {
        alsoUndefined: true,
    }),
    tangentVelocity: optionalShape(coordsShapeInit, {
        alsoUndefined: true,
    }),
    userMaterialId: optionalShape(0, {
        alsoUndefined: true,
    }),
};

/**
 * The `defineShape` init for every optional `PhysicsMaterial` property.
 *
 * @category Internal
 */
export const physicsMaterialShapeInit = {
    density: optionalShape(0, {
        alsoUndefined: true,
    }),
    ...surfaceMaterialShapeInit,
};
