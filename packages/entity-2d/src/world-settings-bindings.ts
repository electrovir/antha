import {check} from '@augment-vir/assert';
import {getObjectTypedEntries} from '@augment-vir/common';
import {type WorldSettings2d} from './world-settings.js';

/**
 * Throws for world settings Box2D would reject or crash on.
 *
 * @category Internal
 * @throws Error describing the first invalid setting.
 */
export function assertValidWorldSettings(settings: Readonly<WorldSettings2d>) {
    getObjectTypedEntries(settings).forEach(
        ([
            key,
            value,
        ]) => {
            if (!check.isBoolean(value) && !(Number.isFinite(value) && value >= 0)) {
                throw new Error(
                    `World setting ${key} must be a finite number of 0 or more, got ${value}.`,
                );
            }
        },
    );
    if (settings.maximumLinearSpeed === 0) {
        throw new Error('World setting maximumLinearSpeed must be more than 0.');
    } else if (
        !Number.isInteger(settings.restitutionIterations) ||
        settings.restitutionIterations > 63
    ) {
        throw new Error(
            `World setting restitutionIterations must be a whole number up to 63, got ${settings.restitutionIterations}.`,
        );
    }
}

/**
 * How many sub-steps Box2D runs within each world step.
 *
 * @category Internal
 */
export const subStepCount = 4;

/**
 * Box2D's `B2_GRAPH_COLOR_COUNT`.
 *
 * @category Internal
 */
export const graphColorCount = 24;
