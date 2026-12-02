import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {ViewPlacement} from './view-placement.js';

describe(ViewPlacement.name, () => {
    it('places once and then skips while nothing changed', () => {
        const placement = new ViewPlacement();
        const view = {};
        const previous = {};
        const current = {};

        assert.deepEquals(
            [
                placement.recordPlacement({
                    view,
                    previous,
                    current,
                    progress: 0.5,
                }),
                placement.recordPlacement({
                    view,
                    previous,
                    current,
                    progress: 0.5,
                }),
                placement.recordPlacement({
                    view,
                    previous,
                    current,
                    progress: 0.75,
                }),
                placement.recordPlacement({
                    view,
                    previous,
                    current: {},
                    progress: 0.75,
                }),
            ],
            [
                true,
                false,
                true,
                true,
            ],
        );
    });

    it('ignores progress for bodies at rest', () => {
        const placement = new ViewPlacement();
        const view = {};
        const transform = {};

        assert.deepEquals(
            [
                placement.recordPlacement({
                    view,
                    previous: transform,
                    current: transform,
                    progress: 0.1,
                }),
                placement.recordPlacement({
                    view,
                    previous: transform,
                    current: transform,
                    progress: 0.9,
                }),
            ],
            [
                true,
                false,
            ],
        );
    });

    it('places a replaced view even while the body is at rest', () => {
        const placement = new ViewPlacement();
        const transform = {};

        assert.deepEquals(
            [
                placement.recordPlacement({
                    view: {},
                    previous: transform,
                    current: transform,
                    progress: 0.5,
                }),
                placement.recordPlacement({
                    view: {},
                    previous: transform,
                    current: transform,
                    progress: 0.5,
                }),
            ],
            [
                true,
                true,
            ],
        );
    });
});
