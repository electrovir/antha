import {readWasmFloat32s, readWasmInt32s} from '@antha/entity-core';
import {type MainModule as Box3dModule} from './box3d/box3d.mjs';
import {type CastHit3d} from './physics-world.js';

/**
 * Reads the result a ray or shape cast binding wrote.
 *
 * @category Internal
 * @returns `undefined` when the cast hit nothing.
 */
export function readHit(box3d: Box3dModule, pointer: number): CastHit3d | undefined {
    const [
        isHit,
        entityId,
    ] = readWasmInt32s(box3d, pointer, 2);
    if (!isHit) {
        return undefined;
    }
    const [
        pointX,
        pointY,
        pointZ,
        normalX,
        normalY,
        normalZ,
        fraction,
    ] = readWasmFloat32s(box3d, pointer + 2 * Int32Array.BYTES_PER_ELEMENT, 7);
    return {
        entityId,
        point: {
            x: pointX,
            y: pointY,
            z: pointZ,
        },
        normal: {
            x: normalX,
            y: normalY,
            z: normalZ,
        },
        fraction,
    };
}
