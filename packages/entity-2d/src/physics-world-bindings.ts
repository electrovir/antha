import {readWasmFloat32s, readWasmInt32s} from '@antha/entity-core';
import {type MainModule as Box2dModule} from './box2d/box2d.mjs';
import {type CastHit2d} from './physics-world.js';

/**
 * Reads the result a ray or shape cast binding wrote.
 *
 * @category Internal
 * @returns `undefined` when the cast hit nothing.
 */
export function readHit(box2d: Box2dModule, pointer: number): CastHit2d | undefined {
    const [
        isHit,
        entityId,
    ] = readWasmInt32s(box2d, pointer, 2);
    if (!isHit) {
        return undefined;
    }
    const [
        pointX,
        pointY,
        normalX,
        normalY,
        fraction,
    ] = readWasmFloat32s(box2d, pointer + 2 * Int32Array.BYTES_PER_ELEMENT, 5);
    return {
        entityId,
        point: {
            x: pointX,
            y: pointY,
        },
        normal: {
            x: normalX,
            y: normalY,
        },
        fraction,
    };
}
