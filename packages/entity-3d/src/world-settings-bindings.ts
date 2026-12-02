import {check} from '@augment-vir/assert';
import {getObjectTypedEntries} from '@augment-vir/common';
import {type WorldSettings3d} from './world-settings.js';

/**
 * How many sub-steps Box3D runs within each world step.
 *
 * @category Internal
 */
export const subStepCount = 4;

/**
 * Box3D's `B3_GRAPH_COLOR_COUNT`.
 *
 * @category Internal
 */
export const graphColorCount = 24;

/**
 * Box3D's `B3_CONTACT_MANIFOLD_COUNT_BUCKETS`.
 *
 * @category Internal
 */
export const manifoldCountBuckets = 8;

/**
 * Throws for world settings Box3D would reject or crash on.
 *
 * @category Internal
 * @throws Error describing the first invalid setting.
 */
export function assertValidWorldSettings(settings: Readonly<WorldSettings3d>) {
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
    }
}
