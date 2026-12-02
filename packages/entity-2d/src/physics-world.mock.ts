import {BodyType} from '@antha/entity-core';
import {createArray, mapObjectValues, round} from '@augment-vir/common';
import {type JointDefinition2d} from './entity-joint.js';
import {type PhysicsWorld2d} from './physics-world.js';
import {ShapeType, type EntityPhysicsDefinition} from './shape-definitions.js';

export const ballDefinition = {
    type: BodyType.Dynamic,
    shapes: [
        {
            type: ShapeType.Circle,
            radius: 1,
        },
    ],
} as const satisfies EntityPhysicsDefinition;

export const touchingFilter = {
    category: 1n,
    mask: 1n,
};

export function roundCoords<const Coords extends Readonly<Record<string, number>>>(coords: Coords) {
    return mapObjectValues(coords, (key, value) => {
        /** Adding 0 turns the -0 of a flipped normal into 0. */
        return (
            round(value, {
                digits: 3,
            }) + 0
        );
    });
}

/** A static 2 unit square centered at x = 5, entity 3. */
export function createWall(world: Readonly<PhysicsWorld2d>) {
    return world.createBody({
        definition: {
            type: BodyType.Static,
            shapes: [
                {
                    type: ShapeType.Box,
                    width: 2,
                    height: 2,
                },
            ],
        },
        filter: touchingFilter,
        entityId: 3,
        bodyState: {
            position: {
                x: 5,
                y: 0,
            },
        },
    });
}

/**
 * A shapeless static anchor at the origin, entity 1, joined to a ball at x = 4, entity 2. Neither
 * collides with anything, so pairs in one world don't disturb each other.
 */
export function createJoinedPair<const Definition extends JointDefinition2d>(
    world: Readonly<PhysicsWorld2d>,
    definition: Readonly<Definition>,
) {
    const filter = {
        category: 1n,
        mask: 0n,
    };
    const anchor = world.createBody({
        definition: {
            type: BodyType.Static,
        },
        filter,
        entityId: 1,
        bodyState: {},
    });
    const ball = world.createBody({
        definition: ballDefinition,
        filter,
        entityId: 2,
        bodyState: {
            position: {
                x: 4,
                y: 0,
            },
        },
    });
    return {
        anchor,
        ball,
        joint: world.createJoint({
            bodies: [
                anchor,
                ball,
            ],
            definition,
            jointId: 7,
        }),
    };
}

/** Frame B of a joint from {@link createJoinedPair} that sits on the anchor's origin. */
export const ballFrameAtAnchor = {
    position: {
        x: -4,
        y: 0,
    },
    angle: 0,
};

export function stepWorld(world: Readonly<PhysicsWorld2d>, stepCount: number) {
    return createArray(stepCount, () => world.step(1 / 60));
}
