import {type PhysicsWorldModule} from '@antha/entity-core';
import {type Coords3d, type SelectFrom} from '@augment-vir/common';
import {type MainModule as Box3dModule} from './box3d/box3d.mjs';
import {type WorldHooks3d} from './world-settings.js';

/**
 * The Box3D WebAssembly module, plus the hooks its C bindings call back into.
 *
 * @category Internal
 */
export type LoadedBox3d = Box3dModule &
    SelectFrom<PhysicsWorldModule<WorldHooks3d>, {anthaWorldHooks: true}>;

/**
 * A box aligned with the axes.
 *
 * @category Internal
 */
export type Bounds3d = {
    lowerBound: Coords3d;
    upperBound: Coords3d;
};
