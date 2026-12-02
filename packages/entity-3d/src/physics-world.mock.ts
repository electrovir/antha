import {BodyType} from '@antha/entity-core';
import {createArray, mapObjectValues, round, type PartialWithUndefined} from '@augment-vir/common';
import {type JointDefinition3d} from './entity-joint.js';
import {type EntityPhysics3d} from './entity-physics.js';
import {PhysicsWorld3d} from './physics-world.js';
import {ShapeType, type EntityPhysicsDefinition} from './shape-definitions.js';

export const ballDefinition = {
    type: BodyType.Dynamic,
    shapes: [
        {
            type: ShapeType.Sphere,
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

/** A static 2 meter cube centered at x = 5, entity 3. */
export function createWall(world: Readonly<PhysicsWorld3d>) {
    return world.createBody({
        definition: {
            type: BodyType.Static,
            shapes: [
                {
                    type: ShapeType.Box,
                    width: 2,
                    height: 2,
                    depth: 2,
                },
            ],
        },
        filter: touchingFilter,
        entityId: 3,
        bodyState: {
            position: {
                x: 5,
                y: 0,
                z: 0,
            },
        },
    });
}

/**
 * A shapeless static anchor at the origin, entity 1, joined to a ball at x = 4, entity 2. Neither
 * collides with anything, so pairs in one world don't disturb each other.
 */
export function createJoinedPair<const Definition extends JointDefinition3d>(
    world: Readonly<PhysicsWorld3d>,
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
                z: 0,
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
        z: 0,
    },
    rotation: {
        x: 0,
        y: 0,
        z: 0,
        w: 1,
    },
};

export function stepWorld(world: Readonly<PhysicsWorld3d>, stepCount: number) {
    return createArray(stepCount, () => world.step(1 / 60));
}

/** Steps the world, reporting which bodies moved upward fast enough to count as a bounce. */
export function stepAndFindBounces(
    world: Readonly<PhysicsWorld3d>,
    bodies: ReadonlyArray<Readonly<EntityPhysics3d>>,
) {
    const bouncesPerStep = createArray(90, () => {
        world.step(1 / 60);
        return bodies.map((body) => body.getVelocity().y > 1);
    });
    return bodies.map((body, index) => bouncesPerStep.some((bounces) => bounces[index]));
}

export const downwardGravity = {
    x: 0,
    y: -10,
    z: 0,
};

export async function startContactsWithWall({
    ballDefinitionOverride,
    ballFilter,
    wallFilter,
}: Readonly<
    PartialWithUndefined<{
        ballDefinitionOverride: EntityPhysicsDefinition;
        ballFilter: Readonly<typeof touchingFilter>;
        wallFilter: Readonly<typeof touchingFilter>;
    }>
>) {
    const world = await PhysicsWorld3d.create();
    world.createBody({
        definition: ballDefinitionOverride || ballDefinition,
        filter: ballFilter || touchingFilter,
        entityId: 1,
        bodyState: {},
    });
    world.createBody({
        definition: {
            type: BodyType.Static,
            shapes: [
                {
                    type: ShapeType.Box,
                    width: 1,
                    height: 10,
                    depth: 10,
                },
            ],
        },
        filter: wallFilter || touchingFilter,
        entityId: 2,
        bodyState: {
            position: {
                x: 1.25,
                y: 0,
                z: 0,
            },
        },
    });
    const {started} = world.step(1 / 60);
    world.destroy();
    return started.length;
}
