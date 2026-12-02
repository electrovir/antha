import {assert} from '@augment-vir/assert';
import {createArray, getObjectTypedValues, round} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {checkValidShape} from 'object-shape-tester';
import {EntityJoint2d, type JointDefinition2d} from './entity-joint.js';
import {JointType} from './joint-settings.js';
import {PhysicsWorld2d} from './physics-world.js';
import {ballFrameAtAnchor, createJoinedPair, stepWorld} from './physics-world.mock.js';

describe(EntityJoint2d.name, () => {
    it('creates, updates, and reads every joint type', async () => {
        const world = await PhysicsWorld2d.create();
        const definitions: Record<JointType, JointDefinition2d> = {
            [JointType.Distance]: {
                type: JointType.Distance,
                length: 4,
            },
            [JointType.Filter]: {
                type: JointType.Filter,
            },
            [JointType.Motor]: {
                type: JointType.Motor,
                maxVelocityForce: 10,
            },
            [JointType.Mover]: {
                type: JointType.Mover,
                linearVelocity: {
                    x: 1,
                    y: 0,
                },
                maxVelocityForce: {
                    x: 10,
                    y: 10,
                },
            },
            [JointType.Pogo]: {
                type: JointType.Pogo,
                normal: {
                    x: 1,
                    y: 0,
                },
                restLength: 4,
                hertz: 5,
                dampingRatio: 1,
                maxCompressionForce: 100,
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
            [JointType.Weld]: {
                type: JointType.Weld,
                frameB: ballFrameAtAnchor,
                linearHertz: 5,
            },
            [JointType.Wheel]: {
                type: JointType.Wheel,
                enableMotor: true,
                maxMotorTorque: 10,
                motorSpeed: 1,
            },
        };
        const joints = getObjectTypedValues(definitions).map((definition) => {
            return createJoinedPair<JointDefinition2d>(world, definition).joint;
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
        const world = await PhysicsWorld2d.create();
        world.setGravity({
            x: 0,
            y: 10,
        });
        const {ball, joint} = createJoinedPair(world, {
            type: JointType.Distance,
            length: 4,
        });
        stepWorld(world, 60);
        const position = ball.getPosition();

        assert.deepEquals(
            {
                distance: round(Math.hypot(position.x, position.y), {
                    digits: 2,
                }),
                length: round(joint.read().length, {
                    digits: 2,
                }),
                hasSwung: position.y > 1,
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
        const world = await PhysicsWorld2d.create();
        const {ball, joint} = createJoinedPair(world, {
            type: JointType.Revolute,
            frameB: ballFrameAtAnchor,
            enableMotor: true,
            maxMotorTorque: 1000,
            motorSpeed: 2,
        });
        stepWorld(world, 30);
        const firstSpeed = joint.read().speed;
        joint.update({
            motorSpeed: -1,
        });
        stepWorld(world, 30);

        assert.deepEquals(
            {
                firstSpeed: round(firstSpeed, {
                    digits: 1,
                }),
                secondSpeed: round(joint.read().speed, {
                    digits: 1,
                }),
                angularVelocity: round(ball.getAngularVelocity(), {
                    digits: 1,
                }),
                motorSpeed: joint.getDefinition().motorSpeed,
            },
            {
                firstSpeed: 2,
                secondSpeed: -1,
                angularVelocity: -1,
                motorSpeed: -1,
            },
        );
        world.destroy();
    });

    it('reports joints pulling harder than their thresholds', async () => {
        const world = await PhysicsWorld2d.create();
        world.setGravity({
            x: 0,
            y: 10,
        });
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
        const world = await PhysicsWorld2d.create();
        world.setGravity({
            x: 0,
            y: 10,
        });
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
                heldY: round(heldY, {
                    digits: 1,
                }),
                hasFallen: ball.getPosition().y > 1,
            },
            {
                heldY: 0,
                hasFallen: true,
            },
        );
        world.destroy();
    });
});
