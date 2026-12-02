import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {
    EntityPhysicsBase,
    type BodySettings,
    type EntityPhysicsModule,
} from './entity-physics-base.js';
import {BodyType} from './physics-world.js';

const bodyTypeIds = {
    [BodyType.Static]: 10,
    [BodyType.Kinematic]: 11,
    [BodyType.Dynamic]: 12,
} as const satisfies Record<BodyType, number>;

function createModule() {
    const buffer = new ArrayBuffer(64);
    const calls: Array<{
        name: string;
        args: ReadonlyArray<number>;
    }> = [];

    function record(name: string) {
        return (...args: ReadonlyArray<number>) => {
            calls.push({
                name,
                args,
            });
        };
    }

    const HEAPF32 = new Float32Array(buffer);
    HEAPF32[0] = 1;

    return {
        calls,
        HEAPU8: new Uint8Array(buffer),
        HEAP32: new Int32Array(buffer),
        HEAPF32,
        _reserveInput() {
            return 0;
        },
        _setBodyType: record('_setBodyType'),
        _setEnabled: record('_setEnabled'),
        _setBullet: record('_setBullet'),
        _setAwake: record('_setAwake'),
        _setGravityScale: record('_setGravityScale'),
        _setDamping: record('_setDamping'),
        _setSleepThreshold: record('_setSleepThreshold'),
        _setHitEvents: record('_setHitEvents'),
        _setSleepEnabled: record('_setSleepEnabled'),
        _readBodyTransform(
            ...args: [
                number,
                number,
            ]
        ) {
            record('_readBodyTransform')(...args);
            return 16;
        },
    } satisfies EntityPhysicsModule & {calls: unknown};
}

const defaultSettings: BodySettings = {
    type: BodyType.Dynamic,
    isDisabled: false,
    isBullet: true,
    isAwake: true,
    gravityScale: 2,
    linearDamping: 0.5,
    angularDamping: 0.25,
    sleepThreshold: 0.125,
};

class FakeEntityPhysics extends EntityPhysicsBase<ReturnType<typeof createModule>, number> {
    public settings = defaultSettings;
    public massDataCount = 0;
    protected readonly isAwakeTransformSlot = 1;
    protected readonly bodyTypeIds = bodyTypeIds;

    protected readTransform() {
        return this.wasm.HEAPF32[0] ?? Number.NaN;
    }

    protected readTransformAt(pointer: number) {
        return this.wasm.HEAPF32[pointer / Float32Array.BYTES_PER_ELEMENT] ?? Number.NaN;
    }

    protected readBodySettings() {
        return this.settings;
    }

    protected reapplyMassData() {
        this.massDataCount++;
    }

    public snap() {
        this.snapTransform();
    }

    public updateSleep(hasShapes: boolean) {
        this.updateSleepEnabled(hasShapes);
    }
}

function createPhysics({isSleepDisabled = false}: Readonly<{isSleepDisabled?: boolean}> = {}) {
    const wasm = createModule();
    const physics = new FakeEntityPhysics({
        wasm,
        bodyId: {
            index: 3,
            tag: 4,
        },
        enableHitEvents: false,
        isSleepDisabled,
    });
    return {
        wasm,
        physics,
    };
}

function writeTransform(
    wasm: ReturnType<typeof createModule>,
    {position, isAwake}: Readonly<{position: number; isAwake: boolean}>,
) {
    wasm.HEAPF32.set(
        [
            position,
            Number(isAwake),
        ],
        4,
    );
}

describe(EntityPhysicsBase.name, () => {
    it('starts with the live transform as both transforms', () => {
        const {physics} = createPhysics();

        assert.deepEquals(
            {
                previous: physics.previousTransform,
                current: physics.currentTransform,
            },
            {
                previous: 1,
                current: 1,
            },
        );
    });

    it('slides from the current transform while awake and keeps resting bodies still', () => {
        const {wasm, physics} = createPhysics();
        const transforms: number[][] = [];
        function snapshot() {
            transforms.push([
                physics.previousTransform,
                physics.currentTransform,
            ]);
        }

        writeTransform(wasm, {
            position: 5,
            isAwake: true,
        });
        physics.recordStep();
        snapshot();

        writeTransform(wasm, {
            position: 6,
            isAwake: false,
        });
        physics.recordStep();
        snapshot();

        writeTransform(wasm, {
            position: 7,
            isAwake: false,
        });
        physics.recordStep();
        snapshot();

        writeTransform(wasm, {
            position: 8,
            isAwake: true,
        });
        physics.recordStep();
        snapshot();

        assert.deepEquals(transforms, [
            [
                1,
                5,
            ],
            [
                6,
                6,
            ],
            [
                6,
                6,
            ],
            [
                6,
                8,
            ],
        ]);
        assert.deepEquals(wasm.calls[0], {
            name: '_readBodyTransform',
            args: [
                3,
                4,
            ],
        });
    });

    it('snaps both transforms to the live transform', () => {
        const {wasm, physics} = createPhysics();
        wasm.HEAPF32[0] = 9;
        physics.snap();

        assert.deepEquals(
            [
                physics.previousTransform,
                physics.currentTransform,
            ],
            [
                9,
                9,
            ],
        );
    });

    it('only lets bodies with shapes sleep when sleep is not disabled', () => {
        const sleepy = createPhysics();
        const disabled = createPhysics({
            isSleepDisabled: true,
        });
        sleepy.physics.updateSleep(true);
        sleepy.physics.updateSleep(false);
        disabled.physics.updateSleep(true);

        assert.deepEquals(
            {
                sleepy: sleepy.wasm.calls.map(({args}) => args[2]),
                disabled: disabled.wasm.calls.map(({args}) => args[2]),
                isSleepEnabled: [
                    sleepy.physics.isSleepEnabled(),
                    disabled.physics.isSleepEnabled(),
                ],
            },
            {
                sleepy: [
                    1,
                    0,
                ],
                disabled: [0],
                isSleepEnabled: [
                    true,
                    false,
                ],
            },
        );
    });

    it('reads settings through the subclass', () => {
        const {physics} = createPhysics();

        assert.deepEquals(
            {
                type: physics.getType(),
                isEnabled: physics.isEnabled(),
                isBullet: physics.isBullet(),
                isAwake: physics.isAwake(),
                gravityScale: physics.getGravityScale(),
                linearDamping: physics.getLinearDamping(),
                angularDamping: physics.getAngularDamping(),
                sleepThreshold: physics.getSleepThreshold(),
                hitEvents: physics.areHitEventsEnabled(),
            },
            {
                type: BodyType.Dynamic,
                isEnabled: true,
                isBullet: true,
                isAwake: true,
                gravityScale: 2,
                linearDamping: 0.5,
                angularDamping: 0.25,
                sleepThreshold: 0.125,
                hitEvents: false,
            },
        );
    });

    it('writes settings to the native module with the body id', () => {
        const {wasm, physics} = createPhysics();
        physics.setType(BodyType.Kinematic);
        physics.setEnabled(false);
        physics.setBullet(true);
        physics.setAwake(false);
        physics.setGravityScale(3);
        physics.setLinearDamping(0.75);
        physics.setAngularDamping(0.625);
        physics.setSleepThreshold(0.5);
        physics.setHitEventsEnabled(true);

        assert.deepEquals(
            {
                calls: wasm.calls,
                massDataCount: physics.massDataCount,
                hitEvents: physics.areHitEventsEnabled(),
            },
            {
                calls: [
                    {
                        name: '_setBodyType',
                        args: [
                            3,
                            4,
                            11,
                        ],
                    },
                    {
                        name: '_setEnabled',
                        args: [
                            3,
                            4,
                            0,
                        ],
                    },
                    {
                        name: '_setBullet',
                        args: [
                            3,
                            4,
                            1,
                        ],
                    },
                    {
                        name: '_setAwake',
                        args: [
                            3,
                            4,
                            0,
                        ],
                    },
                    {
                        name: '_setGravityScale',
                        args: [
                            3,
                            4,
                            3,
                        ],
                    },
                    {
                        name: '_setDamping',
                        args: [
                            3,
                            4,
                            0.75,
                            0.25,
                        ],
                    },
                    {
                        name: '_setDamping',
                        args: [
                            3,
                            4,
                            0.5,
                            0.625,
                        ],
                    },
                    {
                        name: '_setSleepThreshold',
                        args: [
                            3,
                            4,
                            0.5,
                        ],
                    },
                    {
                        name: '_setHitEvents',
                        args: [
                            3,
                            4,
                            1,
                        ],
                    },
                ],
                massDataCount: 1,
                hitEvents: true,
            },
        );
    });
});
