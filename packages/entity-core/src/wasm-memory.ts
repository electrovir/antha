import {removeDuplicates, type SelectFrom, type Tuple} from '@augment-vir/common';

/**
 * The parts of an Emscripten-built physics module that the wasm memory helpers use.
 *
 * @category Internal
 */
export type WasmMemoryModule = {
    HEAPU8: Uint8Array;
    HEAP32: Int32Array;
    HEAPF32: Float32Array;
    /**
     * Returns a pointer to a shared input buffer with room for at least `byteLength` bytes. The
     * buffer is reused, so each call can overwrite the previous input.
     */
    _reserveInput(byteLength: number): number;
};

function copyWasmNumbers<const Count extends number>(
    memory: Readonly<Int32Array | Float32Array>,
    pointer: number,
    count: Count,
) {
    const start = pointer / memory.BYTES_PER_ELEMENT;
    if (!(Number.isInteger(start) && start >= 0 && start + count <= memory.length)) {
        throw new Error(
            `Cannot read ${count} wasm numbers at ${pointer}: memory only holds ${memory.length}.`,
        );
    }
    const copy: number[] = [];
    /** Spreading a `subarray` instead is several times slower, and this runs for every body read. */
    for (let index = 0; index < count; index++) {
        copy.push(memory[start + index] satisfies number | undefined as number);
    }
    return copy satisfies number[] as Tuple<number, Count>;
}

/**
 * Copies int32s that a binding wrote into wasm memory. Takes the module rather than a memory view
 * so the view is read after `pointer`'s binding call, because a call that grows wasm memory
 * replaces the views.
 *
 * @category Internal
 */
export function readWasmInt32s<const Count extends number>(
    wasmModule: Readonly<SelectFrom<WasmMemoryModule, {HEAP32: true}>>,
    pointer: number,
    count: Count,
) {
    return copyWasmNumbers(wasmModule.HEAP32, pointer, count);
}

/**
 * Reads one int32 that a binding wrote into wasm memory, `index` ints after `pointer`. Copies
 * nothing into an array, for bindings read after every step. Unlike {@link readWasmInt32s}, an
 * out-of-range read returns `NaN` instead of throwing.
 *
 * @category Internal
 */
export function readWasmInt32At({
    wasmModule,
    pointer,
    index,
}: Readonly<{
    wasmModule: Readonly<SelectFrom<WasmMemoryModule, {HEAP32: true}>>;
    pointer: number;
    index: number;
}>) {
    return wasmModule.HEAP32[pointer / Int32Array.BYTES_PER_ELEMENT + index] ?? Number.NaN;
}

/**
 * Reads one float32 that a binding wrote into wasm memory, `index` floats after `pointer`. Copies
 * nothing into an array, for bindings read after every step. Unlike {@link readWasmFloat32s}, an
 * out-of-range read returns `NaN` instead of throwing.
 *
 * @category Internal
 */
export function readWasmFloat32At({
    wasmModule,
    pointer,
    index,
}: Readonly<{
    wasmModule: Readonly<SelectFrom<WasmMemoryModule, {HEAPF32: true}>>;
    pointer: number;
    index: number;
}>) {
    return wasmModule.HEAPF32[pointer / Float32Array.BYTES_PER_ELEMENT + index] ?? Number.NaN;
}

/**
 * Same as {@link readWasmInt32s} but for float32s.
 *
 * @category Internal
 */
export function readWasmFloat32s<const Count extends number>(
    wasmModule: Readonly<SelectFrom<WasmMemoryModule, {HEAPF32: true}>>,
    pointer: number,
    count: Count,
) {
    return copyWasmNumbers(wasmModule.HEAPF32, pointer, count);
}

/**
 * Reads the entity ids that an overlap binding wrote: a count followed by that many ids, which may
 * repeat when an entity has several overlapping shapes.
 *
 * @category Internal
 */
export function readWasmOverlaps(
    wasmModule: Readonly<SelectFrom<WasmMemoryModule, {HEAP32: true}>>,
    pointer: number,
) {
    const [count] = readWasmInt32s(wasmModule, pointer, 1);
    return removeDuplicates(
        readWasmInt32s(wasmModule, pointer + Int32Array.BYTES_PER_ELEMENT, count),
    );
}

/**
 * Writes bytes where the next binding call that takes input reads them.
 *
 * @category Internal
 */
export function writeWasmInputBytes(
    wasmModule: Readonly<SelectFrom<WasmMemoryModule, {HEAPU8: true; _reserveInput: true}>>,
    bytes: Readonly<Uint8Array>,
) {
    /** Reserving can grow wasm memory, which replaces `HEAPU8`, so read it only afterwards. */
    const pointer = wasmModule._reserveInput(bytes.byteLength);
    wasmModule.HEAPU8.set(bytes, pointer);
}

/**
 * Joins two uint32 halves, written low half first, into a 64-bit filter.
 *
 * @category Internal
 */
export function readFilterBits({low, high}: Readonly<{low: number; high: number}>) {
    return BigInt(low >>> 0) | (BigInt(high >>> 0) << 32n);
}
