import {BodyType, readWasmFloat32s, readWasmInt32s} from '@antha/entity-core';
import {assertWrap} from '@augment-vir/assert';
import {createArray, getObjectTypedKeys, mapObjectValues} from '@augment-vir/common';
import {type Box3dId, type MassData3d, type MotionLocks3d} from './body-state.js';
import {flattenCoords3d, readCoords3d, writeInput} from './box3d-bindings.js';
import {type MainModule as Box3dModule} from './box3d/box3d.mjs';

/**
 * The values of Box3D's `b3BodyType` enum.
 *
 * @category Internal
 */
export const box3dBodyTypes: Record<BodyType, number> = {
    [BodyType.Static]: 0,
    [BodyType.Kinematic]: 1,
    [BodyType.Dynamic]: 2,
};

/**
 * Packs motion locks into the bit flags `loadMotionLocks` in `bindings.c` reads.
 *
 * @category Internal
 */
export function writeMotionLocks(motionLocks: Readonly<Partial<MotionLocks3d>>) {
    return getObjectTypedKeys(motionLockBits).reduce((bits, lock) => {
        return motionLocks[lock] ? bits | motionLockBits[lock] : bits;
    }, 0);
}

/**
 * Converts a Box3D `b3BodyType` value to a {@link BodyType}.
 *
 * @category Internal
 * @throws Error for a value Box3D has no body type for.
 */
export function readBodyType(box3dType: number) {
    return assertWrap.isDefined(
        getObjectTypedKeys(box3dBodyTypes).find((bodyType) => {
            return box3dBodyTypes[bodyType] === box3dType;
        }),
    );
}

/**
 * Reads a body's settings in one binding call, including whether it is awake.
 *
 * @category Internal
 */
export function readBodySettings(box3d: Box3dModule, bodyId: Readonly<Box3dId>) {
    const pointer = box3d._readSettings(bodyId.index, bodyId.tag);
    const [
        type,
        isEnabled,
        isBullet,
        isAwake,
        motionLocks,
    ] = readWasmInt32s(box3d, pointer, 5);
    const [
        gravityScale,
        linearDamping,
        angularDamping,
        sleepThreshold,
    ] = readWasmFloat32s(box3d, pointer + 5 * Int32Array.BYTES_PER_ELEMENT, 4);
    return {
        type: readBodyType(type),
        isDisabled: !isEnabled,
        isBullet: !!isBullet,
        isAwake: !!isAwake,
        /** `mapObjectValues` would type this as all `true` or all `false`. */
        motionLocks: mapObjectValues(motionLockBits, (lock, bit) => {
            return !!(motionLocks & bit);
        }) satisfies Record<keyof MotionLocks3d, boolean> as MotionLocks3d,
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
    box3d: Box3dModule,
    bodyId: Readonly<Box3dId>,
    massData: Readonly<MassData3d> | undefined,
) {
    writeInput(box3d, {
        floats: massData
            ? [
                  massData.mass,
                  ...flattenCoords3d(massData.center),
                  ...flattenCoords3d(massData.rotationalInertia.x),
                  ...flattenCoords3d(massData.rotationalInertia.y),
                  ...flattenCoords3d(massData.rotationalInertia.z),
              ]
            : [
                  Number.NaN,
              ],
    });
    box3d._setMassData(bodyId.index, bodyId.tag);
}

/**
 * Reads `writeMassData` from `bindings.c`.
 *
 * @category Internal
 */
export function readMassData(box3d: Box3dModule, pointer: number): MassData3d {
    const [mass] = readWasmFloat32s(box3d, pointer, 1);
    const [
        center,
        columnX,
        columnY,
        columnZ,
    ] = createArray(4, (index) => {
        return readCoords3d(box3d, pointer + (1 + 3 * index) * Float32Array.BYTES_PER_ELEMENT);
    });
    return {
        mass,
        center: assertWrap.isDefined(center),
        rotationalInertia: {
            x: assertWrap.isDefined(columnX),
            y: assertWrap.isDefined(columnY),
            z: assertWrap.isDefined(columnZ),
        },
    };
}

/**
 * Throws when mass or the diagonal of the rotational inertia is negative or `NaN`.
 *
 * @category Internal
 */
export function assertValidMassData({mass, rotationalInertia}: Readonly<MassData3d>) {
    const isInvalid = [
        mass,
        rotationalInertia.x.x,
        rotationalInertia.y.y,
        rotationalInertia.z.z,
    ].some((value) => {
        return Number.isNaN(value) || value < 0;
    });
    if (isInvalid) {
        throw new Error(
            `Mass and the rotational inertia's x.x, y.y, and z.z must be 0 or more, got ${mass}, ${rotationalInertia.x.x}, ${rotationalInertia.y.y}, and ${rotationalInertia.z.z}.`,
        );
    }
}

/**
 * Reads a body's position, rotation, and velocities in one binding call.
 *
 * @category Internal
 */
export function readBodyMotion(box3d: Box3dModule, bodyId: Readonly<Box3dId>) {
    const pointer = box3d._readBody(bodyId.index, bodyId.tag);
    const [
        x,
        y,
        z,
        rotationX,
        rotationY,
        rotationZ,
        rotationW,
        velocityX,
        velocityY,
        velocityZ,
        angularVelocityX,
        angularVelocityY,
        angularVelocityZ,
    ] = readWasmFloat32s(box3d, pointer, 13);
    return {
        position: {
            x,
            y,
            z,
        },
        rotation: {
            x: rotationX,
            y: rotationY,
            z: rotationZ,
            w: rotationW,
        },
        velocity: {
            x: velocityX,
            y: velocityY,
            z: velocityZ,
        },
        angularVelocity: {
            x: angularVelocityX,
            y: angularVelocityY,
            z: angularVelocityZ,
        },
    };
}

/** The bit for each motion lock, as `loadMotionLocks` in `bindings.c` reads them. */
const motionLockBits: Record<keyof MotionLocks3d, number> = {
    linearX: 1,
    linearY: 2,
    linearZ: 4,
    angularX: 8,
    angularY: 16,
    angularZ: 32,
};
