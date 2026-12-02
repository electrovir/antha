import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {AnimationFrameScheduler} from './animation-frame-scheduler.js';

describe(AnimationFrameScheduler.name, () => {
    it('runs the callback once for repeated schedules', async () => {
        const calls: number[] = [];
        const scheduler = new AnimationFrameScheduler(() => {
            calls.push(1);
        });

        scheduler.schedule();
        scheduler.schedule();
        await new Promise((resolve) => {
            globalThis.requestAnimationFrame(() => resolve(undefined));
        });
        scheduler.schedule();
        await new Promise((resolve) => {
            globalThis.requestAnimationFrame(() => resolve(undefined));
        });

        assert.isLengthExactly(calls, 2);
    });

    it('does not run a canceled frame', async () => {
        const calls: number[] = [];
        const scheduler = new AnimationFrameScheduler(() => {
            calls.push(1);
        });

        scheduler.schedule();
        scheduler.cancel();
        scheduler.cancel();
        await new Promise((resolve) => {
            globalThis.requestAnimationFrame(() => resolve(undefined));
        });

        assert.isLengthExactly(calls, 0);
    });
});
