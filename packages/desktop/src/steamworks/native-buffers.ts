import {type NativeInteger} from './steamworks-functions.js';

/**
 * Creates an empty buffer for Steam to write one 32-bit or 64-bit value into.
 *
 * @category Internal
 */
export function createOutputBuffer(valueType: 'float' | 'int32' | 'uint32' | 'uint64') {
    return Buffer.alloc(valueType === 'uint64' ? 8 : 4);
}

/**
 * Same as `buffer.toString()` but stops at the first null character, where C text ends.
 *
 * @category Internal
 */
export function readNativeText(buffer: Buffer) {
    const endIndex = buffer.indexOf(0);
    return buffer.toString('utf8', 0, endIndex < 0 ? buffer.length : endIndex);
}

/**
 * Packs 64-bit integers into a C array.
 *
 * @category Internal
 */
export function toUint64Array(values: ReadonlyArray<NativeInteger | string>) {
    return BigUint64Array.from(values, (value) => BigInt(value));
}
