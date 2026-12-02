import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {PhysicsReplayBase, type PhysicsReplayModule} from './physics-replay-base.js';

const replayPointer = 5;
const statusPointer = 8;

function createReplayModule({
    statusInts = [
        3,
        0,
        -1,
        100,
        2,
        4,
        50,
    ],
    didStep = 1,
}: Readonly<{
    statusInts?: ReadonlyArray<number>;
    didStep?: number;
}> = {}) {
    const buffer = new ArrayBuffer(64);
    const heap32 = new Int32Array(buffer);
    heap32.set(statusInts, statusPointer / Int32Array.BYTES_PER_ELEMENT);
    const calls: unknown[][] = [];

    return {
        HEAPU8: new Uint8Array(buffer),
        HEAP32: heap32,
        HEAPF32: new Float32Array(buffer),
        calls,
        _reserveInput() {
            return 0;
        },
        _stepReplayFrame(...args: [number]) {
            calls.push([
                'step',
                ...args,
            ]);
            return didStep;
        },
        _restartReplay(...args: [number]) {
            calls.push([
                'restart',
                ...args,
            ]);
        },
        _seekReplayFrame(
            ...args: [
                number,
                number,
            ]
        ) {
            calls.push([
                'seek',
                ...args,
            ]);
        },
        _readReplayStatus(...args: [number]) {
            calls.push([
                'status',
                ...args,
            ]);
            return statusPointer;
        },
        _setReplayKeyframePolicy(
            ...args: [
                number,
                number,
                number,
            ]
        ) {
            calls.push([
                'policy',
                ...args,
            ]);
        },
        _destroyReplay(...args: [number]) {
            calls.push([
                'destroy',
                ...args,
            ]);
        },
    } satisfies PhysicsReplayModule & {calls: unknown[][]};
}

class FakeReplay extends PhysicsReplayBase<ReturnType<typeof createReplayModule>> {
    public static create(wasm: ReturnType<typeof createReplayModule>) {
        return new FakeReplay(wasm, replayPointer);
    }
}

describe(PhysicsReplayBase.name, () => {
    it('passes the replay pointer to each binding', () => {
        const wasm = createReplayModule();
        const replay = FakeReplay.create(wasm);

        replay.restart();
        replay.seekFrame(12);
        replay.setKeyframePolicy({
            budgetBytes: 4096,
            minInterval: 6,
        });
        replay.destroy();

        assert.deepEquals(wasm.calls, [
            [
                'restart',
                replayPointer,
            ],
            [
                'seek',
                replayPointer,
                12,
            ],
            [
                'policy',
                replayPointer,
                4096,
                6,
            ],
            [
                'destroy',
                replayPointer,
            ],
        ]);
    });

    it('converts the step result to a boolean', () => {
        assert.deepEquals(
            [
                FakeReplay.create(
                    createReplayModule({
                        didStep: 1,
                    }),
                ).stepFrame(),
                FakeReplay.create(
                    createReplayModule({
                        didStep: 0,
                    }),
                ).stepFrame(),
            ],
            [
                true,
                false,
            ],
        );
    });

    it('reads status values and leaves a nonnegative diverged frame', () => {
        const wasm = createReplayModule({
            statusInts: [
                3,
                1,
                7,
                100,
                2,
                4,
                50,
            ],
        });

        assert.deepEquals(FakeReplay.create(wasm).getStatus(), {
            frame: 3,
            isAtEnd: true,
            divergedFrame: 7,
            keyframeBudgetBytes: 100,
            keyframeMinInterval: 2,
            keyframeInterval: 4,
            keyframeBytes: 50,
        });
    });

    it('reports no diverged frame when the module returns a negative one', () => {
        assert.deepEquals(FakeReplay.create(createReplayModule()).getStatus(), {
            frame: 3,
            isAtEnd: false,
            divergedFrame: undefined,
            keyframeBudgetBytes: 100,
            keyframeMinInterval: 2,
            keyframeInterval: 4,
            keyframeBytes: 50,
        });
    });

    it('destroys the replay once and throws on later use', () => {
        const wasm = createReplayModule();
        const replay = FakeReplay.create(wasm);

        replay.destroy();
        replay.destroy();

        assert.deepEquals(wasm.calls, [
            [
                'destroy',
                replayPointer,
            ],
        ]);
        assert.throws(() => replay.stepFrame(), {
            matchMessage: 'The physics replay has been destroyed.',
        });
        assert.throws(() => replay.getStatus(), {
            matchMessage: 'The physics replay has been destroyed.',
        });
    });
});
