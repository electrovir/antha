import {createArray, type SelectFrom} from '@augment-vir/common';
import {type ContactEvents, type ContactPair, type EntityHit} from './physics-world.js';
import {readWasmInt32At, readWasmInt32s, type WasmMemoryModule} from './wasm-memory.js';

const emptyPairs: ReadonlyArray<ContactPair> = Object.freeze([]);
const emptyIds: ReadonlyArray<number> = Object.freeze([]);
const emptyHits: ReadonlyArray<never> = Object.freeze([]);

const emptyContactEvents: ContactEvents<never> = Object.freeze({
    started: emptyPairs,
    ended: emptyPairs,
    sensorStarted: emptyPairs,
    sensorEnded: emptyPairs,
    hits: emptyHits,
    strainedJoints: emptyIds,
});

const headerWordCount = 6;
const pairWordCount = 2;

function readPairs({
    wasmModule,
    pointer,
    count,
}: Readonly<{
    wasmModule: Readonly<SelectFrom<WasmMemoryModule, {HEAP32: true}>>;
    pointer: number;
    count: number;
}>) {
    if (!count) {
        return emptyPairs;
    }
    return createArray(count, (index): ContactPair => {
        const pairPointer = pointer + index * pairWordCount * Int32Array.BYTES_PER_ELEMENT;
        return [
            readWasmInt32At({
                wasmModule,
                pointer: pairPointer,
                index: 0,
            }),
            readWasmInt32At({
                wasmModule,
                pointer: pairPointer,
                index: 1,
            }),
        ];
    });
}

/**
 * Decodes the contact events that a world's `step` binding wrote. The layout is six int32 counts
 * (started, ended, sensor started, sensor ended, hits, strained joints), then those pairs of entity
 * ids, then the hits, then the strained joint ids.
 *
 * Event lists with no events, and the whole result when every list is empty, are shared frozen
 * objects, so callers must not modify them.
 *
 * @category Internal
 */
export function readContactEvents<Hit>({
    wasmModule,
    pointer,
    hitWordCount,
    readHit,
}: Readonly<{
    wasmModule: Readonly<SelectFrom<WasmMemoryModule, {HEAP32: true; HEAPF32: true}>>;
    /** The pointer the `step` binding returned. */
    pointer: number;
    /** How many int32 or float32 slots each hit takes. */
    hitWordCount: number;
    /**
     * Pushes both entities' sides of the hit that starts at `hitPointer`, which begins with the two
     * entity ids.
     */
    readHit: (hitPointer: number, hits: EntityHit<Hit>[]) => void;
}>): ContactEvents<Hit> {
    const [
        startedCount,
        endedCount,
        sensorStartedCount,
        sensorEndedCount,
        hitCount,
        strainedJointCount,
    ] = readWasmInt32s(wasmModule, pointer, headerWordCount);
    const pairCount = startedCount + endedCount + sensorStartedCount + sensorEndedCount;
    if (!pairCount && !hitCount && !strainedJointCount) {
        return emptyContactEvents;
    }

    const pairsPointer = pointer + headerWordCount * Int32Array.BYTES_PER_ELEMENT;
    const pairSize = pairWordCount * Int32Array.BYTES_PER_ELEMENT;
    const endedPointer = pairsPointer + startedCount * pairSize;
    const sensorStartedPointer = endedPointer + endedCount * pairSize;
    const sensorEndedPointer = sensorStartedPointer + sensorStartedCount * pairSize;
    const hitsPointer = sensorEndedPointer + sensorEndedCount * pairSize;
    const hitSize = hitWordCount * Int32Array.BYTES_PER_ELEMENT;
    const hits: EntityHit<Hit>[] = [];
    for (let index = 0; index < hitCount; index++) {
        readHit(hitsPointer + index * hitSize, hits);
    }
    const strainedJointsPointer = hitsPointer + hitCount * hitSize;

    return {
        started: readPairs({
            wasmModule,
            pointer: pairsPointer,
            count: startedCount,
        }),
        ended: readPairs({
            wasmModule,
            pointer: endedPointer,
            count: endedCount,
        }),
        sensorStarted: readPairs({
            wasmModule,
            pointer: sensorStartedPointer,
            count: sensorStartedCount,
        }),
        sensorEnded: readPairs({
            wasmModule,
            pointer: sensorEndedPointer,
            count: sensorEndedCount,
        }),
        hits: hitCount ? hits : emptyHits,
        strainedJoints: strainedJointCount
            ? readWasmInt32s(wasmModule, strainedJointsPointer, strainedJointCount)
            : emptyIds,
    };
}
