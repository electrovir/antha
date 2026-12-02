import {assertWrap, check} from '@augment-vir/assert';
import {makeWritable} from '@augment-vir/common';
import {type BindingTemplate, flattenBindingValues, readBindingValues} from './binding-values.js';
import {type EntityStore} from './entity-store.js';
import {type WorldHooks} from './physics-world.js';
import {readWasmFloat32s, readWasmInt32s, type WasmMemoryModule} from './wasm-memory.js';

/**
 * The world functions of a physics module that are the same in every dimension.
 *
 * @category Internal
 */
export type PhysicsWorldModule<Hooks> = WasmMemoryModule & {
    /** Read by bindings.c, keyed by world id. */
    anthaWorldHooks: Map<number, () => Hooks>;
    /** Returns a pointer to the module's default world settings. */
    _readDefaultWorldSettings(): number;
    /** Applies the settings in the module's input buffer to the world. */
    _setWorldSettings(worldId: number): void;
    /** Sets the speed a collision needs to be reported as a hit. */
    _setHitEventThreshold(worldId: number, speed: number): void;
    /** Turns the world's JavaScript hooks on (nonzero) or off (0), one flag per hook. */
    _setHooks(
        worldId: number,
        hasCustomFilter: number,
        hasPreSolve: number,
        hasMixFriction: number,
        hasMixRestitution: number,
    ): void;
    /** Frees the world and everything in it. */
    _destroyWorld(worldId: number): void;
    /** Removes the body from its world. */
    _destroyBody(index: number, tag: number): void;
    /** Returns how many bodies in the world are awake. */
    _getAwakeBodyCount(worldId: number): number;
    /** Returns a `RecordingStart` code. */
    _startRecording(worldId: number): number;
    /** Returns nonzero while the world is recording. */
    _isRecording(worldId: number): number;
    /**
     * Returns a pointer to the recording's size followed by its bytes, or 0 when the world wasn't
     * recording.
     */
    _stopRecording(worldId: number): number;
    /**
     * Snapshots the world, reading body then dropped body then joint ids from the input buffer.
     * Returns a pointer to the snapshot, whose second int32 is its byte size.
     */
    _createSnapshot(
        worldId: number,
        bodyCount: number,
        droppedBodyCount: number,
        jointCount: number,
    ): number;
    /** Returns nonzero when the input buffer holds a snapshot of this many bytes. */
    _isValidSnapshot(byteLength: number): number;
    /**
     * Restores the snapshot in the input buffer. Returns a pointer to the restored native ids, or 0
     * on failure.
     */
    _restoreSnapshot(worldId: number, byteLength: number): number;
};

/** The return values of `startRecording` in bindings.c. */
enum RecordingStart {
    Started,
    AlreadyRecording,
    HasHooks,
    HasPreSolveShapes,
}

const recordingHooksMessage = 'A recording physics world cannot have hooks.';

/**
 * Shown when a recording world would get a shape that Box2D or Box3D can't record.
 *
 * @category Internal
 */
export const recordingPreSolveMessage =
    'A recording physics world cannot have shapes with oneWayDirection or enablePreSolve.';

/**
 * Reads a module's default world settings, for the initial settings of a {@link PhysicsWorldBase}.
 *
 * @category Internal
 */
export function readDefaultWorldSettings<const Template extends Readonly<BindingTemplate>>(
    wasm: Readonly<PhysicsWorldModule<object>>,
    template: Template,
) {
    return readBindingValues(
        template,
        readWasmFloat32s(
            wasm,
            wasm._readDefaultWorldSettings(),
            flattenBindingValues(template, undefined).length,
        ),
    );
}

/**
 * Identifies a body or joint in a native physics world. A destroyed one's `tag` stops matching.
 *
 * @category Internal
 */
export type NativeId = {
    index: number;
    tag: number;
};

/**
 * The part of a physics world that does not depend on the number of dimensions: native world
 * lifetime, settings, hooks, recording, and snapshots.
 *
 * @category Internal
 */
export abstract class PhysicsWorldBase<
    Module extends PhysicsWorldModule<Hooks>,
    Gravity extends object,
    Settings extends object,
    Hooks extends WorldHooks<never>,
    Body extends Readonly<{
        bodyId: Readonly<NativeId>;
        shapeSettings: Readonly<{
            entityId: number;
        }>;
    }>,
    Joint extends Readonly<{
        jointId: number;
    }>,
> {
    protected worldId: number | undefined;
    protected hitEventThreshold = 1;
    protected hooks = {} satisfies WorldHooks<never> as Hooks;

    protected constructor(
        protected readonly wasm: Module,
        protected gravity: Gravity,
        protected settings: Settings,
    ) {
        this.createWorld();
    }

    /** Creates the native world with {@link gravity}. */
    protected abstract createNativeWorld(): number;

    /** Writes {@link settings} into the native world. */
    protected abstract writeSettings(): void;

    /** @throws Error if the settings are not valid. */
    protected abstract assertValidSettings(settings: Readonly<Settings>): void;

    /** Names the physics engine in error messages. */
    protected abstract readonly engineName: string;

    /** Writes {@link gravity} into the native world. */
    protected abstract writeGravity(worldId: number): void;

    /** The joint's id in the native world. */
    protected abstract readNativeJointId(joint: Readonly<Joint>): Readonly<NativeId>;

    /** Points the joint at a new native joint, such as after a restore. */
    protected abstract writeNativeJointId(joint: Joint, nativeJointId: Readonly<NativeId>): void;

    /** Creates the native world. */
    protected createWorld() {
        const worldId = this.createNativeWorld();
        this.worldId = worldId;
        this.wasm._setHitEventThreshold(worldId, this.hitEventThreshold);
        this.applySettings(worldId);
        this.wasm.anthaWorldHooks.set(worldId, () => {
            return this.hooks;
        });
        this.applyHooks(worldId);
    }

    /** Tells the bindings which of {@link hooks} are set, so they only call the ones that are. */
    protected applyHooks(worldId: number) {
        this.wasm._setHooks(
            worldId,
            Number(!!this.hooks.customFilter),
            Number(!!this.hooks.preSolve),
            Number(!!this.hooks.mixFriction),
            Number(!!this.hooks.mixRestitution),
        );
    }

    /** Destroys the native world and forgets its hooks. */
    protected destroyWorld(worldId: number) {
        this.wasm._destroyWorld(worldId);
        this.wasm.anthaWorldHooks.delete(worldId);
    }

    /** Writes {@link settings} into the native world. */
    protected applySettings(worldId: number) {
        this.writeSettings();
        this.wasm._setWorldSettings(worldId);
    }

    /** @throws Error if the world was destroyed. */
    protected requireWorld() {
        if (this.worldId == undefined) {
            throw new Error('The physics world has been destroyed.');
        }
        return this.worldId;
    }

    /**
     * Sets how fast, in game units per second, two shapes must close in on each other for their
     * collision to reach the `contactHit` entity hook.
     *
     * @default 1
     */
    public setHitEventThreshold(speed: number) {
        this.wasm._setHitEventThreshold(this.requireWorld(), speed);
        this.hitEventThreshold = speed;
    }

    /** Game units per second. */
    public getHitEventThreshold() {
        return this.hitEventThreshold;
    }

    /** Settings left out keep their current values. Every world starts with the engine's defaults. */
    public setSettings(settings: Readonly<Partial<Settings>>) {
        const worldId = this.requireWorld();
        const merged = {
            ...this.settings,
            ...settings,
        };
        this.assertValidSettings(merged);
        this.settings = merged;
        this.applySettings(worldId);
    }

    /** A copy, so changing it does not change the world. Use {@link setSettings} for that. */
    public getSettings() {
        return {
            ...this.settings,
        };
    }

    /**
     * Sets the callbacks the world runs while stepping, which are kept through reset and left out
     * of snapshots. Hooks left out keep their current callbacks, and `undefined` removes one. Hooks
     * must not throw or change the world.
     */
    public setHooks(hooks: Readonly<Hooks>) {
        const worldId = this.requireWorld();
        const merged = {
            ...this.hooks,
            ...hooks,
        };
        if (this.wasm._isRecording(worldId) && Object.values(merged).some(check.isFunction)) {
            throw new Error(recordingHooksMessage);
        }
        this.hooks = merged;
        this.applyHooks(worldId);
    }

    /** A copy, so changing it does not change the world. Use {@link setHooks} for that. */
    public getHooks() {
        return {
            ...this.hooks,
        };
    }

    /**
     * Destroys every body by replacing the world, so that loading the same snapshot builds the same
     * internal world on every peer. Discards the world's recording.
     */
    public reset() {
        this.destroyWorld(this.requireWorld());
        this.createWorld();
    }

    /** Does nothing if the body was already destroyed. */
    public destroyBody(physics: Readonly<Body>) {
        this.requireWorld();
        this.wasm._destroyBody(physics.bodyId.index, physics.bodyId.tag);
    }

    /** Bodies that are not sleeping, which are the ones each step simulates. */
    public getAwakeBodyCount() {
        return this.wasm._getAwakeBodyCount(this.requireWorld());
    }

    /**
     * Starts recording every step and change to the world, for a physics replay. Recordings can't
     * include callbacks, so while recording, the world can't have hooks or shapes that use
     * `oneWayDirection` or `enablePreSolve`. Resetting the world, such as by loading a snapshot,
     * discards the recording.
     *
     * @throws Error if the world is already recording or uses hooks or those shapes.
     */
    public startRecording() {
        const errorMessages: Record<RecordingStart, string | undefined> = {
            [RecordingStart.Started]: undefined,
            [RecordingStart.AlreadyRecording]: 'The physics world is already recording.',
            [RecordingStart.HasHooks]: recordingHooksMessage,
            [RecordingStart.HasPreSolveShapes]: recordingPreSolveMessage,
        };
        const errorMessage =
            errorMessages[
                assertWrap.isEnumValue(
                    this.wasm._startRecording(this.requireWorld()),
                    RecordingStart,
                )
            ];
        if (errorMessage) {
            throw new Error(errorMessage);
        }
    }

    /** Whether the world is recording its steps, see {@link startRecording}. */
    public isRecording() {
        return !!this.wasm._isRecording(this.requireWorld());
    }

    /**
     * Stops recording and returns the recording, for a physics replay.
     *
     * @throws Error if the world isn't recording.
     */
    public stopRecording() {
        const pointer = this.wasm._stopRecording(this.requireWorld());
        if (!pointer) {
            throw new Error('The physics world is not recording.');
        }
        const [size] = readWasmInt32s(this.wasm, pointer, 1);
        const start = pointer + Int32Array.BYTES_PER_ELEMENT;
        return this.wasm.HEAPU8.slice(start, start + size);
    }

    /**
     * Usually called by {@link EntityStore.createSnapshot}. The state is in the physics engine's own
     * format, which can change in any new version of the engine.
     */
    public createPhysicsState({
        bodies,
        droppedBodies,
        joints,
    }: Readonly<{
        bodies: ReadonlyArray<Readonly<Body>>;
        droppedBodies: ReadonlyArray<Readonly<Body>>;
        joints: ReadonlyArray<Readonly<Joint>>;
    }>) {
        const worldId = this.requireWorld();
        const ids = [
            ...[
                ...bodies,
                ...droppedBodies,
            ].map((body) => body.bodyId),
            ...joints.map((joint) => this.readNativeJointId(joint)),
        ].flatMap((id) => {
            return [
                id.index,
                id.tag,
            ];
        });
        const idsPointer = this.wasm._reserveInput(ids.length * Int32Array.BYTES_PER_ELEMENT);
        this.wasm.HEAP32.set(ids, idsPointer / Int32Array.BYTES_PER_ELEMENT);
        const pointer = this.wasm._createSnapshot(
            worldId,
            bodies.length,
            droppedBodies.length,
            joints.length,
        );
        const [
            ,
            size,
        ] = readWasmInt32s(this.wasm, pointer, 2);
        return this.wasm.HEAPU8.slice(pointer, pointer + size);
    }

    /** Usually called by {@link EntityStore.loadSnapshot}. */
    public assertValidPhysicsState({
        state,
        bodyCount,
        jointCount,
    }: Readonly<{
        state: Uint8Array;
        bodyCount: number;
        jointCount: number;
    }>) {
        this.requireWorld();
        const pointer = this.wasm._reserveInput(state.byteLength);
        this.wasm.HEAPU8.set(state, pointer);
        if (!this.wasm._isValidSnapshot(state.byteLength)) {
            throw new Error('Invalid physics state: it is not from createPhysicsState.');
        }
        const [
            ,
            ,
            savedBodyCount,
            ,
            savedJointCount,
        ] = readWasmInt32s(this.wasm, pointer, 5);
        if (savedBodyCount !== bodyCount || savedJointCount !== jointCount) {
            throw new Error(
                `Invalid physics state: it has ${savedBodyCount} bodies and ${savedJointCount} joints, not ${bodyCount} and ${jointCount}.`,
            );
        }
    }

    /**
     * Usually called by {@link EntityStore.loadSnapshot}, after resetting the world.
     *
     * @throws Error if the physics engine can't read the state or the world is recording, which
     *   leaves the world unchanged.
     */
    public restorePhysicsState({
        state,
        bodies,
        joints,
    }: Readonly<{
        state: Uint8Array;
        bodies: ReadonlyArray<Body>;
        joints: ReadonlyArray<Joint>;
    }>) {
        const worldId = this.requireWorld();
        if (this.wasm._isRecording(worldId)) {
            throw new Error(
                `${this.engineName} cannot restore a physics state while the world is recording.`,
            );
        }
        /** The C side reads these as int32 values, so they must start 4-byte aligned. */
        const idsOffset = Math.ceil(state.byteLength / Int32Array.BYTES_PER_ELEMENT) * 4;
        const pointer = this.wasm._reserveInput(
            idsOffset + (bodies.length + joints.length) * Int32Array.BYTES_PER_ELEMENT,
        );
        this.wasm.HEAPU8.set(state, pointer);
        this.wasm.HEAP32.set(
            [
                ...bodies.map((body) => body.shapeSettings.entityId),
                ...joints.map((joint) => joint.jointId),
            ],
            (pointer + idsOffset) / Int32Array.BYTES_PER_ELEMENT,
        );
        const restoredPointer = this.wasm._restoreSnapshot(worldId, state.byteLength);
        if (!restoredPointer) {
            throw new Error(`${this.engineName} could not restore the physics state.`);
        }
        const restoredIds = readWasmInt32s(
            this.wasm,
            restoredPointer,
            (bodies.length + joints.length) * 2,
        );
        bodies.forEach((body, index) => {
            makeWritable(body).bodyId = {
                index: assertWrap.isDefined(restoredIds[2 * index]),
                tag: assertWrap.isDefined(restoredIds[2 * index + 1]),
            };
        });
        joints.forEach((joint, index) => {
            this.writeNativeJointId(joint, {
                index: assertWrap.isDefined(restoredIds[2 * (bodies.length + index)]),
                tag: assertWrap.isDefined(restoredIds[2 * (bodies.length + index) + 1]),
            });
        });
        this.writeGravity(worldId);
        this.wasm._setHitEventThreshold(worldId, this.hitEventThreshold);
        this.applySettings(worldId);
    }

    /** Destroys the native world. Every later call that needs the world throws. */
    public destroy() {
        if (this.worldId != undefined) {
            this.destroyWorld(this.worldId);
        }
        this.worldId = undefined;
    }
}
