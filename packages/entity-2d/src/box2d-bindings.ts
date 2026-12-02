import {readWasmFloat32s} from '@antha/entity-core';
import {type Coords, getOrSetFromMap} from '@augment-vir/common';
import {type Bounds2d, type LoadedBox2d} from './box2d-module.js';
import box2dFactory, {type MainModule as Box2dModule} from './box2d/box2d.mjs';
import {type WorldHooks2d} from './world-settings.js';

/**
 * Loads one Box2D module per length scale, because `b2SetLengthUnitsPerMeter` applies to a whole
 * module.
 *
 * @category Internal
 */
export async function loadBox2d(pixelsPerMeter: number) {
    return await getOrSetFromMap(box2dModules, pixelsPerMeter, async () => {
        const box2d = await box2dFactory();
        box2d._setLengthUnitsPerMeter(pixelsPerMeter);
        return Object.assign(box2d, {
            anthaWorldHooks: new Map<number, () => WorldHooks2d>(),
        });
    });
}

/**
 * Reads an x and y float pair that a binding wrote into wasm memory.
 *
 * @category Internal
 */
export function readCoords(box2d: Box2dModule, pointer: number) {
    const [
        x,
        y,
    ] = readWasmFloat32s(box2d, pointer, 2);
    return {
        x,
        y,
    };
}

/**
 * Writes points where the next binding call reads them, moved by `offset`.
 *
 * @category Internal
 */
export function writePoints(
    box2d: Box2dModule,
    points: ReadonlyArray<Readonly<Coords>>,
    offset: Readonly<Coords> | undefined,
) {
    const pointer = box2d._reserveInput(points.length * 2 * Float32Array.BYTES_PER_ELEMENT);
    box2d.HEAPF32.set(
        points.flatMap((point) => {
            return [
                point.x + (offset?.x ?? 0),
                point.y + (offset?.y ?? 0),
            ];
        }),
        pointer / Float32Array.BYTES_PER_ELEMENT,
    );
}

/**
 * A 64-bit collision category or mask with every bit set, so it matches every other category.
 *
 * @category Internal
 */
export const allBits = 2n ** 64n - 1n;

/**
 * Writes floats where the next binding call that takes input reads them.
 *
 * @category Internal
 */
export function writeInputFloats(box2d: Box2dModule, values: ReadonlyArray<number>) {
    const pointer = box2d._reserveInput(values.length * Float32Array.BYTES_PER_ELEMENT);
    box2d.HEAPF32.set(values, pointer / Float32Array.BYTES_PER_ELEMENT);
}

/**
 * Reads an axis-aligned box that a binding wrote into wasm memory as four floats.
 *
 * @category Internal
 */
export function readBounds(box2d: Box2dModule, pointer: number): Bounds2d {
    const [
        lowerX,
        lowerY,
        upperX,
        upperY,
    ] = readWasmFloat32s(box2d, pointer, 4);
    return {
        lowerBound: {
            x: lowerX,
            y: lowerY,
        },
        upperBound: {
            x: upperX,
            y: upperY,
        },
    };
}

const box2dModules = new Map<number, Promise<LoadedBox2d>>();
