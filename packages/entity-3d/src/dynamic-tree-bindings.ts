import {readWasmInt32s} from '@antha/entity-core';
import {type MainModule as Box3dModule} from './box3d/box3d.mjs';

/**
 * Reads `writeFoundIds` from `bindings.c`.
 *
 * @category Internal
 */
export function readFoundIds(box3d: Box3dModule, pointer: number) {
    const [count] = readWasmInt32s(box3d, pointer, 1);
    return readWasmInt32s(box3d, pointer + Int32Array.BYTES_PER_ELEMENT, count);
}
