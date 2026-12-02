import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {readContactEvents} from './contact-events.js';

function createModule(words: ReadonlyArray<number>) {
    const buffer = new ArrayBuffer(words.length * Int32Array.BYTES_PER_ELEMENT);
    const HEAP32 = new Int32Array(buffer);
    HEAP32.set(words);
    return {
        HEAP32,
        HEAPF32: new Float32Array(buffer),
    };
}

describe(readContactEvents.name, () => {
    it('shares one frozen result when there are no events', () => {
        const wasmModule = createModule([
            0,
            0,
            0,
            0,
            0,
            0,
        ]);
        const params = {
            wasmModule,
            pointer: 0,
            hitWordCount: 3,
            readHit() {},
        };

        const first = readContactEvents<number>(params);
        assert.isTrue(Object.isFrozen(first));
        assert.strictEquals(readContactEvents<number>(params), first);
    });

    it('reads pairs, hits, and strained joints in order', () => {
        const wasmModule = createModule([
            1,
            1,
            0,
            0,
            1,
            1,
            10,
            11,
            12,
            13,
            20,
            21,
            99,
            77,
        ]);

        assert.deepEquals(
            readContactEvents<number>({
                wasmModule,
                pointer: 0,
                hitWordCount: 3,
                readHit(hitPointer, hits) {
                    const index = hitPointer / Int32Array.BYTES_PER_ELEMENT;
                    hits.push({
                        entityId: wasmModule.HEAP32[index] ?? 0,
                        otherEntityId: wasmModule.HEAP32[index + 1] ?? 0,
                        hit: wasmModule.HEAP32[index + 2] ?? 0,
                    });
                },
            }),
            {
                started: [
                    [
                        10,
                        11,
                    ],
                ],
                ended: [
                    [
                        12,
                        13,
                    ],
                ],
                sensorStarted: [],
                sensorEnded: [],
                hits: [
                    {
                        entityId: 20,
                        otherEntityId: 21,
                        hit: 99,
                    },
                ],
                strainedJoints: [77],
            },
        );
    });

    it('shares empty hits and strained joints when only pairs arrived', () => {
        const wasmModule = createModule([
            0,
            0,
            1,
            0,
            0,
            0,
            30,
            31,
        ]);
        const emptyEvents = readContactEvents<number>({
            wasmModule: createModule([
                0,
                0,
                0,
                0,
                0,
                0,
            ]),
            pointer: 0,
            hitWordCount: 3,
            readHit() {},
        });
        const events = readContactEvents<number>({
            wasmModule,
            pointer: 0,
            hitWordCount: 3,
            readHit() {},
        });

        assert.deepEquals(events, {
            started: [],
            ended: [],
            sensorStarted: [
                [
                    30,
                    31,
                ],
            ],
            sensorEnded: [],
            hits: [],
            strainedJoints: [],
        });
        assert.strictEquals(events.hits, emptyEvents.hits);
        assert.strictEquals(events.strainedJoints, emptyEvents.strainedJoints);
    });
});
