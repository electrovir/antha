import {
    BodyType,
    type CollisionFilter,
    type EntityBody,
    EntityPhysicsBase,
    readWasmFloat32At,
    readWasmFloat32s,
    readWasmOverlaps,
} from '@antha/entity-core';
import {check} from '@augment-vir/assert';
import {
    type Coords,
    createArray,
    filterObject,
    omitObjectKeys,
    type PartialWithUndefined,
    type SelectFrom,
} from '@augment-vir/common';
import {
    assertValidMassData,
    box2dBodyTypes,
    makeRotation,
    readBodyMotion,
    readBodySettings,
    readBodyType,
    writeMassData,
    writeMotionLocks,
} from './body-bindings.js';
import {
    type BodyState,
    type MassData2d,
    type MotionLocks2d,
    type Transform2d,
} from './body-state.js';
import {readBounds, readCoords} from './box2d-bindings.js';
import {type MainModule as Box2dModule} from './box2d/box2d.mjs';
import {readHit} from './physics-world-bindings.js';
import {type PhysicsWorld2d} from './physics-world.js';
import {addShapes} from './shape-creators.js';
import {
    type EntityPhysicsDefinition,
    type PhysicsMaterial,
    type PhysicsShapeDefinition,
} from './shape-definitions.js';
import {assertValidShapes, assertValidUserMaterialId} from './shape-validation.js';

/** Float slots of `readBodyTransform` in bindings.c, which documents the layout. */
enum TransformSlot {
    X = 0,
    Y = 1,
    Angle = 2,
    IsAwake = 3,
}

/**
 * Controls one entity's Box2D body. Positions, lengths, and velocities are in game units.
 *
 * @category Main
 */
export class EntityPhysics2d
    extends EntityPhysicsBase<Box2dModule, Transform2d>
    implements EntityBody<BodyState>
{
    /** See `material` in {@link BodyState}. */
    protected material: Readonly<PhysicsMaterial>;
    /** See `shapes` in {@link BodyState}. */
    protected shapes: ReadonlyArray<Readonly<PhysicsShapeDefinition>> | undefined;
    /** Shape settings that {@link EntityPhysics2d.setShapes} reuses for new shapes. */
    public readonly shapeSettings: Readonly<{
        filter: Readonly<CollisionFilter>;
        entityId: number;
        /** The physics definition's shapes, used while `shapes` is undefined. */
        definitionShapes: ReadonlyArray<Readonly<PhysicsShapeDefinition>>;
    }>;
    /** See `massData` in {@link BodyState}. */
    protected massData: Readonly<MassData2d> | undefined = undefined;

    constructor({
        box2d,
        bodyId,
        material,
        shapes,
        shapeSettings,
        enableHitEvents,
        isSleepDisabled,
    }: Readonly<
        SelectFrom<EntityPhysics2d, {bodyId: true}> & {
            box2d: Box2dModule;
            material: Readonly<PhysicsMaterial>;
            shapes: ReadonlyArray<Readonly<PhysicsShapeDefinition>> | undefined;
            shapeSettings: EntityPhysics2d['shapeSettings'];
            enableHitEvents: boolean;
            isSleepDisabled: boolean;
        }
    >) {
        super({
            wasm: box2d,
            bodyId,
            enableHitEvents,
            isSleepDisabled,
        });
        this.material = material;
        this.shapes = shapes;
        this.shapeSettings = shapeSettings;
    }

    protected readBodySettings() {
        return readBodySettings(this.wasm, this.bodyId);
    }

    protected readonly bodyTypeIds = box2dBodyTypes;

    /** Reads the body's current transform from Box2D. */
    protected readTransform(): Transform2d {
        const body = readBodyMotion(this.wasm, this.bodyId);
        return {
            position: body.position,
            rotation: body.angle,
        };
    }

    protected readonly isAwakeTransformSlot: number = TransformSlot.IsAwake;

    protected readTransformAt(pointer: number) {
        return {
            position: {
                x: readWasmFloat32At({
                    wasmModule: this.wasm,
                    pointer,
                    index: TransformSlot.X,
                }),
                y: readWasmFloat32At({
                    wasmModule: this.wasm,
                    pointer,
                    index: TransformSlot.Y,
                }),
            },
            rotation: readWasmFloat32At({
                wasmModule: this.wasm,
                pointer,
                index: TransformSlot.Angle,
            }),
        };
    }

    /** Game units. */
    public getPosition(): Coords {
        return readBodyMotion(this.wasm, this.bodyId).position;
    }

    /** Teleports the body. Its view jumps straight there instead of sliding. */
    public setPosition(position: Readonly<Coords>) {
        const {rotation} = readBodyMotion(this.wasm, this.bodyId);
        this.wasm._setTransform(
            this.bodyId.index,
            this.bodyId.tag,
            position.x,
            position.y,
            rotation.cosine,
            rotation.sine,
        );
        this.snapTransform();
    }

    /**
     * Rotation in radians, clockwise on screen. Box2D stores rotations as an approximate cosine and
     * sine, so this can differ slightly from the angle last set.
     */
    public getRotation() {
        return readBodyMotion(this.wasm, this.bodyId).angle;
    }

    /** Turns the body instantly. Its view jumps straight there instead of turning. */
    public setRotation(rotation: number) {
        const {position} = readBodyMotion(this.wasm, this.bodyId);
        const newRotation = makeRotation(this.wasm, rotation);
        this.wasm._setTransform(
            this.bodyId.index,
            this.bodyId.tag,
            position.x,
            position.y,
            newRotation.cosine,
            newRotation.sine,
        );
        this.snapTransform();
    }

    /** Game units per second. */
    public getVelocity(): Coords {
        return readBodyMotion(this.wasm, this.bodyId).velocity;
    }

    /** Game units per second. */
    public setVelocity(velocity: Readonly<Coords>) {
        this.wasm._setVelocity(this.bodyId.index, this.bodyId.tag, velocity.x, velocity.y);
    }

    /** Radians per second. */
    public getAngularVelocity() {
        return readBodyMotion(this.wasm, this.bodyId).angularVelocity;
    }

    /** Radians per second, clockwise on screen. */
    public setAngularVelocity(angularVelocity: number) {
        this.wasm._setAngularVelocity(this.bodyId.index, this.bodyId.tag, angularVelocity);
    }

    /**
     * Pushes the body's center during the next step only. Box2D clears forces after each step, so
     * call this every step (from `update()`) for a constant push.
     */
    public applyForce(force: Readonly<Coords>) {
        this.wasm._applyForce(this.bodyId.index, this.bodyId.tag, force.x, force.y);
    }

    /** Changes the body's velocity immediately, by `impulse / mass`. */
    public applyImpulse(impulse: Readonly<Coords>) {
        this.wasm._applyImpulse(this.bodyId.index, this.bodyId.tag, impulse.x, impulse.y);
    }

    /** Total mass from every shape's area and density. Always 0 for static and kinematic bodies. */
    public getMass() {
        return this.wasm._getMass(this.bodyId.index, this.bodyId.tag);
    }

    /**
     * Same as {@link EntityPhysics2d.applyForce} but pushes at `point` (in world space) instead of
     * the center, so it also spins the body.
     */
    public applyForceAtPoint({
        force,
        point,
    }: Readonly<{
        force: Readonly<Coords>;
        point: Readonly<Coords>;
    }>) {
        this.wasm._applyForceAtPoint(
            this.bodyId.index,
            this.bodyId.tag,
            force.x,
            force.y,
            point.x,
            point.y,
        );
    }

    /**
     * Same as {@link EntityPhysics2d.applyImpulse} but pushes at `point` (in world space) instead of
     * the center, so it also spins the body.
     */
    public applyImpulseAtPoint({
        impulse,
        point,
    }: Readonly<{
        impulse: Readonly<Coords>;
        point: Readonly<Coords>;
    }>) {
        this.wasm._applyImpulseAtPoint(
            this.bodyId.index,
            this.bodyId.tag,
            impulse.x,
            impulse.y,
            point.x,
            point.y,
        );
    }

    /**
     * Twists the body clockwise on screen during the next step only. Call this every step for a
     * constant twist.
     */
    public applyTorque(torque: number) {
        this.wasm._applyTorque(this.bodyId.index, this.bodyId.tag, torque);
    }

    /** Changes the body's angular velocity immediately, by `impulse / rotational inertia`. */
    public applyAngularImpulse(impulse: number) {
        this.wasm._applyAngularImpulse(this.bodyId.index, this.bodyId.tag, impulse);
    }

    /** Converts a point relative to the body (its position and rotation) into world space. */
    public getWorldPoint(localPoint: Readonly<Coords>) {
        return readCoords(
            this.wasm,
            this.wasm._getWorldPoint(
                this.bodyId.index,
                this.bodyId.tag,
                localPoint.x,
                localPoint.y,
            ),
        );
    }

    /** Converts a world space point into one relative to the body (its position and rotation). */
    public getLocalPoint(worldPoint: Readonly<Coords>) {
        return readCoords(
            this.wasm,
            this.wasm._getLocalPoint(
                this.bodyId.index,
                this.bodyId.tag,
                worldPoint.x,
                worldPoint.y,
            ),
        );
    }

    /** Rotates a direction from the body's frame into world space. Ignores the body's position. */
    public getWorldVector(localVector: Readonly<Coords>) {
        return readCoords(
            this.wasm,
            this.wasm._getWorldVector(
                this.bodyId.index,
                this.bodyId.tag,
                localVector.x,
                localVector.y,
            ),
        );
    }

    /** Rotates a world space direction into the body's frame. Ignores the body's position. */
    public getLocalVector(worldVector: Readonly<Coords>) {
        return readCoords(
            this.wasm,
            this.wasm._getLocalVector(
                this.bodyId.index,
                this.bodyId.tag,
                worldVector.x,
                worldVector.y,
            ),
        );
    }

    /** The velocity of a world space point moving with the body, including its spin. */
    public getPointVelocity(worldPoint: Readonly<Coords>) {
        return readCoords(
            this.wasm,
            this.wasm._getPointVelocity(
                this.bodyId.index,
                this.bodyId.tag,
                worldPoint.x,
                worldPoint.y,
            ),
        );
    }

    /**
     * Every shape this body touches or is about to touch, as of the last step. `normal` points away
     * from the other shape, toward this body. `separation` is the gap between them, negative while
     * they overlap.
     */
    public getContacts() {
        const pointer = this.wasm._readContacts(this.bodyId.index, this.bodyId.tag);
        const [count] = readWasmFloat32s(this.wasm, pointer, 1);
        const contactsPointer = pointer + Float32Array.BYTES_PER_ELEMENT;

        return createArray(count, (contactIndex) => {
            const [
                normalX,
                normalY,
                separation,
                otherType,
            ] = readWasmFloat32s(
                this.wasm,
                contactsPointer + contactIndex * 4 * Float32Array.BYTES_PER_ELEMENT,
                4,
            );
            return {
                normal: {
                    x: normalX,
                    y: normalY,
                },
                separation,
                otherBodyType: readBodyType(otherType),
            };
        });
    }

    /** See `motionLocks` in {@link EntityPhysicsDefinition}. */
    public getMotionLocks() {
        return readBodySettings(this.wasm, this.bodyId).motionLocks;
    }

    /** Locks left out are unlocked. */
    public setMotionLocks(motionLocks: Readonly<Partial<MotionLocks2d>>) {
        this.wasm._setMotionLocks(
            this.bodyId.index,
            this.bodyId.tag,
            writeMotionLocks(motionLocks),
        );
    }

    /**
     * Sets the velocity that brings a kinematic body to `position` and `rotation` (radians,
     * clockwise on screen) by the end of a step of `stepSeconds`, so that it pushes what it moves
     * into instead of teleporting through it. Leave out `rotation` to keep the current one.
     */
    public setTargetTransform({
        position,
        rotation,
        stepSeconds,
    }: Readonly<
        {
            position: Readonly<Coords>;
            stepSeconds: number;
        } & PartialWithUndefined<{
            rotation: number;
        }>
    >) {
        const targetRotation = check.isNumber(rotation)
            ? makeRotation(this.wasm, rotation)
            : readBodyMotion(this.wasm, this.bodyId).rotation;
        this.wasm._setTargetTransform(
            this.bodyId.index,
            this.bodyId.tag,
            position.x,
            position.y,
            targetRotation.cosine,
            targetRotation.sine,
            stepSeconds,
        );
    }

    /** Material values from earlier {@link EntityPhysics2d.setMaterial} calls. */
    public getMaterial(): PhysicsMaterial {
        return {
            ...this.material,
        };
    }

    /**
     * Changes the material of every shape on the body. Values left out keep their current value,
     * and changing `density` recomputes the body's mass.
     */
    public setMaterial(material: Readonly<PhysicsMaterial>) {
        assertValidUserMaterialId(material);
        this.wasm._setMaterial(
            this.bodyId.index,
            this.bodyId.tag,
            material.density ?? Number.NaN,
            material.friction ?? Number.NaN,
            material.restitution ?? Number.NaN,
            material.rollingResistance ?? Number.NaN,
            material.tangentSpeed ?? Number.NaN,
            material.userMaterialId ?? -1,
        );
        if (material.density != undefined) {
            this.reapplyMassData();
        }
        this.material = {
            ...this.material,
            ...filterObject(material, (key, value) => {
                return value != undefined;
            }),
        };
    }

    /** The body's shapes, from its physics definition until {@link EntityPhysics2d.setShapes}. */
    public getShapes(): PhysicsShapeDefinition[] {
        return structuredClone([...(this.shapes || this.shapeSettings.definitionShapes)]);
    }

    /**
     * Replaces every shape on the body and recomputes its mass. Materials from
     * {@link EntityPhysics2d.setMaterial} still apply to the new shapes.
     *
     * @throws Error if a shape is invalid, keeping the current shapes.
     */
    public setShapes(shapes: ReadonlyArray<Readonly<PhysicsShapeDefinition>>) {
        assertValidShapes(shapes, !!this.wasm._isRecordingBody(this.bodyId.index, this.bodyId.tag));
        const previousShapes = this.shapes || this.shapeSettings.definitionShapes;
        this.replaceShapes(shapes);
        try {
            this.addShapes(shapes);
        } catch (error) {
            this.replaceShapes(previousShapes);
            this.addShapes(previousShapes);
            throw error;
        }
        this.shapes = structuredClone([...shapes]);
    }

    /** Removes the body's shapes, only letting it sleep if it will have any. */
    protected replaceShapes(shapes: ReadonlyArray<Readonly<PhysicsShapeDefinition>>) {
        this.wasm._removeShapes(this.bodyId.index, this.bodyId.tag);
        this.updateSleepEnabled(!!shapes.length);
    }

    /** Box2D recomputes the mass after every shape, density, or type change. */
    protected reapplyMassData() {
        if (this.massData && this.getType() === BodyType.Dynamic) {
            writeMassData(this.wasm, this.bodyId, this.massData);
        }
    }

    /** Adds shapes with this body's material, filter, and hit events, then reapplies its mass data. */
    protected addShapes(shapes: ReadonlyArray<Readonly<PhysicsShapeDefinition>>) {
        addShapes({
            box2d: this.wasm,
            bodyId: this.bodyId,
            shapes,
            materialOverride: this.material,
            filter: this.shapeSettings.filter,
            entityId: this.shapeSettings.entityId,
            enableHitEvents: this.enableHitEvents,
        });
        this.reapplyMassData();
    }

    /** Disabling sleep also wakes the body. */
    public setSleepEnabled(isEnabled: boolean) {
        this.isSleepDisabled = !isEnabled;
        this.updateSleepEnabled(!!(this.shapes || this.shapeSettings.definitionShapes).length);
    }

    /** The mass data in use, whether from the body's shapes or {@link EntityPhysics2d.setMassData}. */
    public getMassData(): MassData2d {
        const [
            mass,
            centerX,
            centerY,
            rotationalInertia,
        ] = readWasmFloat32s(
            this.wasm,
            this.wasm._readMassData(this.bodyId.index, this.bodyId.tag),
            4,
        );
        return {
            mass,
            center: {
                x: centerX,
                y: centerY,
            },
            rotationalInertia,
        };
    }

    /**
     * Replaces the mass the body's shapes give it, until called with `undefined`. The replacement
     * survives shape, density, and type changes, but only applies while the body is dynamic.
     *
     * @throws Error if the mass or rotational inertia is negative or NaN.
     */
    public setMassData(massData: Readonly<MassData2d> | undefined) {
        if (massData) {
            assertValidMassData(massData);
        }
        this.massData = massData && structuredClone(massData);
        if (!massData) {
            writeMassData(this.wasm, this.bodyId, undefined);
        }
        this.reapplyMassData();
    }

    /**
     * Same as {@link EntityPhysics2d.getPointVelocity} but takes a point in body space, so it
     * follows the body.
     */
    public getLocalPointVelocity(localPoint: Readonly<Coords>) {
        return readCoords(
            this.wasm,
            this.wasm._getLocalPointVelocity(
                this.bodyId.index,
                this.bodyId.tag,
                localPoint.x,
                localPoint.y,
            ),
        );
    }

    /**
     * A world space box around every shape on the body, slightly bigger than the shapes. A body
     * without shapes gets a box around its position.
     */
    public getBounds() {
        return readBounds(this.wasm, this.wasm._computeBounds(this.bodyId.index, this.bodyId.tag));
    }

    /**
     * Pushes the body during the next step as if air were blowing at `wind` (game units per
     * second), harder on shapes that show the wind more area. `drag` is how much the body's own
     * velocity counts against the wind: 0 ignores it, and 1 means a body already moving with the
     * wind feels none. `lift` also pushes tilted capsule and polygon edges sideways to the wind.
     * Only circles, capsules, boxes, and polygons on a dynamic body catch wind, so call this every
     * step for steady wind.
     */
    public applyWind({
        wind,
        drag,
        lift,
    }: Readonly<
        {
            wind: Readonly<Coords>;
            drag: number;
        } & PartialWithUndefined<{
            /** @default 0 */
            lift: number;
        }>
    >) {
        this.wasm._applyWind(this.bodyId.index, this.bodyId.tag, wind.x, wind.y, drag, lift ?? 0);
    }

    /**
     * Same as {@link PhysicsWorld2d.castRay} but only hits this body's shapes, whatever their
     * filter.
     */
    public castRay({
        origin,
        translation,
    }: Readonly<{
        origin: Readonly<Coords>;
        translation: Readonly<Coords>;
    }>) {
        return readHit(
            this.wasm,
            this.wasm._castBodyRay(
                this.bodyId.index,
                this.bodyId.tag,
                origin.x,
                origin.y,
                translation.x,
                translation.y,
            ),
        );
    }

    /**
     * The point on the body's shapes closest to `target`, in world space. A target inside a solid
     * shape is its own closest point. Undefined for a body without shapes.
     */
    public getClosestPoint(target: Readonly<Coords>): Coords | undefined {
        const [
            hasShapes,
            x,
            y,
        ] = readWasmFloat32s(
            this.wasm,
            this.wasm._getClosestPoint(this.bodyId.index, this.bodyId.tag, target.x, target.y),
            3,
        );
        return hasShapes
            ? {
                  x,
                  y,
              }
            : undefined;
    }

    /**
     * Whether a world space point is inside one of the body's shapes. Segments and chains have no
     * inside.
     */
    public containsPoint(point: Readonly<Coords>) {
        return !!this.wasm._testPoint(this.bodyId.index, this.bodyId.tag, point.x, point.y);
    }

    /** Every entity inside this body's sensor shapes as of the last step. Each entity appears once. */
    public getSensorOverlaps() {
        return readWasmOverlaps(
            this.wasm,
            this.wasm._readSensorOverlaps(this.bodyId.index, this.bodyId.tag),
        );
    }

    /** Reads everything about the body that changes as it moves or that its methods can change. */
    public getState(): BodyState {
        return {
            ...omitObjectKeys(readBodyMotion(this.wasm, this.bodyId), ['angle']),
            ...omitObjectKeys(readBodySettings(this.wasm, this.bodyId), ['isAwake']),
            isSleepDisabled: this.isSleepDisabled,
            enableHitEvents: this.enableHitEvents,
            material: this.getMaterial(),
            shapes:
                this.shapes &&
                (structuredClone(this.shapes) satisfies ReadonlyArray<
                    Readonly<PhysicsShapeDefinition>
                > as BodyState['shapes']),
            massData: this.massData && structuredClone(this.massData),
        };
    }

    /** Cancels every force and torque applied since the last step. */
    public clearForces() {
        this.wasm._clearForces(this.bodyId.index, this.bodyId.tag);
    }

    /** Wakes every body touching this one. */
    public wakeTouching() {
        this.wasm._wakeTouching(this.bodyId.index, this.bodyId.tag);
    }
}
