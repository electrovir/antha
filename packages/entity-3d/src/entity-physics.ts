import {
    BodyType,
    type CollisionFilter,
    type EntityBody,
    EntityPhysicsBase,
    readWasmFloat32At,
    readWasmFloat32s,
    readWasmOverlaps,
} from '@antha/entity-core';
import {
    type Coords3d,
    createArray,
    filterObject,
    omitObjectKeys,
    type PartialWithUndefined,
    type SelectFrom,
} from '@augment-vir/common';
import {
    assertValidMassData,
    box3dBodyTypes,
    readBodyMotion,
    readBodySettings,
    readBodyType,
    readMassData,
    writeMassData,
    writeMotionLocks,
} from './body-bindings.js';
import {
    type BodyState,
    type MassData3d,
    type MotionLocks3d,
    type Quaternion,
    type Transform3d,
} from './body-state.js';
import {readCoords3d} from './box3d-bindings.js';
import {type MainModule as Box3dModule} from './box3d/box3d.mjs';
import {readHit} from './physics-world-bindings.js';
import {type PhysicsWorld3d} from './physics-world.js';
import {addShapes} from './shape-creators.js';
import {
    type EntityPhysicsDefinition,
    type PhysicsMaterial,
    type PhysicsShapeDefinition,
    ShapeType,
} from './shape-definitions.js';
import {assertValidShapes, assertValidUserMaterialId} from './shape-validation.js';

/** Float slots of `readBodyTransform` in bindings.c, which documents the layout. */
enum TransformSlot {
    X = 0,
    Y = 1,
    Z = 2,
    RotationX = 3,
    RotationY = 4,
    RotationZ = 5,
    RotationW = 6,
    IsAwake = 7,
}

/**
 * Controls one entity's Box3D body. Positions and lengths are in meters, velocities in meters per
 * second.
 *
 * @category Main
 */
export class EntityPhysics3d
    extends EntityPhysicsBase<Box3dModule, Transform3d>
    implements EntityBody<BodyState>
{
    /** See `material` in {@link BodyState}. */
    protected material: Readonly<PhysicsMaterial>;
    /** See `shapes` in {@link BodyState}. */
    protected shapes: ReadonlyArray<Readonly<PhysicsShapeDefinition>> | undefined;
    /** Shape settings that {@link EntityPhysics3d.setShapes} reuses for new shapes. */
    public readonly shapeSettings: Readonly<{
        filter: Readonly<CollisionFilter>;
        entityId: number;
        /** The physics definition's shapes, used while `shapes` is undefined. */
        definitionShapes: ReadonlyArray<Readonly<PhysicsShapeDefinition>>;
    }>;
    /** See `massData` in {@link BodyState}. */
    protected massData: Readonly<MassData3d> | undefined = undefined;

    constructor({
        box3d,
        bodyId,
        material,
        shapes,
        shapeSettings,
        enableHitEvents,
        isSleepDisabled,
    }: Readonly<
        SelectFrom<EntityPhysics3d, {bodyId: true}> & {
            box3d: Box3dModule;
            material: Readonly<PhysicsMaterial>;
            shapes: ReadonlyArray<Readonly<PhysicsShapeDefinition>> | undefined;
            shapeSettings: EntityPhysics3d['shapeSettings'];
            enableHitEvents: boolean;
            isSleepDisabled: boolean;
        }
    >) {
        super({
            wasm: box3d,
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

    protected readonly bodyTypeIds = box3dBodyTypes;

    /** Reads the body's current transform from Box3D. */
    protected readTransform(): Transform3d {
        const body = readBodyMotion(this.wasm, this.bodyId);
        return {
            position: body.position,
            rotation: body.rotation,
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
                z: readWasmFloat32At({
                    wasmModule: this.wasm,
                    pointer,
                    index: TransformSlot.Z,
                }),
            },
            rotation: {
                x: readWasmFloat32At({
                    wasmModule: this.wasm,
                    pointer,
                    index: TransformSlot.RotationX,
                }),
                y: readWasmFloat32At({
                    wasmModule: this.wasm,
                    pointer,
                    index: TransformSlot.RotationY,
                }),
                z: readWasmFloat32At({
                    wasmModule: this.wasm,
                    pointer,
                    index: TransformSlot.RotationZ,
                }),
                w: readWasmFloat32At({
                    wasmModule: this.wasm,
                    pointer,
                    index: TransformSlot.RotationW,
                }),
            },
        };
    }

    /** Sets the position and rotation together, since Box3D has no way to set only one. */
    protected setTransform({position, rotation}: Readonly<Transform3d>) {
        this.wasm._setTransform(
            this.bodyId.index,
            this.bodyId.tag,
            position.x,
            position.y,
            position.z,
            rotation.x,
            rotation.y,
            rotation.z,
            rotation.w,
        );
        this.snapTransform();
    }

    /** Meters. */
    public getPosition() {
        return readBodyMotion(this.wasm, this.bodyId).position;
    }

    /** Teleports the body. Its view jumps straight there instead of sliding. */
    public setPosition(position: Readonly<Coords3d>) {
        this.setTransform({
            position,
            rotation: this.getRotation(),
        });
    }

    /** Box3D stores rotations in 32-bit floats, so this can differ slightly from the one last set. */
    public getRotation() {
        return readBodyMotion(this.wasm, this.bodyId).rotation;
    }

    /** Turns the body instantly. Its view jumps straight there instead of turning. */
    public setRotation(rotation: Readonly<Quaternion>) {
        this.setTransform({
            position: this.getPosition(),
            rotation,
        });
    }

    /** Meters per second. */
    public getVelocity() {
        return readBodyMotion(this.wasm, this.bodyId).velocity;
    }

    /** Meters per second. */
    public setVelocity(velocity: Readonly<Coords3d>) {
        this.wasm._setVelocity(
            this.bodyId.index,
            this.bodyId.tag,
            velocity.x,
            velocity.y,
            velocity.z,
        );
    }

    /** Radians per second around each axis. */
    public getAngularVelocity() {
        return readBodyMotion(this.wasm, this.bodyId).angularVelocity;
    }

    /** Radians per second around each axis. */
    public setAngularVelocity(angularVelocity: Readonly<Coords3d>) {
        this.wasm._setAngularVelocity(
            this.bodyId.index,
            this.bodyId.tag,
            angularVelocity.x,
            angularVelocity.y,
            angularVelocity.z,
        );
    }

    /**
     * Pushes the body's center during the next step only. Box3D clears forces after each step, so
     * call this every step (from `update()`) for a constant push.
     */
    public applyForce(force: Readonly<Coords3d>) {
        this.wasm._applyForce(this.bodyId.index, this.bodyId.tag, force.x, force.y, force.z);
    }

    /** Changes the body's velocity immediately, by `impulse / mass`. */
    public applyImpulse(impulse: Readonly<Coords3d>) {
        this.wasm._applyImpulse(
            this.bodyId.index,
            this.bodyId.tag,
            impulse.x,
            impulse.y,
            impulse.z,
        );
    }

    /** Total mass in kilograms. Always 0 for static and kinematic bodies. */
    public getMass() {
        return this.wasm._getMass(this.bodyId.index, this.bodyId.tag);
    }

    /**
     * Same as {@link EntityPhysics3d.applyForce} but pushes at `point` (in world space) instead of
     * the center, so it also spins the body.
     */
    public applyForceAtPoint({
        force,
        point,
    }: Readonly<{
        force: Readonly<Coords3d>;
        point: Readonly<Coords3d>;
    }>) {
        this.wasm._applyForceAtPoint(
            this.bodyId.index,
            this.bodyId.tag,
            force.x,
            force.y,
            force.z,
            point.x,
            point.y,
            point.z,
        );
    }

    /**
     * Same as {@link EntityPhysics3d.applyImpulse} but pushes at `point` (in world space) instead of
     * the center, so it also spins the body.
     */
    public applyImpulseAtPoint({
        impulse,
        point,
    }: Readonly<{
        impulse: Readonly<Coords3d>;
        point: Readonly<Coords3d>;
    }>) {
        this.wasm._applyImpulseAtPoint(
            this.bodyId.index,
            this.bodyId.tag,
            impulse.x,
            impulse.y,
            impulse.z,
            point.x,
            point.y,
            point.z,
        );
    }

    /**
     * Twists the body around each world axis during the next step only, in newton-meters. Call this
     * every step for a constant twist.
     */
    public applyTorque(torque: Readonly<Coords3d>) {
        this.wasm._applyTorque(this.bodyId.index, this.bodyId.tag, torque.x, torque.y, torque.z);
    }

    /** Changes the body's angular velocity immediately, scaled by its rotational inertia. */
    public applyAngularImpulse(impulse: Readonly<Coords3d>) {
        this.wasm._applyAngularImpulse(
            this.bodyId.index,
            this.bodyId.tag,
            impulse.x,
            impulse.y,
            impulse.z,
        );
    }

    /** Converts a point relative to the body (its position and rotation) into world space. */
    public getWorldPoint(localPoint: Readonly<Coords3d>) {
        return readCoords3d(
            this.wasm,
            this.wasm._getWorldPoint(
                this.bodyId.index,
                this.bodyId.tag,
                localPoint.x,
                localPoint.y,
                localPoint.z,
            ),
        );
    }

    /** Converts a world space point into one relative to the body (its position and rotation). */
    public getLocalPoint(worldPoint: Readonly<Coords3d>) {
        return readCoords3d(
            this.wasm,
            this.wasm._getLocalPoint(
                this.bodyId.index,
                this.bodyId.tag,
                worldPoint.x,
                worldPoint.y,
                worldPoint.z,
            ),
        );
    }

    /** Rotates a direction from the body's frame into world space. Ignores the body's position. */
    public getWorldVector(localVector: Readonly<Coords3d>) {
        return readCoords3d(
            this.wasm,
            this.wasm._getWorldVector(
                this.bodyId.index,
                this.bodyId.tag,
                localVector.x,
                localVector.y,
                localVector.z,
            ),
        );
    }

    /** Rotates a world space direction into the body's frame. Ignores the body's position. */
    public getLocalVector(worldVector: Readonly<Coords3d>) {
        return readCoords3d(
            this.wasm,
            this.wasm._getLocalVector(
                this.bodyId.index,
                this.bodyId.tag,
                worldVector.x,
                worldVector.y,
                worldVector.z,
            ),
        );
    }

    /**
     * The velocity, in meters per second, of a world space point moving with the body, including
     * its spin.
     */
    public getPointVelocity(worldPoint: Readonly<Coords3d>) {
        return readCoords3d(
            this.wasm,
            this.wasm._getPointVelocity(
                this.bodyId.index,
                this.bodyId.tag,
                worldPoint.x,
                worldPoint.y,
                worldPoint.z,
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
                normalZ,
                separation,
                otherType,
            ] = readWasmFloat32s(
                this.wasm,
                contactsPointer + contactIndex * 5 * Float32Array.BYTES_PER_ELEMENT,
                5,
            );
            return {
                normal: {
                    x: normalX,
                    y: normalY,
                    z: normalZ,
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
    public setMotionLocks(motionLocks: Readonly<Partial<MotionLocks3d>>) {
        this.wasm._setMotionLocks(
            this.bodyId.index,
            this.bodyId.tag,
            writeMotionLocks(motionLocks),
        );
    }

    /**
     * Sets the velocity that brings a kinematic body to `position` and `rotation` by the end of a
     * step of `stepSeconds`, so that it pushes what it moves into instead of teleporting through
     * it. Leave out `rotation` to keep the current one.
     */
    public setTargetTransform({
        position,
        rotation,
        stepSeconds,
    }: Readonly<
        {
            position: Readonly<Coords3d>;
            stepSeconds: number;
        } & PartialWithUndefined<{
            rotation: Readonly<Quaternion>;
        }>
    >) {
        const targetRotation = rotation || this.getRotation();
        this.wasm._setTargetTransform(
            this.bodyId.index,
            this.bodyId.tag,
            position.x,
            position.y,
            position.z,
            targetRotation.x,
            targetRotation.y,
            targetRotation.z,
            targetRotation.w,
            stepSeconds,
        );
    }

    /** Material values from earlier {@link EntityPhysics3d.setMaterial} calls. */
    public getMaterial(): PhysicsMaterial {
        return {
            ...this.material,
        };
    }

    /**
     * Changes the material of every shape on the body, including every triangle, cell, and compound
     * child material. Values left out keep their current value, and changing `density` recomputes
     * the body's mass.
     */
    public setMaterial(material: Readonly<PhysicsMaterial>) {
        assertValidUserMaterialId(material);
        this.material = {
            ...this.material,
            ...filterObject(material, (key, value) => {
                return value != undefined;
            }),
        };
        const shapes = this.shapes || this.shapeSettings.definitionShapes;
        /** Box3D can't change a compound's materials after creating it. */
        if (shapes.some((shape) => shape.type === ShapeType.Compound)) {
            this.replaceShapes(shapes);
            this.addShapes(shapes);
            return;
        }
        this.wasm._setMaterial(
            this.bodyId.index,
            this.bodyId.tag,
            material.density ?? Number.NaN,
            material.friction ?? Number.NaN,
            material.restitution ?? Number.NaN,
            material.rollingResistance ?? Number.NaN,
            material.tangentVelocity?.x ?? Number.NaN,
            material.tangentVelocity?.y ?? Number.NaN,
            material.tangentVelocity?.z ?? Number.NaN,
            material.userMaterialId ?? Number.NaN,
        );
        if (material.density != undefined) {
            this.reapplyMassData();
        }
    }

    /** The body's shapes, from its physics definition until {@link EntityPhysics3d.setShapes}. */
    public getShapes(): PhysicsShapeDefinition[] {
        return structuredClone([...(this.shapes || this.shapeSettings.definitionShapes)]);
    }

    /**
     * Replaces every shape on the body and recomputes its mass. Materials from
     * {@link EntityPhysics3d.setMaterial} still apply to the new shapes.
     *
     * @throws Error if a shape is invalid, keeping the current shapes.
     */
    public setShapes(shapes: ReadonlyArray<Readonly<PhysicsShapeDefinition>>) {
        assertValidShapes({
            shapes,
            bodyType: this.getType(),
            isRecording: !!this.wasm._isRecordingBody(this.bodyId.index, this.bodyId.tag),
        });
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

    /** Box3D recomputes the mass after every shape, density, or type change. */
    protected reapplyMassData() {
        if (this.massData && this.getType() === BodyType.Dynamic) {
            writeMassData(this.wasm, this.bodyId, this.massData);
        }
    }

    /** Adds shapes with this body's material, filter, and hit events, then reapplies its mass data. */
    protected addShapes(shapes: ReadonlyArray<Readonly<PhysicsShapeDefinition>>) {
        addShapes({
            box3d: this.wasm,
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

    /** The mass data in use, whether from the body's shapes or {@link EntityPhysics3d.setMassData}. */
    public getMassData() {
        return readMassData(this.wasm, this.wasm._readMassData(this.bodyId.index, this.bodyId.tag));
    }

    /**
     * Replaces the mass the body's shapes give it, until called with `undefined`. The replacement
     * survives shape, density, and type changes, but only applies while the body is dynamic.
     *
     * @throws Error if the mass or a diagonal inertia value is negative or NaN.
     */
    public setMassData(massData: Readonly<MassData3d> | undefined) {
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
     * Same as {@link EntityPhysics3d.getPointVelocity} but takes a point in body space, so it
     * follows the body.
     */
    public getLocalPointVelocity(localPoint: Readonly<Coords3d>) {
        return readCoords3d(
            this.wasm,
            this.wasm._getLocalPointVelocity(
                this.bodyId.index,
                this.bodyId.tag,
                localPoint.x,
                localPoint.y,
                localPoint.z,
            ),
        );
    }

    /**
     * A world space box around every shape on the body. A body without shapes gets a box around its
     * position.
     */
    public getBounds() {
        const pointer = this.wasm._computeBounds(this.bodyId.index, this.bodyId.tag);
        return {
            lowerBound: readCoords3d(this.wasm, pointer),
            upperBound: readCoords3d(this.wasm, pointer + 3 * Float32Array.BYTES_PER_ELEMENT),
        };
    }

    /**
     * Pushes the body during the next step as if air were blowing at `wind` (meters per second),
     * harder on shapes that show the wind more area. `drag` is how much the body's own velocity
     * counts against the wind: 0 ignores it, and 1 means a body already moving with the wind feels
     * none. `lift` also pushes tilted shapes sideways to the wind. `maxSpeed` caps the relative
     * wind speed, which Box3D needs to stay stable. Only spheres, capsules, boxes, and hulls on a
     * dynamic body catch wind, so call this every step for steady wind.
     */
    public applyWind({
        wind,
        drag,
        lift,
        maxSpeed,
    }: Readonly<
        {
            wind: Readonly<Coords3d>;
            drag: number;
            maxSpeed: number;
        } & PartialWithUndefined<{
            /** @default 0 */
            lift: number;
        }>
    >) {
        this.wasm._applyWind(
            this.bodyId.index,
            this.bodyId.tag,
            wind.x,
            wind.y,
            wind.z,
            drag,
            lift ?? 0,
            maxSpeed,
        );
    }

    /**
     * Same as {@link PhysicsWorld3d.castRay} but only hits this body's shapes, whatever their
     * filter.
     */
    public castRay({
        origin,
        translation,
    }: Readonly<{
        origin: Readonly<Coords3d>;
        translation: Readonly<Coords3d>;
    }>) {
        return readHit(
            this.wasm,
            this.wasm._castBodyRay(
                this.bodyId.index,
                this.bodyId.tag,
                origin.x,
                origin.y,
                origin.z,
                translation.x,
                translation.y,
                translation.z,
            ),
        );
    }

    /**
     * The point on the body's spheres, capsules, boxes, and hulls closest to `target`, in world
     * space. A target inside one of them is its own closest point. Undefined for a body without any
     * of those shapes.
     */
    public getClosestPoint(target: Readonly<Coords3d>): Coords3d | undefined {
        const pointer = this.wasm._getClosestPoint(
            this.bodyId.index,
            this.bodyId.tag,
            target.x,
            target.y,
            target.z,
        );
        const [hasShapes] = readWasmFloat32s(this.wasm, pointer, 1);
        return hasShapes
            ? readCoords3d(this.wasm, pointer + Float32Array.BYTES_PER_ELEMENT)
            : undefined;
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
            ...readBodyMotion(this.wasm, this.bodyId),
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
}
