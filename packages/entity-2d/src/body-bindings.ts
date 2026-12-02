import {BodyType, readWasmFloat32s, readWasmInt32s} from '@antha/entity-core';
import {assertWrap} from '@augment-vir/assert';
import {getObjectTypedKeys, mapObjectValues} from '@augment-vir/common';
import {type BodyState, type Box2dId, type MassData2d, type MotionLocks2d} from './body-state.js';
import {type MainModule as Box2dModule} from './box2d/box2d.mjs';

/**
 * The values of Box2D's `b2BodyType` enum.
 *
 * @category Internal
 */
export const box2dBodyTypes: Record<BodyType, number> = {
    [BodyType.Static]: 0,
    [BodyType.Kinematic]: 1,
    [BodyType.Dynamic]: 2,
};

/**
 * Packs motion locks into the bit flags `loadMotionLocks` in `bindings.c` reads.
 *
 * @category Internal
 */
export function writeMotionLocks(motionLocks: Readonly<Partial<MotionLocks2d>>) {
    return getObjectTypedKeys(motionLockBits).reduce((bits, lock) => {
        return motionLocks[lock] ? bits | motionLockBits[lock] : bits;
    }, 0);
}

/**
 * Converts a Box2D `b2BodyType` value to a {@link BodyType}.
 *
 * @category Internal
 * @throws Error for a value Box2D has no body type for.
 */
export function readBodyType(box2dType: number) {
    return assertWrap.isDefined(
        getObjectTypedKeys(box2dBodyTypes).find((bodyType) => {
            return box2dBodyTypes[bodyType] === box2dType;
        }),
    );
}

/**
 * Reads a body's settings in one binding call, including whether it is awake.
 *
 * @category Internal
 */
export function readBodySettings(box2d: Box2dModule, bodyId: Readonly<Box2dId>) {
    const pointer = box2d._readSettings(bodyId.index, bodyId.tag);
    const [
        type,
        isEnabled,
        isBullet,
        isAwake,
        motionLocks,
    ] = readWasmInt32s(box2d, pointer, 5);
    const [
        gravityScale,
        linearDamping,
        angularDamping,
        sleepThreshold,
    ] = readWasmFloat32s(box2d, pointer + 5 * Int32Array.BYTES_PER_ELEMENT, 4);
    return {
        type: readBodyType(type),
        isDisabled: !isEnabled,
        isBullet: !!isBullet,
        isAwake: !!isAwake,
        /** `mapObjectValues` would type this as all `true` or all `false`. */
        motionLocks: mapObjectValues(motionLockBits, (lock, bit) => {
            return !!(motionLocks & bit);
        }) satisfies Record<keyof MotionLocks2d, boolean> as MotionLocks2d,
        gravityScale,
        linearDamping,
        angularDamping,
        sleepThreshold,
    };
}

/**
 * Undefined goes back to the mass from the body's shapes.
 *
 * @category Internal
 */
export function writeMassData(
    box2d: Box2dModule,
    bodyId: Readonly<Box2dId>,
    massData: Readonly<MassData2d> | undefined,
) {
    box2d._setMassData(
        bodyId.index,
        bodyId.tag,
        massData?.mass ?? Number.NaN,
        massData?.center.x ?? 0,
        massData?.center.y ?? 0,
        massData?.rotationalInertia ?? 0,
    );
}

/**
 * Throws when mass or rotational inertia is negative or `NaN`.
 *
 * @category Internal
 */
export function assertValidMassData(massData: Readonly<MassData2d>) {
    const isInvalid = [
        massData.mass,
        massData.rotationalInertia,
    ].some((value) => {
        return Number.isNaN(value) || value < 0;
    });
    if (isInvalid) {
        throw new Error(
            `Mass and rotational inertia must be 0 or more, got ${massData.mass} and ${massData.rotationalInertia}.`,
        );
    }
}

/**
 * Reads a body's position, rotation, angle, and velocities in one binding call.
 *
 * @category Internal
 */
export function readBodyMotion(box2d: Box2dModule, bodyId: Readonly<Box2dId>) {
    const pointer = box2d._readBody(bodyId.index, bodyId.tag);
    const [
        x,
        y,
        cosine,
        sine,
        angle,
        velocityX,
        velocityY,
        angularVelocity,
    ] = readWasmFloat32s(box2d, pointer, 8);
    return {
        position: {
            x,
            y,
        },
        rotation: {
            cosine,
            sine,
        },
        angle,
        velocity: {
            x: velocityX,
            y: velocityY,
        },
        angularVelocity,
    };
}

/**
 * Converts an angle in radians to Box2D's cosine and sine rotation.
 *
 * @category Internal
 */
export function makeRotation(box2d: Box2dModule, angle: number): BodyState['rotation'] {
    const pointer = box2d._makeRotation(angle);
    const [
        cosine,
        sine,
    ] = readWasmFloat32s(box2d, pointer, 2);
    return {
        cosine,
        sine,
    };
}

/** The bit for each motion lock, as `loadMotionLocks` in `bindings.c` reads them. */
const motionLockBits: Record<keyof MotionLocks2d, number> = {
    linearX: 1,
    linearY: 2,
    angularZ: 4,
};
