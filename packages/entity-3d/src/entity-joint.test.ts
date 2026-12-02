import {assert} from '@augment-vir/assert';
import {createArray, getObjectTypedValues, round} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {checkValidShape} from 'object-shape-tester';
import {EntityJoint3d, type JointDefinition3d} from './entity-joint.js';
import {JointType} from './joint-settings.js';
import {PhysicsWorld3d} from './physics-world.js';
import {
    ballFrameAtAnchor,
    createJoinedPair,
    downwardGravity,
    stepWorld,
} from './physics-world.mock.js';

describe(EntityJoint3d.name, () => {
    it('creates, updates, and reads every joint type', async () => {
        const world = await PhysicsWorld3d.create();
        const definitions: Record<JointType, JointDefinition3d> = {
            [JointType.Parallel]: {
                type: JointType.Parallel,
                hertz: 5,
                maxTorque: 10,
            },
            [JointType.Distance]: {
                type: JointType.Distance,
                length: 4,
            },
            [JointType.Filter]: {
                type: JointType.Filter,
            },
            [JointType.Motor]: {
                type: JointType.Motor,
                linearVelocity: {
                    x: 1,
                    y: 0,
                    z: 0,
                },
                maxVelocityForce: 10,
            },
            [JointType.Prismatic]: {
                type: JointType.Prismatic,
                enableLimit: true,
                lowerTranslation: -1,
                upperTranslation: 1,
            },
            [JointType.Revolute]: {
                type: JointType.Revolute,
                frameB: ballFrameAtAnchor,
            },
            [JointType.Spherical]: {
                type: JointType.Spherical,
                frameB: ballFrameAtAnchor,
                enableMotor: true,
                maxMotorTorque: 10,
                motorVelocity: {
                    x: 0,
                    y: 1,
                    z: 0,
                },
            },
            [JointType.Weld]: {
                type: JointType.Weld,
                frameB: ballFrameAtAnchor,
                linearHertz: 5,
            },
            [JointType.Wheel]: {
                type: JointType.Wheel,
                enableSpinMotor: true,
                maxSpinTorque: 10,
                spinSpeed: 1,
                enableSteering: true,
                targetSteeringAngle: 0.2,
                maxSteeringTorque: 10,
            },
        };
        const joints = getObjectTypedValues(definitions).map((definition) => {
            return createJoinedPair<JointDefinition3d>(world, definition).joint;
        });
        stepWorld(world, 10);
        joints.forEach((joint) => {
            joint.update({
                constraintHertz: 30,
                collideConnected: true,
            });
        });
        stepWorld(world, 10);

        assert.deepEquals(
            {
                definitions: joints.map((joint) => joint.getDefinition()),
                /** `JSON.stringify` writes `NaN` and `Infinity` as `null`. */
                areReadingsFinite: joints.every((joint) => {
                    return !JSON.stringify(joint.read()).includes('null');
                }),
                areDefinitionsValid: getObjectTypedValues(definitions).every((definition) => {
                    return checkValidShape(definition, world.jointDefinitionShape);
                }),
                isUnknownTypeValid: checkValidShape(
                    {
                        type: 'rope',
                    },
                    world.jointDefinitionShape,
                ),
            },
            {
                definitions: getObjectTypedValues(definitions).map((definition) => {
                    return {
                        ...definition,
                        constraintHertz: 30,
                        collideConnected: true,
                    };
                }),
                areReadingsFinite: true,
                areDefinitionsValid: true,
                isUnknownTypeValid: false,
            },
        );
        world.destroy();
    });

    it('keeps a distance joint at its length', async () => {
        const world = await PhysicsWorld3d.create();
        world.setGravity(downwardGravity);
        const {ball, joint} = createJoinedPair(world, {
            type: JointType.Distance,
            length: 4,
        });
        stepWorld(world, 60);
        const position = ball.getPosition();

        assert.deepEquals(
            {
                distance: round(Math.hypot(position.x, position.y, position.z), {
                    digits: 2,
                }),
                length: round(joint.read().length, {
                    digits: 2,
                }),
                hasSwung: position.y < -1,
            },
            {
                distance: 4,
                length: 4,
                hasSwung: true,
            },
        );
        world.destroy();
    });

    it('drives a revolute motor at its updated speed', async () => {
        const world = await PhysicsWorld3d.create();
        const {ball, joint} = createJoinedPair(world, {
            type: JointType.Revolute,
            frameB: ballFrameAtAnchor,
            enableMotor: true,
            /** Box3D's default density is water's, so the ball weighs about 4,000 kg. */
            maxMotorTorque: 1_000_000,
            motorSpeed: 2,
        });
        stepWorld(world, 30);
        const firstSpeed = ball.getAngularVelocity().z;
        joint.update({
            motorSpeed: -1,
        });
        stepWorld(world, 30);

        assert.deepEquals(
            {
                firstSpeed: round(firstSpeed, {
                    digits: 1,
                }),
                secondSpeed: round(ball.getAngularVelocity().z, {
                    digits: 1,
                }),
                motorSpeed: joint.getDefinition().motorSpeed,
            },
            {
                firstSpeed: 2,
                secondSpeed: -1,
                motorSpeed: -1,
            },
        );
        world.destroy();
    });

    it('reports joints pulling harder than their thresholds', async () => {
        const world = await PhysicsWorld3d.create();
        world.setGravity(downwardGravity);
        const {joint} = createJoinedPair(world, {
            type: JointType.Weld,
            frameB: ballFrameAtAnchor,
            forceThreshold: 1,
        });
        const strainedSteps = stepWorld(world, 3).map((step) => step.strainedJoints);
        joint.update({
            forceThreshold: undefined,
        });
        const relaxedSteps = stepWorld(world, 3).map((step) => step.strainedJoints);

        assert.deepEquals(
            {
                strainedSteps,
                relaxedSteps,
            },
            {
                strainedSteps: createArray(3, () => {
                    return [
                        7,
                    ];
                }),
                relaxedSteps: createArray(3, () => []),
            },
        );
        world.destroy();
    });

    it('releases bodies from destroyed joints', async () => {
        const world = await PhysicsWorld3d.create();
        world.setGravity(downwardGravity);
        const {ball, joint} = createJoinedPair(world, {
            type: JointType.Weld,
            frameB: ballFrameAtAnchor,
        });
        stepWorld(world, 30);
        const heldY = ball.getPosition().y;
        world.destroyJoint(joint);
        world.destroyJoint(joint);
        stepWorld(world, 30);

        const other = createJoinedPair(world, {
            type: JointType.Weld,
        });
        world.destroyBody(other.ball);
        world.destroyJoint(other.joint);

        assert.deepEquals(
            {
                heldY:
                    round(heldY, {
                        digits: 1,
                    }) + 0,
                hasFallen: ball.getPosition().y < -1,
            },
            {
                heldY: 0,
                hasFallen: true,
            },
        );
        world.destroy();
    });
});
