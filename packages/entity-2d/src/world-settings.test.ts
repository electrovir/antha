import {assert} from '@augment-vir/assert';
import {round, selectFrom} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {PhysicsWorld2d} from './physics-world.js';
import {ballDefinition, roundCoords, stepWorld, touchingFilter} from './physics-world.mock.js';

describe('world settings', () => {
    it('changes world settings and keeps them through resets', async () => {
        const world = await PhysicsWorld2d.create({
            pixelsPerMeter: 10,
        });
        const defaults = world.getSettings();
        world.setSettings({
            maximumLinearSpeed: 20,
            isSleepDisabled: true,
        });
        world.reset();
        const body = world.createBody({
            definition: ballDefinition,
            filter: touchingFilter,
            entityId: 1,
            bodyState: {
                velocity: {
                    x: 100,
                    y: 0,
                },
            },
        });
        world.step(1 / 60);
        const cappedVelocity = roundCoords(body.getVelocity());
        body.setVelocity({
            x: 0,
            y: 0,
        });
        stepWorld(world, 120);

        assert.deepEquals(
            {
                defaults: {
                    ...defaults,
                    contactRecycleDistance: round(defaults.contactRecycleDistance, {
                        digits: 3,
                    }),
                },
                afterReset: selectFrom(world.getSettings(), {
                    maximumLinearSpeed: true,
                    isSleepDisabled: true,
                    contactHertz: true,
                }),
                cappedVelocity,
                isAwake: body.isAwake(),
                invalid: [
                    {
                        contactHertz: -1,
                    },
                    {
                        contactSpeed: Number.NaN,
                    },
                    {
                        maximumLinearSpeed: 0,
                    },
                    {
                        restitutionIterations: 1.5,
                    },
                    {
                        restitutionIterations: 64,
                    },
                ].map((settings) => {
                    try {
                        world.setSettings(settings);
                        return undefined;
                    } catch (error) {
                        return (error as Error).message;
                    }
                }),
                afterInvalid: world.getSettings().contactHertz,
            },
            {
                defaults: {
                    restitutionThreshold: 10,
                    restitutionIterations: 2,
                    enableRestitutionPropagation: false,
                    contactHertz: 30,
                    contactDampingRatio: 10,
                    contactSpeed: 30,
                    maximumLinearSpeed: 4000,
                    contactRecycleDistance: 0.5,
                    isSleepDisabled: false,
                    isContinuousDisabled: false,
                    isWarmStartingDisabled: false,
                },
                afterReset: {
                    maximumLinearSpeed: 20,
                    isSleepDisabled: true,
                    contactHertz: 30,
                },
                cappedVelocity: {
                    x: 20,
                    y: 0,
                },
                isAwake: true,
                invalid: [
                    'World setting contactHertz must be a finite number of 0 or more, got -1.',
                    'World setting contactSpeed must be a finite number of 0 or more, got NaN.',
                    'World setting maximumLinearSpeed must be more than 0.',
                    'World setting restitutionIterations must be a whole number up to 63, got 1.5.',
                    'World setting restitutionIterations must be a whole number up to 63, got 64.',
                ],
                afterInvalid: 30,
            },
        );
        world.destroy();
    });
});
