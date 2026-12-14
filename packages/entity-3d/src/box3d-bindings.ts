import {readWasmFloat32s} from '@antha/entity-core';
import {type Coords3d, type PartialWithUndefined} from '@augment-vir/common';
import {type Quaternion} from './body-state.js';
import {type Bounds3d, type LoadedBox3d} from './box3d-module.js';
import box3dFactory, {type MainModule as Box3dModule} from './box3d/box3d.mjs';
import {type WorldHooks3d} from './world-settings.js';

/**
 * The one Box3D module every 3D world shares, loading as soon as this module is imported.
 *
 * @category Internal
 */
export const box3dModule = box3dFactory().then((box3d): LoadedBox3d => {
    return Object.assign(box3d, {
        anthaWorldHooks: new Map<number, () => WorldHooks3d>(),
    });
});

/**
 * Reads an x, y, and z float triple that a binding wrote into wasm memory.
 *
 * @category Internal
 */
export function readCoords3d(box3d: Box3dModule, pointer: number) {
    const [
        x,
        y,
        z,
    ] = readWasmFloat32s(box3d, pointer, 3);
    return {
        x,
        y,
        z,
    };
}

/**
 * One part of the input {@link writeInput} writes: its floats come before its integers.
 *
 * @category Internal
 */
export type InputSegment = PartialWithUndefined<{
    floats: ReadonlyArray<number>;
    integers: ReadonlyArray<number>;
}>;

/**
 * Writes array inputs where the next binding call reads them: each segment's floats then its
 * integers, one segment after another.
 *
 * @category Internal
 */
export function writeInput(box3d: Box3dModule, ...segments: ReadonlyArray<Readonly<InputSegment>>) {
    const valueCount = segments.reduce((count, segment) => {
        return count + (segment.floats?.length ?? 0) + (segment.integers?.length ?? 0);
    }, 0);
    const pointer = box3d._reserveInput(valueCount * 4);
    segments.reduce((start, segment) => {
        const floats = segment.floats || [];
        const integers = segment.integers || [];
        box3d.HEAPF32.set(floats, start);
        box3d.HEAP32.set(integers, start + floats.length);
        return start + floats.length + integers.length;
    }, pointer / 4);
}

/**
 * Same as `b3RotateVector`.
 *
 * @category Internal
 */
export function rotateVector(rotation: Readonly<Quaternion>, vector: Readonly<Coords3d>) {
    const twiceCross = {
        x: 2 * (rotation.y * vector.z - rotation.z * vector.y),
        y: 2 * (rotation.z * vector.x - rotation.x * vector.z),
        z: 2 * (rotation.x * vector.y - rotation.y * vector.x),
    };
    return {
        x:
            vector.x +
            rotation.w * twiceCross.x +
            rotation.y * twiceCross.z -
            rotation.z * twiceCross.y,
        y:
            vector.y +
            rotation.w * twiceCross.y +
            rotation.z * twiceCross.x -
            rotation.x * twiceCross.z,
        z:
            vector.z +
            rotation.w * twiceCross.z +
            rotation.x * twiceCross.y -
            rotation.y * twiceCross.x,
    };
}

/**
 * A 64-bit collision category or mask with every bit set, so it matches every other category.
 *
 * @category Internal
 */
export const allBits = 2n ** 64n - 1n;

/**
 * Lists coordinates in the x, y, z order the bindings read them.
 *
 * @category Internal
 */
export function flattenCoords3d(coords: Readonly<Coords3d>) {
    return [
        coords.x,
        coords.y,
        coords.z,
    ];
}

/**
 * Lists an axis-aligned box as its lower corner then its upper corner, in the order the bindings
 * read them.
 *
 * @category Internal
 */
export function flattenBounds(bounds: Readonly<Bounds3d>) {
    return [
        ...flattenCoords3d(bounds.lowerBound),
        ...flattenCoords3d(bounds.upperBound),
    ];
}

/**
 * Reads an axis-aligned box that a binding wrote into wasm memory as six floats.
 *
 * @category Internal
 */
export function readBounds(box3d: Box3dModule, pointer: number): Bounds3d {
    return {
        lowerBound: readCoords3d(box3d, pointer),
        upperBound: readCoords3d(box3d, pointer + 3 * Float32Array.BYTES_PER_ELEMENT),
    };
}
