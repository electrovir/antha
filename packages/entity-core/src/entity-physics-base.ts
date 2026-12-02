import {type BodyType} from './physics-world.js';
import {readWasmFloat32At, type WasmMemoryModule} from './wasm-memory.js';

/**
 * The body functions of a physics module that are the same in every dimension.
 *
 * @category Internal
 */
export type EntityPhysicsModule = WasmMemoryModule & {
    /** Takes one of the module's body type ids. */
    _setBodyType(index: number, tag: number, bodyType: number): void;
    /** Enables (nonzero) or disables (0) the body. */
    _setEnabled(index: number, tag: number, isEnabled: number): void;
    /** Marks the body as a bullet (nonzero) or not (0). */
    _setBullet(index: number, tag: number, isBullet: number): void;
    /** Wakes (nonzero) or sleeps (0) the body. */
    _setAwake(index: number, tag: number, isAwake: number): void;
    /** Sets the multiplier on world gravity for the body. */
    _setGravityScale(index: number, tag: number, gravityScale: number): void;
    /** Sets the body's linear and angular damping. */
    _setDamping(index: number, tag: number, linearDamping: number, angularDamping: number): void;
    /** Sets the speed below which the body may fall asleep. */
    _setSleepThreshold(index: number, tag: number, sleepThreshold: number): void;
    /** Turns hit events for the body on (nonzero) or off (0). */
    _setHitEvents(index: number, tag: number, enableHitEvents: number): void;
    /** Lets the body fall asleep (nonzero) or keeps it awake (0). */
    _setSleepEnabled(index: number, tag: number, isSleepEnabled: number): void;
    /**
     * Returns a pointer to the body's transform floats followed by whether it is awake, in the
     * layout bindings.c documents.
     */
    _readBodyTransform(index: number, tag: number): number;
};

/**
 * The scalar body settings a physics module's `readSettings` reads, which are the same in every
 * dimension.
 *
 * @category Internal
 */
export type BodySettings = {
    type: BodyType;
    isDisabled: boolean;
    isBullet: boolean;
    isAwake: boolean;
    gravityScale: number;
    linearDamping: number;
    angularDamping: number;
    sleepThreshold: number;
};

/**
 * The part of an entity's physics body that does not depend on the number of dimensions: the body
 * settings that are plain numbers and flags, sleeping, and the transforms the view interpolates
 * through.
 *
 * @category Internal
 */
export abstract class EntityPhysicsBase<Module extends EntityPhysicsModule, Transform> {
    protected readonly wasm: Module;
    /** The native body this controls. */
    public readonly bodyId: Readonly<{
        index: number;
        tag: number;
    }>;
    /**
     * The transform after the second most recent step, the start of the motion the view
     * interpolates through.
     */
    public previousTransform: Transform;
    /** The transform after the most recent step. */
    public currentTransform: Transform;
    /** Whether the last recorded step found the body static or asleep. */
    protected isAtRest = false;
    /** See `enableHitEvents` in the body state. */
    protected enableHitEvents: boolean;
    /** See `isSleepDisabled` in the body state. */
    protected isSleepDisabled: boolean;

    constructor({
        wasm,
        bodyId,
        enableHitEvents,
        isSleepDisabled,
    }: Readonly<{
        wasm: Module;
        bodyId: EntityPhysicsBase<Module, Transform>['bodyId'];
        enableHitEvents: boolean;
        isSleepDisabled: boolean;
    }>) {
        this.wasm = wasm;
        this.bodyId = bodyId;
        this.enableHitEvents = enableHitEvents;
        this.isSleepDisabled = isSleepDisabled;
        this.currentTransform = this.readTransform();
        this.previousTransform = this.currentTransform;
    }

    /** Reads the body's current transform from the native module. */
    protected abstract readTransform(): Transform;

    /** The float slot of `_readBodyTransform`'s output that says whether the body is awake. */
    protected abstract readonly isAwakeTransformSlot: number;

    /** Reads the transform from `_readBodyTransform`'s output. */
    protected abstract readTransformAt(pointer: number): Transform;

    /**
     * Saves the transform the last step produced. Called by the entity store after each step.
     * Static and sleeping bodies keep their transform: the step that put a body to sleep records
     * its final transform with no previous one to slide from.
     */
    public recordStep() {
        const pointer = this.wasm._readBodyTransform(this.bodyId.index, this.bodyId.tag);
        const isAwake =
            readWasmFloat32At({
                wasmModule: this.wasm,
                pointer,
                index: this.isAwakeTransformSlot,
            }) !== 0;
        if (!isAwake && this.isAtRest) {
            return;
        }
        const transform = this.readTransformAt(pointer);
        this.isAtRest = !isAwake;
        this.previousTransform = isAwake ? this.currentTransform : transform;
        this.currentTransform = transform;
    }

    /** Stops the view from sliding between the old and new transform after a teleport. */
    protected snapTransform() {
        this.currentTransform = this.readTransform();
        this.previousTransform = this.currentTransform;
    }

    /** Lets the body sleep only when sleep is not disabled and it has shapes. */
    protected updateSleepEnabled(hasShapes: boolean) {
        /** See the matching `createBody` argument. */
        this.wasm._setSleepEnabled(
            this.bodyId.index,
            this.bodyId.tag,
            Number(!this.isSleepDisabled && hasShapes),
        );
    }

    /** Whether the body falls asleep once it stays still. A body without shapes never does. */
    public isSleepEnabled() {
        return !this.isSleepDisabled;
    }

    /** Reads the body's settings from the native module. */
    protected abstract readBodySettings(): BodySettings;

    /** The native module's number for each {@link BodyType}. */
    protected abstract readonly bodyTypeIds: Readonly<Record<BodyType, number>>;

    /** Recomputes the body's mass after its type or shapes change. */
    protected abstract reapplyMassData(): void;

    /** Static bodies never move, kinematic bodies move only by their velocity. */
    public getType() {
        return this.readBodySettings().type;
    }

    /**
     * Changing a static body to dynamic gives it mass from its shapes, or from the body's explicit
     * mass data.
     */
    public setType(type: BodyType) {
        this.wasm._setBodyType(this.bodyId.index, this.bodyId.tag, this.bodyTypeIds[type]);
        this.reapplyMassData();
    }

    /** A disabled body stays where it is, touches nothing, and isn't found by queries. */
    public isEnabled() {
        return !this.readBodySettings().isDisabled;
    }

    /** See {@link EntityPhysicsBase.isEnabled}. */
    public setEnabled(isEnabled: boolean) {
        this.wasm._setEnabled(this.bodyId.index, this.bodyId.tag, Number(isEnabled));
    }

    /** See `isBullet` in the physics definition. */
    public isBullet() {
        return this.readBodySettings().isBullet;
    }

    /** See `isBullet` in the physics definition. */
    public setBullet(isBullet: boolean) {
        this.wasm._setBullet(this.bodyId.index, this.bodyId.tag, Number(isBullet));
    }

    /**
     * A body that has stayed still for a while falls asleep and skips simulation until something
     * touches it or one of its methods moves it.
     */
    public isAwake() {
        return this.readBodySettings().isAwake;
    }

    /** Putting a body to sleep also stops it. */
    public setAwake(isAwake: boolean) {
        this.wasm._setAwake(this.bodyId.index, this.bodyId.tag, Number(isAwake));
    }

    /** See `gravityScale` in the physics definition. */
    public getGravityScale() {
        return this.readBodySettings().gravityScale;
    }

    /** See `gravityScale` in the physics definition. */
    public setGravityScale(gravityScale: number) {
        this.wasm._setGravityScale(this.bodyId.index, this.bodyId.tag, gravityScale);
    }

    /** See `linearDamping` in the physics definition. */
    public getLinearDamping() {
        return this.readBodySettings().linearDamping;
    }

    /** See `linearDamping` in the physics definition. */
    public setLinearDamping(linearDamping: number) {
        this.wasm._setDamping(
            this.bodyId.index,
            this.bodyId.tag,
            linearDamping,
            this.getAngularDamping(),
        );
    }

    /** See `angularDamping` in the physics definition. */
    public getAngularDamping() {
        return this.readBodySettings().angularDamping;
    }

    /** See `angularDamping` in the physics definition. */
    public setAngularDamping(angularDamping: number) {
        this.wasm._setDamping(
            this.bodyId.index,
            this.bodyId.tag,
            this.getLinearDamping(),
            angularDamping,
        );
    }

    /** The speed that the body must stay under before it can fall asleep. */
    public getSleepThreshold() {
        return this.readBodySettings().sleepThreshold;
    }

    /** See {@link EntityPhysicsBase.getSleepThreshold}. */
    public setSleepThreshold(sleepThreshold: number) {
        this.wasm._setSleepThreshold(this.bodyId.index, this.bodyId.tag, sleepThreshold);
    }

    /** Whether this body's fast collisions reach the `contactHit` entity hook. */
    public areHitEventsEnabled() {
        return this.enableHitEvents;
    }

    /** See {@link EntityPhysicsBase.areHitEventsEnabled}. */
    public setHitEventsEnabled(isEnabled: boolean) {
        this.wasm._setHitEvents(this.bodyId.index, this.bodyId.tag, Number(isEnabled));
        this.enableHitEvents = isEnabled;
    }
}
