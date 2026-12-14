import {type PhysicsWorldModule} from '@antha/entity-core';
import {type Coords, type SelectFrom} from '@augment-vir/common';
import {type MainModule as Box2dModule} from './box2d/box2d.mjs';
import {type WorldHooks2d} from './world-settings.js';

/**
 * The Box2D WebAssembly module, plus the hooks its C bindings call back into.
 *
 * @category Internal
 */
export type LoadedBox2d = Box2dModule &
    SelectFrom<PhysicsWorldModule<WorldHooks2d>, {anthaWorldHooks: true}>;

/**
 * A box aligned with the axes.
 *
 * @category Internal
 */
export type Bounds2d = {
    lowerBound: Coords;
    upperBound: Coords;
};
