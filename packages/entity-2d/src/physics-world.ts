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
import {check} from '@augment-vir/assert';
import {
    type Coords,
    createArray,
    getObjectTypedKeys,
    makeWritable,
    type PartialWithUndefined,
    type SelectFrom,
} from '@augment-vir/common';
import {
    assertValidMassData,
    box2dBodyTypes,
    makeRotation,
    writeMotionLocks,
} from './body-bindings.js';
import {type BodyState, bodyStateShape, type InitialBodyState} from './body-state.js';
import {allBits, loadBox2d, writeInputFloats} from './box2d-bindings.js';
import {type LoadedBox2d} from './box2d-module.js';
import {readDrawing, writeDebugDrawOptions} from './debug-draw-bindings.js';
import {type DebugDrawOptions2d} from './debug-draw.js';
import {box2dJointTypes, writeJointDefinition} from './entity-joint-bindings.js';
import {EntityJoint2d, type JointDefinition2d, jointDefinition2dShape} from './entity-joint.js';
import {EntityPhysics2d} from './entity-physics.js';
import {readHit} from './physics-world-bindings.js';
import {addShapes, writeCastShape} from './shape-creators.js';
import {type CastShapeDefinition, type EntityPhysicsDefinition} from './shape-definitions.js';
import {assertValidShapes} from './shape-validation.js';
import {
    assertValidWorldSettings,
    graphColorCount,
    subStepCount,
} from './world-settings-bindings.js';
import {
    countersTemplate,
    type PhysicsCounters2d,
    type PhysicsOptions,
    profileTemplate,
    type WorldHooks2d,
    type WorldSettings2d,
    worldSettingsTemplate,
} from './world-settings.js';

/** Where each value of a hit sits in the words `_step` writes for it. */
enum HitWord {
    FirstId,
    SecondId,
    PointX,
    PointY,
    NormalX,
    NormalY,
    ApproachSpeed,
}

/**
 * The closest shape a ray or shape cast hit.
 *
 * @category Internal
 */
export type CastHit2d = {
    /** The entity whose shape was hit. */
    entityId: number;
    /** Where the hit happened, in world space. */
    point: Coords;
    /** The hit surface's direction, pointing back toward the cast. */
    normal: Coords;
    /** How far along `translation` the hit happened, from 0 to 1. */
    fraction: number;
};

/**
 * A collision reported to the `contactHit` entity hook.
 *
 * @category Internal
 */
export type Hit2d = {
    /** Where the shapes hit, in world space. */
    point: Coords;
    /** Points from the other entity toward this one. */
    normal: Coords;
    /** How fast the shapes were closing in on each other, in game units per second. Always positive. */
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
 * the same point for both centers to make a circle.
 *
 * @category Internal
 */
export type MoverCapsule2d = {
    center1: Coords;
    center2: Coords;
    radius: number;
};

/**
 * A surface touching a character mover, found by {@link PhysicsWorld2d.collideMover}. The plane is
 * relative to the mover's position.
 *
 * @category Internal
 */
export type MoverPlane2d = {
    /** The entity whose shape the mover touches. */
    entityId: number;
    /** Points out of the surface, toward the mover. */
    normal: Coords;
    /** How deep the mover overlaps the shape along `normal`. 0 when they only touch. */
    offset: number;
    /** The closest point on the touched shape, in world space. */
    point: Coords;
};

/**
 * A plane that {@link PhysicsWorld2d.solveMoverPlanes} keeps a character mover out of.
 *
 * @category Internal
 */
export type MoverCollisionPlane2d = SelectFrom<MoverPlane2d, {normal: true; offset: true}> &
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
 * A Box2D world. Create one with {@link PhysicsWorld2d.create}.
 *
 * @category Internal
 */
export class PhysicsWorld2d
    extends PhysicsWorldBase<
        LoadedBox2d,
        Coords,
        WorldSettings2d,
        WorldHooks2d,
        EntityPhysics2d,
        EntityJoint2d
    >
    implements
        PhysicsWorld<
            EntityPhysicsDefinition,
            EntityPhysics2d,
            InitialBodyState,
            Hit2d,
            JointDefinition2d,
            EntityJoint2d
        >
{
    /** Loads Box2D (shared by every world with the same `pixelsPerMeter`) and creates a world. */
    public static async create(options: Readonly<PhysicsOptions> = {}) {
        return new PhysicsWorld2d(await loadBox2d(options.pixelsPerMeter ?? 1));
    }

    /** Validates {@link BodyState} entries in snapshots. */
    public readonly bodyStateShape = bodyStateShape;
    /** Validates {@link JointDefinition2d} entries in snapshots. */
    public readonly jointDefinitionShape = jointDefinition2dShape;
    protected createNativeWorld() {
        return this.wasm._createWorld(this.gravity.x, this.gravity.y);
    }

    protected writeSettings() {
        writeInputFloats(this.wasm, flattenBindingValues(worldSettingsTemplate, this.settings));
    }

    protected assertValidSettings(settings: Readonly<WorldSettings2d>) {
        assertValidWorldSettings(settings);
    }

    protected readonly engineName = 'Box2D';

    protected writeGravity(worldId: number) {
        this.wasm._setGravity(worldId, this.gravity.x, this.gravity.y);
    }

    protected readNativeJointId(joint: Readonly<EntityJoint2d>) {
        return joint.box2dJointId;
    }

    protected writeNativeJointId(joint: EntityJoint2d, nativeJointId: Readonly<NativeId>) {
        makeWritable(joint).box2dJointId = nativeJointId;
    }

    /** Use {@link PhysicsWorld2d.create} instead, which loads Box2D first. */
    protected constructor(box2d: LoadedBox2d) {
        super(
            box2d,
            {
                x: 0,
                y: 0,
            },
            readDefaultWorldSettings(box2d, worldSettingsTemplate),
        );
    }

    /**
     * Sets the acceleration applied to every dynamic body, in game units per second squared.
     *
     * @default {x: 0, y: 0}
     */
    public setGravity(gravity: Readonly<Coords>) {
        const worldId = this.requireWorld();
        this.gravity = {
            ...gravity,
        };
        this.writeGravity(worldId);
    }

    /** Game units per second squared. */
    public getGravity(): Coords {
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
        /** Stored on the body and its shapes so contact events can find the entity. */
        entityId: number;
        bodyState: Readonly<InitialBodyState>;
    }>) {
        const worldId = this.requireWorld();
        const shapes = bodyState.shapes || definition?.shapes || [];
        assertValidShapes(shapes, !!this.wasm._isRecording(worldId));
        if (bodyState.massData) {
            assertValidMassData(bodyState.massData);
        }
        const rotation = check.isNumber(bodyState.rotation)
            ? makeRotation(this.wasm, bodyState.rotation)
            : bodyState.rotation || bodyStateShape.default.rotation;
        const idPointer = this.wasm._createBody(
            worldId,
            box2dBodyTypes[bodyState.type || definition?.type || BodyType.Static],
            bodyState.position?.x ?? 0,
            bodyState.position?.y ?? 0,
            rotation.cosine,
            rotation.sine,
            bodyState.velocity?.x ?? 0,
            bodyState.velocity?.y ?? 0,
            bodyState.angularVelocity ?? 0,
            bodyState.linearDamping ?? definition?.linearDamping ?? 0,
            bodyState.angularDamping ?? definition?.angularDamping ?? 0,
            bodyState.gravityScale ??
                definition?.gravityScale ??
                bodyStateShape.default.gravityScale,
            writeMotionLocks(bodyState.motionLocks || definition?.motionLocks || {}),
            Number(bodyState.isBullet ?? !!definition?.isBullet),
            Number(!(bodyState.isDisabled ?? definition?.isDisabled)),
            /**
             * Box2D judges whether a body is still by how fast its shapes move, so a body without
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

        const shapeSettings = {
            filter,
            entityId,
            definitionShapes: definition?.shapes || [],
        };
        const enableHitEvents = bodyState.enableHitEvents ?? !!definition?.enableHitEvents;
        try {
            addShapes({
                box2d: this.wasm,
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

        const physics = new EntityPhysics2d({
            box2d: this.wasm,
            bodyId,
            material: bodyState.material || {},
            shapes: bodyState.shapes,
            shapeSettings,
            enableHitEvents,
            isSleepDisabled: !!bodyState.isSleepDisabled,
        });
        if (bodyState.massData) {
            physics.setMassData(bodyState.massData);
        }
        return physics;
    }

    /**
     * Usually called by {@link EntityStore.addJoint}. Box2D destroys the joint along with either of
     * its bodies.
     */
    public createJoint<const Definition extends JointDefinition2d>({
        bodies,
        definition,
        jointId,
    }: Readonly<{
        bodies: Readonly<
            [
                EntityPhysics2d,
                EntityPhysics2d,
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
            box2dJointTypes[definition.type],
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
        return new EntityJoint2d(
            this.wasm,
            jointId,
            {
                index,
                tag,
            },
            structuredClone(definition) as JointDefinition2d<Definition['type']>,
        );
    }

    /** Does nothing if the joint was already destroyed. */
    public destroyJoint(joint: Readonly<EntityJoint2d>) {
        this.requireWorld();
        this.wasm._destroyJoint(joint.box2dJointId.index, joint.box2dJointId.tag);
    }

    /** Advances the world by one step and returns the contact events it produced. */
    public step(stepSeconds: number) {
        const worldId = this.requireWorld();
        return readContactEvents<Hit2d>({
            wasmModule: this.wasm,
            pointer: this.wasm._step(worldId, stepSeconds, subStepCount),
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
                            },
                            approachSpeed,
                        },
                    },
                );
            },
        });
    }

    /** Draws the world's current state, as Box2D's debug drawing would draw it. */
    public drawDebug(options: Readonly<DebugDrawOptions2d>) {
        const worldId = this.requireWorld();
        writeDebugDrawOptions(this.wasm, options);
        return readDrawing(this.wasm, this.wasm._drawWorld(worldId));
    }

    /** How long each part of the last step took, in milliseconds. */
    public getProfile() {
        const worldId = this.requireWorld();
        return readBindingValues(
            profileTemplate,
            readWasmFloat32s(
                this.wasm,
                this.wasm._readProfile(worldId),
                getObjectTypedKeys(profileTemplate).length,
            ),
        );
    }

    /** Counts of the world's internal objects and memory, mostly for debugging performance. */
    public getCounters(): PhysicsCounters2d {
        const worldId = this.requireWorld();
        const counterCount = getObjectTypedKeys(countersTemplate).length;
        const numbers = readWasmInt32s(
            this.wasm,
            this.wasm._readCounters(worldId),
            counterCount + graphColorCount,
        );
        return {
            ...readBindingValues(countersTemplate, numbers),
            colorCounts: numbers.slice(counterCount),
        };
    }

    /** Box2D's hash of the whole world's state. */
    public getStateHash() {
        const worldId = this.requireWorld();
        return BigInt.asUintN(64, this.wasm._getStateHash(worldId).valueOf());
    }

    /**
     * Finds the closest shape a line from `origin` to `origin + translation` crosses. Misses shapes
     * the line starts inside of.
     */
    public castRay({
        origin,
        translation,
        filter,
    }: Readonly<
        {
            origin: Readonly<Coords>;
            translation: Readonly<Coords>;
        } & CastFilter
    >) {
        const worldId = this.requireWorld();
        const pointer = this.wasm._castRay(
            worldId,
            origin.x,
            origin.y,
            translation.x,
            translation.y,
            filter?.category ?? allBits,
            filter?.mask ?? allBits,
        );
        return readHit(this.wasm, pointer);
    }

    /**
     * Sweeps `shape` from `position` to `position + translation` and finds the closest shape it
     * hits. `fraction` is how far it got before touching.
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
            position: Readonly<Coords>;
            translation: Readonly<Coords>;
        } & PartialWithUndefined<{
            /**
             * Radians, clockwise on screen.
             *
             * @default 0
             */
            rotation: number;
        }> &
            CastFilter
    >) {
        const worldId = this.requireWorld();
        const proxy = writeCastShape(this.wasm, shape);
        const castRotation = makeRotation(this.wasm, rotation ?? 0);
        const pointer = this.wasm._castShape(
            worldId,
            proxy.pointCount,
            proxy.radius,
            position.x,
            position.y,
            castRotation.cosine,
            castRotation.sine,
            translation.x,
            translation.y,
            filter?.category ?? allBits,
            filter?.mask ?? allBits,
        );
        return readHit(this.wasm, pointer);
    }

    /**
     * Finds every entity with a shape whose bounding box overlaps the box from `lowerBound` to
     * `upperBound`, including sensor shapes. Each entity appears once.
     */
    public overlapBox({
        lowerBound,
        upperBound,
        filter,
    }: Readonly<
        {
            lowerBound: Readonly<Coords>;
            upperBound: Readonly<Coords>;
        } & CastFilter
    >) {
        const worldId = this.requireWorld();
        const pointer = this.wasm._overlapAabb(
            worldId,
            lowerBound.x,
            lowerBound.y,
            upperBound.x,
            upperBound.y,
            filter?.category ?? allBits,
            filter?.mask ?? allBits,
        );
        return readWasmOverlaps(this.wasm, pointer);
    }

    /**
     * Finds every entity with a shape that overlaps `shape` placed at `position`, including sensor
     * shapes. Each entity appears once.
     */
    public overlapShape({
        shape,
        position,
        rotation,
        filter,
    }: Readonly<
        {
            shape: Readonly<CastShapeDefinition>;
            position: Readonly<Coords>;
        } & PartialWithUndefined<{
            /**
             * Radians, clockwise on screen.
             *
             * @default 0
             */
            rotation: number;
        }> &
            CastFilter
    >) {
        const worldId = this.requireWorld();
        const proxy = writeCastShape(this.wasm, shape);
        const overlapRotation = makeRotation(this.wasm, rotation ?? 0);
        const pointer = this.wasm._overlapShape(
            worldId,
            proxy.pointCount,
            proxy.radius,
            position.x,
            position.y,
            overlapRotation.cosine,
            overlapRotation.sine,
            filter?.category ?? allBits,
            filter?.mask ?? allBits,
        );
        return readWasmOverlaps(this.wasm, pointer);
    }

    /**
     * Pushes every dynamic body near `position` away from it (or toward it, with a negative
     * `impulsePerLength`). Each body's push grows with how much of its outline faces the
     * explosion.
     */
    public explode({
        position,
        radius,
        falloff,
        impulsePerLength,
        mask,
    }: Readonly<
        {
            position: Readonly<Coords>;
            /** Bodies within this distance get the full push. */
            radius: number;
            /** Game units of push per game unit of outline facing the explosion. */
            impulsePerLength: number;
        } & PartialWithUndefined<{
            /**
             * How far past `radius` the push fades out to nothing.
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
        const worldId = this.requireWorld();
        this.wasm._explode(
            worldId,
            position.x,
            position.y,
            radius,
            falloff ?? 0,
            impulsePerLength,
            mask ?? allBits,
        );
    }

    /**
     * Sweeps a character mover's `capsule` from `position` along `translation`, sliding past
     * surfaces it grazes, and returns how far it got before hitting something, from 0 to 1.
     */
    public castMover({
        capsule,
        position,
        translation,
        filter,
    }: Readonly<
        {
            capsule: Readonly<MoverCapsule2d>;
            position: Readonly<Coords>;
            translation: Readonly<Coords>;
        } & CastFilter
    >) {
        const worldId = this.requireWorld();
        return this.wasm._castMover(
            worldId,
            position.x,
            position.y,
            capsule.center1.x,
            capsule.center1.y,
            capsule.center2.x,
            capsule.center2.y,
            capsule.radius,
            translation.x,
            translation.y,
            filter?.category ?? allBits,
            filter?.mask ?? allBits,
        );
    }

    /**
     * Finds the surfaces a character mover's `capsule` at `position` touches, to pass to
     * {@link PhysicsWorld2d.solveMoverPlanes}.
     */
    public collideMover({
        capsule,
        position,
        filter,
    }: Readonly<
        {
            capsule: Readonly<MoverCapsule2d>;
            position: Readonly<Coords>;
        } & CastFilter
    >): MoverPlane2d[] {
        const worldId = this.requireWorld();
        const pointer = this.wasm._collideMover(
            worldId,
            position.x,
            position.y,
            capsule.center1.x,
            capsule.center1.y,
            capsule.center2.x,
            capsule.center2.y,
            capsule.radius,
            filter?.category ?? allBits,
            filter?.mask ?? allBits,
        );
        const [count] = readWasmInt32s(this.wasm, pointer, 1);
        return createArray(count, (index) => {
            const planePointer = pointer + (1 + index * 6) * Float32Array.BYTES_PER_ELEMENT;
            const [entityId] = readWasmInt32s(this.wasm, planePointer, 1);
            const [
                normalX,
                normalY,
                offset,
                pointX,
                pointY,
            ] = readWasmFloat32s(this.wasm, planePointer + Int32Array.BYTES_PER_ELEMENT, 5);
            return {
                entityId,
                normal: {
                    x: normalX,
                    y: normalY,
                },
                offset,
                point: {
                    x: pointX,
                    y: pointY,
                },
            };
        });
    }

    /**
     * Finds how far a character mover can move toward `targetDelta` without going through `planes`
     * (usually from {@link PhysicsWorld2d.collideMover} at the same position), and removes the parts
     * of `velocity` that push into the planes it pressed against.
     */
    public solveMoverPlanes({
        planes,
        targetDelta,
        velocity,
    }: Readonly<{
        planes: ReadonlyArray<Readonly<MoverCollisionPlane2d>>;
        targetDelta: Readonly<Coords>;
        velocity: Readonly<Coords>;
    }>) {
        this.requireWorld();
        const values = planes.flatMap((plane) => {
            return [
                plane.normal.x,
                plane.normal.y,
                plane.offset,
                plane.pushLimit ?? Infinity,
                Number(!plane.isSoft),
            ];
        });
        writeInputFloats(this.wasm, values);
        const pointer = this.wasm._solveMoverPlanes(
            planes.length,
            targetDelta.x,
            targetDelta.y,
            velocity.x,
            velocity.y,
        );
        const [
            deltaX,
            deltaY,
            velocityX,
            velocityY,
        ] = readWasmFloat32s(this.wasm, pointer, 4);
        return {
            /** The translation to try, usually through {@link PhysicsWorld2d.castMover}. */
            delta: {
                x: deltaX,
                y: deltaY,
            },
            velocity: {
                x: velocityX,
                y: velocityY,
            },
        };
    }
}
