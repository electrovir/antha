import {check} from '@augment-vir/assert';
import {mapObjectValues, round} from '@augment-vir/common';
import {GeometryShapeType2d, type GeometryShape2d} from './physics-geometry.js';
import {ShapeType} from './shape-definitions.js';

export const geometryShapes = {
    circle: {
        type: ShapeType.Circle,
        radius: 1,
        offset: {
            x: 1,
            y: 0,
        },
    },
    capsule: {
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
    segment: {
        type: ShapeType.Segment,
        point1: {
            x: -1,
            y: 0,
        },
        point2: {
            x: 1,
            y: 0,
        },
    },
    box: {
        type: ShapeType.Box,
        width: 2,
        height: 4,
        material: {
            density: 2,
        },
    },
    polygon: {
        type: ShapeType.Polygon,
        points: [
            {
                x: 0,
                y: 0,
            },
            {
                x: 2,
                y: 0,
            },
            {
                x: 0,
                y: 2,
            },
        ],
        cornerRadius: 0.1,
    },
    chainSegment: {
        type: GeometryShapeType2d.ChainSegment,
        ghost1: {
            x: -2,
            y: 0,
        },
        point1: {
            x: -1,
            y: 0,
        },
        point2: {
            x: 1,
            y: 0,
        },
        ghost2: {
            x: 2,
            y: 0,
        },
    },
} as const satisfies Record<string, GeometryShape2d>;

export const flatPolygon = {
    type: ShapeType.Polygon,
    points: [
        {
            x: 0,
            y: 0,
        },
        {
            x: 1,
            y: 0,
        },
        {
            x: 2,
            y: 0,
        },
    ],
} as const satisfies GeometryShape2d;

export const identity = {
    position: {
        x: 0,
        y: 0,
    },
    rotation: 0,
};

export const allTreeBits = 2n ** 64n - 1n;

export function roundNumber(value: number) {
    return (
        round(value, {
            digits: 3,
        }) + 0
    );
}

export function roundGeometry(value: unknown): unknown {
    /** Recursion keeps this return type from being inferred. */
    if (check.isNumber(value)) {
        return roundNumber(value);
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
