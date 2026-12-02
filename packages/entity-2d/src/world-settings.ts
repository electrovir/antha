import {type WorldHooks} from '@antha/entity-core';
import {type Coords, type PartialWithUndefined} from '@augment-vir/common';
import {type PhysicsWorld2d} from './physics-world.js';

/**
 * Options for the physics world of an entity suite.
 *
 * @category Internal
 */
export type PhysicsOptions = PartialWithUndefined<{
    /**
     * How many game units make up one meter. Box2D is tuned for moving objects between 0.1 and 10
     * meters, so pick a value that puts your common objects in that range.
     *
     * @default 1
     */
    pixelsPerMeter: number;
}>;

/**
 * The world settings in the order the bindings read them, so don't reorder them.
 *
 * @category Internal
 */
export const worldSettingsTemplate = {
    /** Game units per second. Slower collisions don't bounce, so resting bodies can settle. */
    restitutionThreshold: 0,
    /** How many passes each step spends on bounces. More passes spin boxes less. */
    restitutionIterations: 0,
    /** Passes bounces through every touching body, like a Newton's cradle. Expensive. */
    enableRestitutionPropagation: false,
    /** Cycles per second. Stiffer contacts push overlapping shapes apart faster but can jitter. */
    contactHertz: 0,
    /** Lower values push overlapping shapes apart more energetically. */
    contactDampingRatio: 0,
    /** Game units per second. The fastest that contacts push overlapping shapes apart. */
    contactSpeed: 0,
    /** Game units per second. No body moves faster. */
    maximumLinearSpeed: 0,
    /**
     * Game units. Touching shapes reuse their contact points until they move this far apart, and 0
     * recomputes the points every step.
     */
    contactRecycleDistance: 0,
    /** Keeps every body awake, overriding each body's own sleep setting. */
    isSleepDisabled: false,
    /** Lets fast bodies tunnel through static bodies for a minor speedup. */
    isContinuousDisabled: false,
    /** Makes stacks much less stable for no speedup. Box2D offers this for testing. */
    isWarmStartingDisabled: false,
};

/**
 * Settings for a whole {@link PhysicsWorld2d}, which keeps them through {@link PhysicsWorld2d.reset}.
 * Snapshots don't include them.
 *
 * @category Internal
 */
export type WorldSettings2d = typeof worldSettingsTemplate;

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
export type PhysicsProfile2d = typeof profileTemplate;

/**
 * The world counters, in the order the bindings write them.
 *
 * @category Internal
 */
export const countersTemplate = {
    /** Memory Box2D has allocated. */
    byteCount: 0,
    bodyCount: 0,
    shapeCount: 0,
    contactCount: 0,
    jointCount: 0,
    islandCount: 0,
    /** Bytes of Box2D's step stack used by the last step. */
    stackUsed: 0,
    /** Height of the tree holding static shapes. */
    staticTreeHeight: 0,
    /** Height of the tallest tree holding moving shapes. */
    treeHeight: 0,
    taskCount: 0,
    /** Contacts the last step checked for collision. */
    awakeContactCount: 0,
    /** Contacts the last step reused the points of. */
    recycledContactCount: 0,
};

/**
 * The size of a world's simulation.
 *
 * @category Internal
 */
export type PhysicsCounters2d = typeof countersTemplate & {
    /** How many contacts and joints are in each solver batch (graph color), the last being overflow. */
    colorCounts: number[];
};

/**
 * Callbacks the world runs while stepping. See {@link PhysicsWorld2d.setHooks}.
 *
 * @category Internal
 */
export type WorldHooks2d = WorldHooks<Coords>;
