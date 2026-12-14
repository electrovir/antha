import {
    BodyType,
    type CollisionFilter,
    type ContactEvents,
    type EntityStore,
    flattenBindingValues,
    type NativeId,
    type PhysicsWorld,
    PhysicsWorldBase,
    readBindingValues,
    readContactEvents,
    readDefaultWorldSettings,
    readWasmFloat32At,
    readWasmFloat32s,
    readWasmInt32At,
    readWasmInt32s,
    readWasmOverlaps,
} from '@antha/entity-core';
import {
    type Coords3d,
    createArray,
    getObjectTypedKeys,
    makeWritable,
    type PartialWithUndefined,
    type SelectFrom,
} from '@augment-vir/common';
import {assertValidMassData, box3dBodyTypes, writeMotionLocks} from './body-bindings.js';
import {
    type BodyState,
    bodyStateShape,
    type InitialBodyState,
    type Quaternion,
} from './body-state.js';
import {allBits, box3dModule, writeInput} from './box3d-bindings.js';
import {type LoadedBox3d} from './box3d-module.js';
import {readDrawing, writeDebugDrawOptions} from './debug-draw-bindings.js';
import {type DebugDrawOptions3d} from './debug-draw.js';
import {box3dJointTypes, writeJointDefinition} from './entity-joint-bindings.js';
import {EntityJoint3d, type JointDefinition3d, jointDefinition3dShape} from './entity-joint.js';
import {EntityPhysics3d} from './entity-physics.js';
import {readHit} from './physics-world-bindings.js';
import {addShapes, castShapeProxy, writeCastShape} from './shape-creators.js';
import {type CastShapeDefinition, type EntityPhysicsDefinition} from './shape-definitions.js';
import {assertValidShapes} from './shape-validation.js';
import {
    assertValidWorldSettings,
    graphColorCount,
    manifoldCountBuckets,
    subStepCount,
} from './world-settings-bindings.js';
import {
    countersTemplate,
    laterCountersTemplate,
    type PhysicsCounters3d,
    profileTemplate,
    type WorldHooks3d,
    type WorldSettings3d,
    worldSettingsTemplate,
} from './world-settings.js';

/** Where each value of a hit sits in the words `_step` writes for it. */
enum HitWord {
    FirstId,
    SecondId,
    PointX,
    PointY,
    PointZ,
    NormalX,
    NormalY,
    NormalZ,
    ApproachSpeed,
}

/**
 * The closest shape a ray or shape cast hit.
 *
 * @category Internal
 */
export type CastHit3d = {
    /** The entity whose shape was hit. */
    entityId: number;
    /** Where the hit happened, in world space. */
    point: Coords3d;
    /** The hit surface's direction, pointing back toward the cast. */
    normal: Coords3d;
    /** How far along `translation` the hit happened, from 0 to 1. */
    fraction: number;
};

/**
 * A collision reported to the `contactHit` entity hook.
 *
 * @category Internal
 */
export type Hit3d = {
    /** Where the shapes hit, in world space. */
    point: Coords3d;
    /** Points from the other entity toward this one. */
    normal: Coords3d;
    /** How fast the shapes were closing in on each other, in meters per second. Always positive. */
    approachSpeed: number;
};

/**
 * Options shared by every cast.
 *
 * @category Internal
 */
export type CastFilter = PartialWithUndefined<{
    /**
     * Selects what the cast can hit. A shape is hit when its category is in `mask` and its own mask
     * includes `category`. Leave it out to hit every shape.
     */
    filter: Readonly<CollisionFilter>;
}>;

/**
 * The capsule a character mover sweeps and collides, relative to the position passed with it. Use
 * the same point for both centers to make a sphere.
 *
 * @category Internal
 */
export type MoverCapsule3d = {
    center1: Coords3d;
    center2: Coords3d;
    radius: number;
};

/**
 * A surface touching a character mover, found by {@link PhysicsWorld3d.collideMover}. The plane is
 * relative to the mover's position.
 *
 * @category Internal
 */
export type MoverPlane3d = {
    /** The entity whose shape the mover touches. */
    entityId: number;
    /** Points out of the surface, toward the mover. */
    normal: Coords3d;
    /** How deep the mover overlaps the shape along `normal`. 0 when they only touch. */
    offset: number;
    /** The closest point on the touched shape, in world space. */
    point: Coords3d;
};

/**
 * A plane that {@link PhysicsWorld3d.solveMoverPlanes} keeps a character mover out of.
 *
 * @category Internal
 */
export type MoverCollisionPlane3d = SelectFrom<MoverPlane3d, {normal: true; offset: true}> &
    PartialWithUndefined<{
        /**
         * How far the plane can push the mover in one solve. Lower values make the surface soft.
         *
         * @default Infinity
         */
        pushLimit: number;
        /** Lets the mover keep its velocity into this plane, as on soft surfaces. */
        isSoft: boolean;
    }>;

/**
 * A Box3D world. Create one with {@link PhysicsWorld3d.create}.
 *
 * @category Internal
 */
export class PhysicsWorld3d
    extends PhysicsWorldBase<
        LoadedBox3d,
        Coords3d,
        WorldSettings3d,
        WorldHooks3d,
        EntityPhysics3d,
        EntityJoint3d
    >
    implements
        PhysicsWorld<
            EntityPhysicsDefinition,
            EntityPhysics3d,
            InitialBodyState,
            Hit3d,
            JointDefinition3d,
            EntityJoint3d
        >
{
    /** Loads Box3D (shared by every world) and creates a world. */
    public static async create() {
        return new PhysicsWorld3d(await box3dModule);
    }

    /** Validates {@link BodyState} entries in snapshots. */
    public readonly bodyStateShape = bodyStateShape;
    /** Validates {@link JointDefinition3d} entries in snapshots. */
    public readonly jointDefinitionShape = jointDefinition3dShape;
    protected createNativeWorld() {
        return this.wasm._createWorld(this.gravity.x, this.gravity.y, this.gravity.z);
    }

    protected writeSettings() {
        writeInput(this.wasm, {
            floats: flattenBindingValues(worldSettingsTemplate, this.settings),
        });
    }

    protected assertValidSettings(settings: Readonly<WorldSettings3d>) {
        assertValidWorldSettings(settings);
    }

    protected readonly engineName = 'Box3D';

    protected writeGravity(worldId: number) {
        this.wasm._setGravity(worldId, this.gravity.x, this.gravity.y, this.gravity.z);
    }

    protected readNativeJointId(joint: Readonly<EntityJoint3d>) {
        return joint.box3dJointId;
    }

    protected writeNativeJointId(joint: EntityJoint3d, nativeJointId: Readonly<NativeId>) {
        makeWritable(joint).box3dJointId = nativeJointId;
    }

    /** Use {@link PhysicsWorld3d.create} instead, which loads Box3D first. */
    protected constructor(box3d: LoadedBox3d) {
        super(
            box3d,
            {
                x: 0,
                y: 0,
                z: 0,
            },
            readDefaultWorldSettings(box3d, worldSettingsTemplate),
        );
    }

    /**
     * Sets the acceleration applied to every dynamic body, in meters per second squared. +y is up.
     *
     * @default {x: 0, y: 0, z: 0}
     */
    public setGravity(gravity: Readonly<Coords3d>) {
        const worldId = this.requireWorld();
        this.gravity = {
            ...gravity,
        };
        this.writeGravity(worldId);
    }

    /** Meters per second squared. */
    public getGravity() {
        return {
            ...this.gravity,
        };
    }

    /**
     * Usually called by the entity store. Without a `definition`, creates a static body with no
     * shapes.
     */
    public createBody({
        definition,
        filter,
        entityId,
        bodyState,
    }: Readonly<{
        definition: Readonly<EntityPhysicsDefinition> | undefined;
        filter: Readonly<CollisionFilter>;
        /** Reported back in contact events. */
        entityId: number;
        bodyState: Readonly<InitialBodyState>;
    }>) {
        const worldId = this.requireWorld();
        const shapes = bodyState.shapes || definition?.shapes || [];
        const bodyType = bodyState.type || definition?.type || BodyType.Static;
        assertValidShapes({
            shapes,
            bodyType,
            isRecording: !!this.wasm._isRecording(worldId),
        });
        if (bodyState.massData) {
            assertValidMassData(bodyState.massData);
        }
        const position = bodyState.position || bodyStateShape.default.position;
        const rotation = bodyState.rotation || bodyStateShape.default.rotation;
        const velocity = bodyState.velocity || bodyStateShape.default.velocity;
        const angularVelocity = bodyState.angularVelocity || bodyStateShape.default.angularVelocity;
        const idPointer = this.wasm._createBody(
            worldId,
            box3dBodyTypes[bodyType],
            position.x,
            position.y,
            position.z,
            rotation.x,
            rotation.y,
            rotation.z,
            rotation.w,
            velocity.x,
            velocity.y,
            velocity.z,
            angularVelocity.x,
            angularVelocity.y,
            angularVelocity.z,
            bodyState.linearDamping ?? definition?.linearDamping ?? 0,
            bodyState.angularDamping ?? definition?.angularDamping ?? 0,
            bodyState.gravityScale ??
                definition?.gravityScale ??
                bodyStateShape.default.gravityScale,
            writeMotionLocks(bodyState.motionLocks || definition?.motionLocks || {}),
            Number(bodyState.isBullet ?? !!definition?.isBullet),
            Number(!(bodyState.isDisabled ?? definition?.isDisabled)),
            /**
             * Box3D judges whether a body is still by how fast its shapes move, so a body without
             * shapes always looks still. It soon falls asleep and loses its velocity.
             */
            Number(!bodyState.isSleepDisabled && !!shapes.length),
            bodyState.sleepThreshold ?? Number.NaN,
            entityId,
        );
        const [
            index,
            tag,
        ] = readWasmInt32s(this.wasm, idPointer, 2);
        const bodyId = {
            index,
            tag,
        };

        const enableHitEvents = bodyState.enableHitEvents ?? !!definition?.enableHitEvents;
        try {
            addShapes({
                box3d: this.wasm,
                bodyId,
                shapes,
                materialOverride: bodyState.material || {},
                filter,
                entityId,
                enableHitEvents,
            });
        } catch (error) {
            this.wasm._destroyBody(bodyId.index, bodyId.tag);
            throw error;
        }

        const physics = new EntityPhysics3d({
            box3d: this.wasm,
            bodyId,
            material: bodyState.material || {},
            shapes: bodyState.shapes,
            shapeSettings: {
                filter,
                entityId,
                definitionShapes: definition?.shapes || [],
            },
            enableHitEvents,
            isSleepDisabled: !!bodyState.isSleepDisabled,
        });
        if (bodyState.massData) {
            physics.setMassData(bodyState.massData);
        }
        return physics;
    }

    /**
     * Usually called by {@link EntityStore.addJoint}. Box3D destroys the joint along with either of
     * its bodies.
     */
    public createJoint<const Definition extends JointDefinition3d>({
        bodies,
        definition,
        jointId,
    }: Readonly<{
        bodies: Readonly<
            [
                EntityPhysics3d,
                EntityPhysics3d,
            ]
        >;
        definition: Readonly<Definition>;
        /** Reported back in {@link ContactEvents.strainedJoints}. */
        jointId: number;
    }>) {
        const worldId = this.requireWorld();
        writeJointDefinition(this.wasm, definition);
        const idPointer = this.wasm._createJoint(
            worldId,
            box3dJointTypes[definition.type],
            bodies[0].bodyId.index,
            bodies[0].bodyId.tag,
            bodies[1].bodyId.index,
            bodies[1].bodyId.tag,
            jointId,
        );
        const [
            index,
            tag,
        ] = readWasmInt32s(this.wasm, idPointer, 2);
        return new EntityJoint3d(
            this.wasm,
            jointId,
            {
                index,
                tag,
            },
            structuredClone(definition) as JointDefinition3d<Definition['type']>,
        );
    }

    /** Does nothing if the joint was already destroyed. */
    public destroyJoint(joint: Readonly<EntityJoint3d>) {
        this.requireWorld();
        this.wasm._destroyJoint(joint.box3dJointId.index, joint.box3dJointId.tag);
    }

    /** Advances the world by one step and returns the contact events it produced. */
    public step(stepSeconds: number) {
        return readContactEvents<Hit3d>({
            wasmModule: this.wasm,
            pointer: this.wasm._step(this.requireWorld(), stepSeconds, subStepCount),
            hitWordCount: HitWord.ApproachSpeed + 1,
            readHit: (hitPointer, hits) => {
                const firstId = readWasmInt32At({
                    wasmModule: this.wasm,
                    pointer: hitPointer,
                    index: HitWord.FirstId,
                });
                const secondId = readWasmInt32At({
                    wasmModule: this.wasm,
                    pointer: hitPointer,
                    index: HitWord.SecondId,
                });
                const point = {
                    x: readWasmFloat32At({
                        wasmModule: this.wasm,
                        pointer: hitPointer,
                        index: HitWord.PointX,
                    }),
                    y: readWasmFloat32At({
                        wasmModule: this.wasm,
                        pointer: hitPointer,
                        index: HitWord.PointY,
                    }),
                    z: readWasmFloat32At({
                        wasmModule: this.wasm,
                        pointer: hitPointer,
                        index: HitWord.PointZ,
                    }),
                };
                const normalX = readWasmFloat32At({
                    wasmModule: this.wasm,
                    pointer: hitPointer,
                    index: HitWord.NormalX,
                });
                const normalY = readWasmFloat32At({
                    wasmModule: this.wasm,
                    pointer: hitPointer,
                    index: HitWord.NormalY,
                });
                const normalZ = readWasmFloat32At({
                    wasmModule: this.wasm,
                    pointer: hitPointer,
                    index: HitWord.NormalZ,
                });
                const approachSpeed = readWasmFloat32At({
                    wasmModule: this.wasm,
                    pointer: hitPointer,
                    index: HitWord.ApproachSpeed,
                });
                hits.push(
                    {
                        entityId: firstId,
                        otherEntityId: secondId,
                        hit: {
                            point,
                            normal: {
                                x: -normalX,
                                y: -normalY,
                                z: -normalZ,
                            },
                            approachSpeed,
                        },
                    },
                    {
                        entityId: secondId,
                        otherEntityId: firstId,
                        hit: {
                            point,
                            normal: {
                                x: normalX,
                                y: normalY,
                                z: normalZ,
                            },
                            approachSpeed,
                        },
                    },
                );
            },
        });
    }

    /** Draws the world's current state, as Box3D's debug drawing would draw it. */
    public drawDebug(options: Readonly<DebugDrawOptions3d>) {
        const worldId = this.requireWorld();
        const mask = writeDebugDrawOptions(this.wasm, options);
        return readDrawing(this.wasm, this.wasm._drawWorld(worldId, mask));
    }

    /** How long each part of the last step took, in milliseconds. */
    public getProfile() {
        return readBindingValues(
            profileTemplate,
            readWasmFloat32s(
                this.wasm,
                this.wasm._readProfile(this.requireWorld()),
                getObjectTypedKeys(profileTemplate).length,
            ),
        );
    }

    /** Counts of the world's internal objects and memory, mostly for debugging performance. */
    public getCounters(): PhysicsCounters3d {
        const counterCount = getObjectTypedKeys(countersTemplate).length;
        const manifoldStart = counterCount + graphColorCount;
        const laterStart = manifoldStart + manifoldCountBuckets;
        const numbers = readWasmInt32s(
            this.wasm,
            this.wasm._readCounters(this.requireWorld()),
            laterStart + getObjectTypedKeys(laterCountersTemplate).length,
        );
        return {
            ...readBindingValues(countersTemplate, numbers),
            ...readBindingValues(laterCountersTemplate, numbers.slice(laterStart)),
            colorCounts: numbers.slice(counterCount, manifoldStart),
            manifoldCounts: numbers.slice(manifoldStart, laterStart),
        };
    }

    /**
     * Finds the closest shape a line from `origin` to `origin + translation` crosses, in meters.
     * Misses shapes the line starts inside of.
     */
    public castRay({
        origin,
        translation,
        filter,
    }: Readonly<
        {
            origin: Readonly<Coords3d>;
            translation: Readonly<Coords3d>;
        } & CastFilter
    >) {
        const pointer = this.wasm._castRay(
            this.requireWorld(),
            origin.x,
            origin.y,
            origin.z,
            translation.x,
            translation.y,
            translation.z,
            filter?.category ?? allBits,
            filter?.mask ?? allBits,
        );
        return readHit(this.wasm, pointer);
    }

    /**
     * Sweeps `shape` from `position` to `position + translation`, in meters, and finds the closest
     * shape it hits. `fraction` is how far it got before touching.
     */
    public castShape({
        shape,
        position,
        rotation,
        translation,
        filter,
    }: Readonly<
        {
            shape: Readonly<CastShapeDefinition>;
            position: Readonly<Coords3d>;
            translation: Readonly<Coords3d>;
        } & PartialWithUndefined<{
            /** @default no rotation */
            rotation: Readonly<Quaternion>;
        }> &
            CastFilter
    >) {
        const quaternion = rotation || bodyStateShape.default.rotation;
        const pointer = this.wasm._castShape(
            this.requireWorld(),
            writeCastShape(this.wasm, shape),
            castShapeProxy(shape).radius,
            position.x,
            position.y,
            position.z,
            quaternion.x,
            quaternion.y,
            quaternion.z,
            quaternion.w,
            translation.x,
            translation.y,
            translation.z,
            filter?.category ?? allBits,
            filter?.mask ?? allBits,
        );
        return readHit(this.wasm, pointer);
    }

    /**
     * Finds every entity with a shape whose bounding box overlaps the box from `lowerBound` to
     * `upperBound`, in meters, including sensor shapes. Each entity appears once.
     */
    public overlapBox({
        lowerBound,
        upperBound,
        filter,
    }: Readonly<
        {
            lowerBound: Readonly<Coords3d>;
            upperBound: Readonly<Coords3d>;
        } & CastFilter
    >) {
        const pointer = this.wasm._overlapAabb(
            this.requireWorld(),
            lowerBound.x,
            lowerBound.y,
            lowerBound.z,
            upperBound.x,
            upperBound.y,
            upperBound.z,
            filter?.category ?? allBits,
            filter?.mask ?? allBits,
        );
        return readWasmOverlaps(this.wasm, pointer);
    }

    /**
     * Finds every entity with a shape that overlaps `shape` placed at `position`, in meters,
     * including sensor shapes. Each entity appears once.
     */
    public overlapShape({
        shape,
        position,
        rotation,
        filter,
    }: Readonly<
        {
            shape: Readonly<CastShapeDefinition>;
            position: Readonly<Coords3d>;
        } & PartialWithUndefined<{
            /** @default no rotation */
            rotation: Readonly<Quaternion>;
        }> &
            CastFilter
    >) {
        const quaternion = rotation || bodyStateShape.default.rotation;
        const pointer = this.wasm._overlapShape(
            this.requireWorld(),
            writeCastShape(this.wasm, shape),
            castShapeProxy(shape).radius,
            position.x,
            position.y,
            position.z,
            quaternion.x,
            quaternion.y,
            quaternion.z,
            quaternion.w,
            filter?.category ?? allBits,
            filter?.mask ?? allBits,
        );
        return readWasmOverlaps(this.wasm, pointer);
    }

    /**
     * Pushes every dynamic body near `position` away from it (or toward it, with a negative
     * `impulsePerArea`). Each body's push grows with how much of its surface faces the explosion.
     */
    public explode({
        position,
        radius,
        falloff,
        impulsePerArea,
        mask,
    }: Readonly<
        {
            position: Readonly<Coords3d>;
            /** Bodies within this many meters get the full push. */
            radius: number;
            /** Newton-seconds of push per square meter of surface facing the explosion. */
            impulsePerArea: number;
        } & PartialWithUndefined<{
            /**
             * How many meters past `radius` the push fades out to nothing.
             *
             * @default 0
             */
            falloff: number;
            /**
             * Only pushes shapes whose collision category is in this mask. Leave it out to push
             * all.
             */
            mask: bigint;
        }>
    >) {
        this.wasm._explode(
            this.requireWorld(),
            position.x,
            position.y,
            position.z,
            radius,
            falloff ?? 0,
            impulsePerArea,
            mask ?? allBits,
        );
    }

    /**
     * Sweeps a character mover's `capsule` from `position` along `translation`, in meters, sliding
     * past surfaces it grazes, and returns how far it got before hitting something, from 0 to 1.
     */
    public castMover({
        capsule,
        position,
        translation,
        filter,
    }: Readonly<
        {
            capsule: Readonly<MoverCapsule3d>;
            position: Readonly<Coords3d>;
            translation: Readonly<Coords3d>;
        } & CastFilter
    >) {
        return this.wasm._castMover(
            this.requireWorld(),
            position.x,
            position.y,
            position.z,
            capsule.center1.x,
            capsule.center1.y,
            capsule.center1.z,
            capsule.center2.x,
            capsule.center2.y,
            capsule.center2.z,
            capsule.radius,
            translation.x,
            translation.y,
            translation.z,
            filter?.category ?? allBits,
            filter?.mask ?? allBits,
        );
    }

    /**
     * Finds the surfaces a character mover's `capsule` at `position` touches, to pass to
     * {@link PhysicsWorld3d.solveMoverPlanes}.
     */
    public collideMover({
        capsule,
        position,
        filter,
    }: Readonly<
        {
            capsule: Readonly<MoverCapsule3d>;
            position: Readonly<Coords3d>;
        } & CastFilter
    >): MoverPlane3d[] {
        const pointer = this.wasm._collideMover(
            this.requireWorld(),
            position.x,
            position.y,
            position.z,
            capsule.center1.x,
            capsule.center1.y,
            capsule.center1.z,
            capsule.center2.x,
            capsule.center2.y,
            capsule.center2.z,
            capsule.radius,
            filter?.category ?? allBits,
            filter?.mask ?? allBits,
        );
        const [count] = readWasmInt32s(this.wasm, pointer, 1);
        return createArray(count, (index) => {
            const planePointer = pointer + (1 + index * 8) * Float32Array.BYTES_PER_ELEMENT;
            const [entityId] = readWasmInt32s(this.wasm, planePointer, 1);
            const [
                normalX,
                normalY,
                normalZ,
                offset,
                pointX,
                pointY,
                pointZ,
            ] = readWasmFloat32s(this.wasm, planePointer + Int32Array.BYTES_PER_ELEMENT, 7);
            return {
                entityId,
                normal: {
                    x: normalX,
                    y: normalY,
                    z: normalZ,
                },
                offset,
                /** Box3D gives the point relative to the mover's position. */
                point: {
                    x: pointX + position.x,
                    y: pointY + position.y,
                    z: pointZ + position.z,
                },
            };
        });
    }

    /**
     * Finds how far a character mover can move toward `targetDelta` without going through `planes`
     * (usually from {@link PhysicsWorld3d.collideMover} at the same position), and removes the parts
     * of `velocity` that push into the planes it pressed against.
     */
    public solveMoverPlanes({
        planes,
        targetDelta,
        velocity,
    }: Readonly<{
        planes: ReadonlyArray<Readonly<MoverCollisionPlane3d>>;
        targetDelta: Readonly<Coords3d>;
        velocity: Readonly<Coords3d>;
    }>) {
        this.requireWorld();
        writeInput(this.wasm, {
            floats: planes.flatMap((plane) => {
                return [
                    plane.normal.x,
                    plane.normal.y,
                    plane.normal.z,
                    plane.offset,
                    plane.pushLimit ?? Infinity,
                    Number(!plane.isSoft),
                ];
            }),
        });
        const pointer = this.wasm._solveMoverPlanes(
            planes.length,
            targetDelta.x,
            targetDelta.y,
            targetDelta.z,
            velocity.x,
            velocity.y,
            velocity.z,
        );
        const [
            deltaX,
            deltaY,
            deltaZ,
            velocityX,
            velocityY,
            velocityZ,
        ] = readWasmFloat32s(this.wasm, pointer, 6);
        return {
            /** The translation to try, usually through {@link PhysicsWorld3d.castMover}. */
            delta: {
                x: deltaX,
                y: deltaY,
                z: deltaZ,
            },
            velocity: {
                x: velocityX,
                y: velocityY,
                z: velocityZ,
            },
        };
    }
}
