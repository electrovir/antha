import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {
    type NativeId,
    PhysicsWorldBase,
    type PhysicsWorldModule,
    readDefaultWorldSettings,
    recordingPreSolveMessage,
} from './physics-world-base.js';
import {type WorldHooks} from './physics-world.js';

type FakeHooks = WorldHooks<never>;
type FakeBody = {
    bodyId: NativeId;
    shapeSettings: {entityId: number};
};
type FakeJoint = {
    jointId: number;
    native: NativeId;
};
type FakeSettings = {
    speed: number;
    extra: number;
};

const nativeCallsByModule = new WeakMap<object, unknown[][]>();
const createdWorldIdsByModule = new WeakMap<object, number[]>();
const inputPointer = 64;
const outputPointer = 256;

function createFakeModule(overrides: Partial<PhysicsWorldModule<FakeHooks>> = {}) {
    const buffer = new ArrayBuffer(512);
    const calls: unknown[][] = [];
    const reservedByteLengths: number[] = [];
    const wasm: PhysicsWorldModule<FakeHooks> = {
        HEAPU8: new Uint8Array(buffer),
        HEAP32: new Int32Array(buffer),
        HEAPF32: new Float32Array(buffer),
        anthaWorldHooks: new Map(),
        _reserveInput(byteLength) {
            reservedByteLengths.push(byteLength);
            return inputPointer;
        },
        _readDefaultWorldSettings() {
            return outputPointer;
        },
        _setWorldSettings(worldId) {
            calls.push([
                '_setWorldSettings',
                worldId,
            ]);
        },
        _setHitEventThreshold(worldId, speed) {
            calls.push([
                '_setHitEventThreshold',
                worldId,
                speed,
            ]);
        },
        _setHooks(...args) {
            calls.push([
                '_setHooks',
                ...args,
            ]);
        },
        _destroyWorld(worldId) {
            calls.push([
                '_destroyWorld',
                worldId,
            ]);
        },
        _destroyBody(index, tag) {
            calls.push([
                '_destroyBody',
                index,
                tag,
            ]);
        },
        _getAwakeBodyCount() {
            return 3;
        },
        _startRecording() {
            return 0;
        },
        _isRecording() {
            return 0;
        },
        _stopRecording() {
            return 0;
        },
        _createSnapshot(...args) {
            calls.push([
                '_createSnapshot',
                ...args,
            ]);
            return outputPointer;
        },
        _isValidSnapshot() {
            return 1;
        },
        _restoreSnapshot() {
            return outputPointer;
        },
        ...overrides,
    };
    nativeCallsByModule.set(wasm, calls);
    createdWorldIdsByModule.set(wasm, []);
    return {
        wasm,
        calls,
        reservedByteLengths,
    };
}

class FakeWorld extends PhysicsWorldBase<
    PhysicsWorldModule<FakeHooks>,
    {y: number},
    FakeSettings,
    FakeHooks,
    FakeBody,
    FakeJoint
> {
    protected readonly engineName = 'FakeEngine';

    constructor(wasm: PhysicsWorldModule<FakeHooks>) {
        super(
            wasm,
            {
                y: -1,
            },
            {
                speed: 1,
                extra: 2,
            },
        );
    }

    protected createNativeWorld() {
        const createdIds = createdWorldIdsByModule.get(this.wasm) ?? [];
        const worldId = 5 + createdIds.length;
        createdIds.push(worldId);
        return worldId;
    }

    protected writeSettings() {
        nativeCallsByModule.get(this.wasm)?.push([
            'writeSettings',
            this.settings,
        ]);
    }

    protected assertValidSettings(settings: Readonly<FakeSettings>) {
        if (settings.speed < 0) {
            throw new Error('negative speed');
        }
    }

    protected writeGravity(worldId: number) {
        nativeCallsByModule.get(this.wasm)?.push([
            'writeGravity',
            worldId,
        ]);
    }

    protected readNativeJointId(joint: Readonly<FakeJoint>) {
        return joint.native;
    }

    protected writeNativeJointId(joint: FakeJoint, nativeJointId: Readonly<NativeId>) {
        joint.native = nativeJointId;
    }
}

function createFakeWorld(overrides: Partial<PhysicsWorldModule<FakeHooks>> = {}) {
    const fake = createFakeModule(overrides);
    const world = new FakeWorld(fake.wasm);
    fake.calls.length = 0;
    return {
        ...fake,
        world,
    };
}

function createBody({
    entityId,
    index,
    tag,
}: Readonly<{entityId: number; index: number; tag: number}>): FakeBody {
    return {
        bodyId: {
            index,
            tag,
        },
        shapeSettings: {
            entityId,
        },
    };
}

describe(readDefaultWorldSettings.name, () => {
    it('reads one float per template value', () => {
        const {wasm} = createFakeModule();
        wasm.HEAPF32.set(
            [
                0.5,
                2,
                7,
            ],
            outputPointer / Float32Array.BYTES_PER_ELEMENT,
        );

        assert.deepEquals(
            readDefaultWorldSettings(wasm, {
                a: Number.NaN,
                nested: {
                    b: Number.NaN,
                },
            }),
            {
                a: 0.5,
                nested: {
                    b: 2,
                },
            },
        );
    });
});

describe(PhysicsWorldBase.name, () => {
    it('configures the native world on construction', () => {
        const fake = createFakeModule();
        const world = new FakeWorld(fake.wasm);

        assert.deepEquals(
            {
                calls: fake.calls,
                hasHooks: fake.wasm.anthaWorldHooks.get(5)?.() === world.getHooks(),
                hookIds: [...fake.wasm.anthaWorldHooks.keys()],
            },
            {
                calls: [
                    [
                        '_setHitEventThreshold',
                        5,
                        1,
                    ],
                    [
                        'writeSettings',
                        {
                            speed: 1,
                            extra: 2,
                        },
                    ],
                    [
                        '_setWorldSettings',
                        5,
                    ],
                    [
                        '_setHooks',
                        5,
                        0,
                        0,
                        0,
                        0,
                    ],
                ],
                hasHooks: false,
                hookIds: [5],
            },
        );
    });

    it('sets and reads the hit event threshold', () => {
        const {world, calls} = createFakeWorld();
        world.setHitEventThreshold(9);

        assert.deepEquals(
            {
                calls,
                threshold: world.getHitEventThreshold(),
            },
            {
                calls: [
                    [
                        '_setHitEventThreshold',
                        5,
                        9,
                    ],
                ],
                threshold: 9,
            },
        );
    });

    it('merges settings and returns copies', () => {
        const {world, calls} = createFakeWorld();
        world.setSettings({
            speed: 4,
        });
        world.getSettings().speed = 100;

        assert.deepEquals(
            {
                settings: world.getSettings(),
                calls,
            },
            {
                settings: {
                    speed: 4,
                    extra: 2,
                },
                calls: [
                    [
                        'writeSettings',
                        {
                            speed: 4,
                            extra: 2,
                        },
                    ],
                    [
                        '_setWorldSettings',
                        5,
                    ],
                ],
            },
        );
    });

    it('keeps the old settings when new ones are invalid', () => {
        const {world, calls} = createFakeWorld();

        assert.throws(
            () => {
                return world.setSettings({
                    speed: -1,
                });
            },
            {
                matchMessage: 'negative speed',
            },
        );
        assert.deepEquals(
            {
                settings: world.getSettings(),
                calls,
            },
            {
                settings: {
                    speed: 1,
                    extra: 2,
                },
                calls: [],
            },
        );
    });

    it('flags which hooks are set and merges them', () => {
        const {world, calls} = createFakeWorld();
        function preSolve() {
            return true;
        }
        world.setHooks({
            preSolve,
        });
        world.setHooks({
            customFilter() {
                return true;
            },
        });
        world.setHooks({
            preSolve: undefined,
        });

        assert.deepEquals(
            {
                calls,
                hookNames: Object.entries(world.getHooks())
                    .filter(
                        ([
                            ,
                            hook,
                        ]) => !!hook,
                    )
                    .map(([name]) => name),
            },
            {
                calls: [
                    [
                        '_setHooks',
                        5,
                        0,
                        1,
                        0,
                        0,
                    ],
                    [
                        '_setHooks',
                        5,
                        1,
                        1,
                        0,
                        0,
                    ],
                    [
                        '_setHooks',
                        5,
                        1,
                        0,
                        0,
                        0,
                    ],
                ],
                hookNames: ['customFilter'],
            },
        );
    });

    it('refuses hooks while recording but allows clearing them', () => {
        const {world, calls} = createFakeWorld({
            _isRecording() {
                return 1;
            },
        });

        assert.throws(
            () => {
                return world.setHooks({
                    mixFriction() {
                        return 1;
                    },
                });
            },
            {
                matchMessage: 'A recording physics world cannot have hooks.',
            },
        );
        world.setHooks({
            mixFriction: undefined,
        });
        assert.isLengthExactly(calls, 1);
    });

    it('replaces the native world on reset and keeps hooks', () => {
        const {world, calls, wasm} = createFakeWorld();
        function customFilter() {
            return true;
        }
        world.setHooks({
            customFilter,
        });
        calls.length = 0;
        world.reset();

        assert.deepEquals(
            {
                calls: calls.map(([name]) => name),
                hookIds: [...wasm.anthaWorldHooks.keys()],
                hooks: wasm.anthaWorldHooks.get(6)?.().customFilter === customFilter,
            },
            {
                calls: [
                    '_destroyWorld',
                    '_setHitEventThreshold',
                    'writeSettings',
                    '_setWorldSettings',
                    '_setHooks',
                ],
                hookIds: [6],
                hooks: true,
            },
        );
    });

    it('destroys bodies and counts awake bodies', () => {
        const {world, calls} = createFakeWorld();
        world.destroyBody(
            createBody({
                entityId: 1,
                index: 7,
                tag: 8,
            }),
        );

        assert.deepEquals(
            {
                calls,
                awake: world.getAwakeBodyCount(),
            },
            {
                calls: [
                    [
                        '_destroyBody',
                        7,
                        8,
                    ],
                ],
                awake: 3,
            },
        );
    });

    it('throws from every world call after being destroyed, and destroys once', () => {
        const {world, calls, wasm} = createFakeWorld();
        world.destroy();
        world.destroy();
        const body = createBody({
            entityId: 1,
            index: 0,
            tag: 0,
        });

        assert.deepEquals(
            {
                calls,
                hookIds: [...wasm.anthaWorldHooks.keys()],
            },
            {
                calls: [
                    [
                        '_destroyWorld',
                        5,
                    ],
                ],
                hookIds: [],
            },
        );
        [
            () => world.setHitEventThreshold(1),
            () => world.setSettings({}),
            () => world.setHooks({}),
            () => world.reset(),
            () => world.destroyBody(body),
            () => world.getAwakeBodyCount(),
            () => world.startRecording(),
            () => world.isRecording(),
            () => world.stopRecording(),
            () => {
                return world.createPhysicsState({
                    bodies: [],
                    droppedBodies: [],
                    joints: [],
                });
            },
            () => {
                return world.assertValidPhysicsState({
                    state: new Uint8Array(),
                    bodyCount: 0,
                    jointCount: 0,
                });
            },
            () => {
                return world.restorePhysicsState({
                    state: new Uint8Array(),
                    bodies: [],
                    joints: [],
                });
            },
        ].forEach((call) => {
            assert.throws(call, {
                matchMessage: 'The physics world has been destroyed.',
            });
        });
    });

    it('starts recording or throws the matching reason', () => {
        const messages = [
            undefined,
            'The physics world is already recording.',
            'A recording physics world cannot have hooks.',
            recordingPreSolveMessage,
        ];

        const results = messages.map((message, code) => {
            const {world} = createFakeWorld({
                _startRecording() {
                    return code;
                },
            });
            try {
                world.startRecording();
                return undefined;
            } catch (error) {
                return error instanceof Error ? error.message : undefined;
            }
        });

        assert.deepEquals(results, messages);
    });

    it('rejects start codes it does not know', () => {
        const {world} = createFakeWorld({
            _startRecording() {
                return 99;
            },
        });

        assert.throws(() => world.startRecording());
    });

    it('reports whether it is recording', () => {
        const {world} = createFakeWorld({
            _isRecording() {
                return 1;
            },
        });

        assert.isTrue(world.isRecording());
        assert.isFalse(createFakeWorld().world.isRecording());
    });

    it('returns the recording bytes after the size prefix', () => {
        const {world, wasm} = createFakeWorld({
            _stopRecording() {
                return outputPointer;
            },
        });
        wasm.HEAP32[outputPointer / Int32Array.BYTES_PER_ELEMENT] = 3;
        wasm.HEAPU8.set(
            [
                11,
                12,
                13,
                14,
            ],
            outputPointer + Int32Array.BYTES_PER_ELEMENT,
        );

        assert.deepEquals(
            [...world.stopRecording()],
            [
                11,
                12,
                13,
            ],
        );
    });

    it('throws when stopping a world that is not recording', () => {
        const {world} = createFakeWorld();

        assert.throws(() => world.stopRecording(), {
            matchMessage: 'The physics world is not recording.',
        });
    });

    it('snapshots body, dropped body, then joint ids', () => {
        const {world, wasm, calls, reservedByteLengths} = createFakeWorld();
        wasm.HEAPU8.set(
            [
                1,
                2,
                3,
                4,
            ],
            outputPointer,
        );
        wasm.HEAP32[outputPointer / Int32Array.BYTES_PER_ELEMENT + 1] = 8;
        const state = world.createPhysicsState({
            bodies: [
                createBody({
                    entityId: 1,
                    index: 10,
                    tag: 11,
                }),
            ],
            droppedBodies: [
                createBody({
                    entityId: 2,
                    index: 12,
                    tag: 13,
                }),
            ],
            joints: [
                {
                    jointId: 1,
                    native: {
                        index: 14,
                        tag: 15,
                    },
                },
            ],
        });

        assert.deepEquals(
            {
                calls,
                reservedByteLengths,
                ids: [
                    ...wasm.HEAP32.subarray(
                        inputPointer / Int32Array.BYTES_PER_ELEMENT,
                        inputPointer / Int32Array.BYTES_PER_ELEMENT + 6,
                    ),
                ],
                stateLength: state.length,
                stateStart: [...state.subarray(0, 4)],
            },
            {
                calls: [
                    [
                        '_createSnapshot',
                        5,
                        1,
                        1,
                        1,
                    ],
                ],
                reservedByteLengths: [24],
                ids: [
                    10,
                    11,
                    12,
                    13,
                    14,
                    15,
                ],
                stateLength: 8,
                stateStart: [
                    1,
                    2,
                    3,
                    4,
                ],
            },
        );
    });

    describe('assertValidPhysicsState', () => {
        function createState({
            bodyCount,
            jointCount,
        }: Readonly<{bodyCount: number; jointCount: number}>) {
            return new Uint8Array(
                new Int32Array([
                    0,
                    0,
                    bodyCount,
                    0,
                    jointCount,
                ]).buffer,
            );
        }

        it('accepts a matching state and copies it into the input buffer', () => {
            const {world, wasm} = createFakeWorld();
            world.assertValidPhysicsState({
                state: createState({
                    bodyCount: 2,
                    jointCount: 1,
                }),
                bodyCount: 2,
                jointCount: 1,
            });

            assert.strictEquals(wasm.HEAP32[inputPointer / Int32Array.BYTES_PER_ELEMENT + 2], 2);
        });

        it('rejects states the module does not recognize', () => {
            const {world} = createFakeWorld({
                _isValidSnapshot() {
                    return 0;
                },
            });

            assert.throws(
                () => {
                    return world.assertValidPhysicsState({
                        state: createState({
                            bodyCount: 0,
                            jointCount: 0,
                        }),
                        bodyCount: 0,
                        jointCount: 0,
                    });
                },
                {
                    matchMessage: 'it is not from createPhysicsState',
                },
            );
        });

        it('rejects mismatched body or joint counts', () => {
            const {world} = createFakeWorld();
            const state = createState({
                bodyCount: 2,
                jointCount: 1,
            });

            assert.throws(
                () => {
                    return world.assertValidPhysicsState({
                        state,
                        bodyCount: 3,
                        jointCount: 1,
                    });
                },
                {
                    matchMessage: 'it has 2 bodies and 1 joints, not 3 and 1.',
                },
            );
            assert.throws(() => {
                return world.assertValidPhysicsState({
                    state,
                    bodyCount: 2,
                    jointCount: 0,
                });
            });
        });
    });

    describe('restorePhysicsState', () => {
        it('writes the state and entity ids, then reassigns native ids', () => {
            const {world, wasm, calls, reservedByteLengths} = createFakeWorld({
                _restoreSnapshot(worldId, byteLength) {
                    calls.push([
                        '_restoreSnapshot',
                        worldId,
                        byteLength,
                    ]);
                    return outputPointer;
                },
            });
            wasm.HEAP32.set(
                [
                    30,
                    31,
                    32,
                    33,
                ],
                outputPointer / Int32Array.BYTES_PER_ELEMENT,
            );
            const body = createBody({
                entityId: 40,
                index: 0,
                tag: 0,
            });
            const joint: FakeJoint = {
                jointId: 50,
                native: {
                    index: 0,
                    tag: 0,
                },
            };
            world.restorePhysicsState({
                state: new Uint8Array([
                    1,
                    2,
                    3,
                    4,
                    5,
                ]),
                bodies: [body],
                joints: [joint],
            });

            assert.deepEquals(
                {
                    calls,
                    reservedByteLengths,
                    bytes: [...wasm.HEAPU8.subarray(inputPointer, inputPointer + 5)],
                    entityIds: [
                        ...wasm.HEAP32.subarray(
                            (inputPointer + 8) / Int32Array.BYTES_PER_ELEMENT,
                            (inputPointer + 16) / Int32Array.BYTES_PER_ELEMENT,
                        ),
                    ],
                    bodyId: body.bodyId,
                    jointId: joint.native,
                },
                {
                    calls: [
                        [
                            '_restoreSnapshot',
                            5,
                            5,
                        ],
                        [
                            'writeGravity',
                            5,
                        ],
                        [
                            '_setHitEventThreshold',
                            5,
                            1,
                        ],
                        [
                            'writeSettings',
                            {
                                speed: 1,
                                extra: 2,
                            },
                        ],
                        [
                            '_setWorldSettings',
                            5,
                        ],
                    ],
                    reservedByteLengths: [16],
                    bytes: [
                        1,
                        2,
                        3,
                        4,
                        5,
                    ],
                    entityIds: [
                        40,
                        50,
                    ],
                    bodyId: {
                        index: 30,
                        tag: 31,
                    },
                    jointId: {
                        index: 32,
                        tag: 33,
                    },
                },
            );
        });

        it('refuses to restore while recording', () => {
            const {world} = createFakeWorld({
                _isRecording() {
                    return 1;
                },
            });

            assert.throws(
                () => {
                    return world.restorePhysicsState({
                        state: new Uint8Array(),
                        bodies: [],
                        joints: [],
                    });
                },
                {
                    matchMessage:
                        'FakeEngine cannot restore a physics state while the world is recording.',
                },
            );
        });

        it('throws when the engine fails to restore', () => {
            const {world} = createFakeWorld({
                _restoreSnapshot() {
                    return 0;
                },
            });

            assert.throws(
                () => {
                    return world.restorePhysicsState({
                        state: new Uint8Array(),
                        bodies: [],
                        joints: [],
                    });
                },
                {
                    matchMessage: 'FakeEngine could not restore the physics state.',
                },
            );
        });
    });
});
