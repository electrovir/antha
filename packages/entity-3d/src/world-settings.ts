import {type WorldHooks} from '@antha/entity-core';
import {type Coords3d} from '@augment-vir/common';
import {type PhysicsWorld3d} from './physics-world.js';

/**
 * The step profile timings, in the order the bindings write them.
 *
 * @category Internal
 */
export const profileTemplate = {
    step: 0,
    pairs: 0,
    collide: 0,
    solve: 0,
    solverSetup: 0,
    constraints: 0,
    prepareConstraints: 0,
    integrateVelocities: 0,
    warmStart: 0,
    solveImpulses: 0,
    integratePositions: 0,
    relaxImpulses: 0,
    restitution: 0,
    storeImpulses: 0,
    splitIslands: 0,
    transforms: 0,
    sensorHits: 0,
    jointEvents: 0,
    hitEvents: 0,
    refit: 0,
    bullets: 0,
    sleepIslands: 0,
    sensors: 0,
};

/**
 * How many milliseconds each part of the last step took.
 *
 * @category Internal
 */
export type PhysicsProfile3d = typeof profileTemplate;

/**
 * In the order of Box3D's `b3Counters`, up to its graph color counts.
 *
 * @category Internal
 */
export const countersTemplate = {
    bodyCount: 0,
    shapeCount: 0,
    contactCount: 0,
    jointCount: 0,
    islandCount: 0,
    /** Bytes of Box3D's step stack used by the last step. */
    stackUsed: 0,
    /** Bytes Box3D's step stack has room for. */
    arenaCapacity: 0,
    /** Height of the tree holding static shapes. */
    staticTreeHeight: 0,
    /** Height of the tallest tree holding moving shapes. */
    treeHeight: 0,
    /** Separating axis tests the last step ran between convex shapes. */
    satCallCount: 0,
    /** Separating axis tests the last step skipped by reusing the last step's result. */
    satCacheHitCount: 0,
    /** Memory Box3D has allocated. */
    byteCount: 0,
    taskCount: 0,
};

/**
 * In the order of Box3D's `b3Counters`, after its manifold counts.
 *
 * @category Internal
 */
export const laterCountersTemplate = {
    /** Contacts the last step checked for collision. */
    awakeContactCount: 0,
    /** Contacts the last step reused the points of. */
    recycledContactCount: 0,
    /** The most iterations one distance calculation took in the last step. */
    distanceIterations: 0,
    /** The most iterations one push back of a continuous collision took in the last step. */
    pushBackIterations: 0,
    /** The most iterations one time of impact root search took in the last step. */
    rootIterations: 0,
};

/**
 * The size of a world's simulation.
 *
 * @category Internal
 */
export type PhysicsCounters3d = typeof countersTemplate &
    typeof laterCountersTemplate & {
        /**
         * How many contacts and joints are in each solver batch (graph color), the last being
         * overflow.
         */
        colorCounts: number[];
        /** How many contacts have each number of manifolds, the last including any more. */
        manifoldCounts: number[];
    };

/**
 * Callbacks the world runs while stepping. See {@link PhysicsWorld3d.setHooks}.
 *
 * @category Internal
 */
export type WorldHooks3d = WorldHooks<Coords3d>;

/**
 * The world settings in the order the bindings read them, so don't reorder them.
 *
 * @category Internal
 */
export const worldSettingsTemplate = {
    /** Meters per second. Slower collisions don't bounce, so resting bodies can settle. */
    restitutionThreshold: 0,
    /** Cycles per second. Stiffer contacts push overlapping shapes apart faster but can jitter. */
    contactHertz: 0,
    /** Lower values push overlapping shapes apart more energetically. */
    contactDampingRatio: 0,
    /** Meters per second. The fastest that contacts push overlapping shapes apart. */
    contactSpeed: 0,
    /** Meters per second. No body moves faster. */
    maximumLinearSpeed: 0,
    /**
     * Meters. Touching shapes reuse their contact points until they move this far apart, and 0
     * recomputes the points every step.
     */
    contactRecycleDistance: 0,
    /** Keeps every body awake, overriding each body's own sleep setting. */
    isSleepDisabled: false,
    /** Lets fast bodies tunnel through static bodies for a minor speedup. */
    isContinuousDisabled: false,
    /** Makes stacks much less stable for no speedup. Box3D offers this for testing. */
    isWarmStartingDisabled: false,
};

/**
 * Settings for a whole {@link PhysicsWorld3d}, which keeps them through {@link PhysicsWorld3d.reset}.
 * Snapshots don't include them.
 *
 * @category Internal
 */
export type WorldSettings3d = typeof worldSettingsTemplate;
