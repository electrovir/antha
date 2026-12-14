import {check} from '@augment-vir/assert';
import {mapObjectValues, round} from '@augment-vir/common';
import {ShapeType, type CastShapeDefinition} from './shape-definitions.js';

export function roundGeometry(value: unknown): unknown {
    /** Recursion keeps this return type from being inferred. */
    if (check.isNumber(value)) {
        /** Adding 0 turns the -0 of a flipped normal into 0. */
        return (
            round(value, {
                digits: 3,
            }) + 0
        );
    } else if (check.isArray(value)) {
        return value.map(roundGeometry);
        // eslint-disable-next-line @virmator/no-check-is-object -- this walks any geometry value, so there is no shape to define
    } else if (check.isObject(value)) {
        return mapObjectValues(value, (key, entry) => {
            return roundGeometry(entry);
        });
    } else {
        return value;
    }
}

export const geometryShapes = {
    sphere: {
        type: ShapeType.Sphere,
        radius: 1,
        offset: {
            x: 1,
            y: 0,
            z: 0,
        },
    },
    capsule: {
        type: ShapeType.Capsule,
        radius: 0.5,
        height: 3,
    },
    box: {
        type: ShapeType.Box,
        width: 2,
        height: 1,
        depth: 4,
    },
    hull: {
        type: ShapeType.Hull,
        points: [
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
                y: 1,
                z: 0,
            },
            {
                x: 0,
                y: 0,
                z: 1,
            },
        ],
    },
} as const satisfies Record<string, CastShapeDefinition>;

export const identityRotation = {
    x: 0,
    y: 0,
    z: 0,
    w: 1,
};

/** Turned 90 degrees around z. */
export const quarterTurn = {
    x: 0,
    y: 0,
    z: Math.SQRT1_2,
    w: Math.SQRT1_2,
};

export const geometryTransform = {
    position: {
        x: 10,
        y: 0,
        z: 0,
    },
    rotation: quarterTurn,
};

export const smallSphere = {
    type: ShapeType.Sphere,
    radius: 0.5,
} as const satisfies CastShapeDefinition;

export function placeAt(position: Readonly<{x: number; y: number; z: number}>) {
    return {
        position: {
            ...position,
        },
        rotation: identityRotation,
    };
}
