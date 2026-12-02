/**
 * Runs a callback on the next animation frame, at most once per frame. Browsers stop animation
 * frames in hidden pages, so work scheduled here pauses with the page while timers keep running.
 *
 * @category Internal
 */
export class AnimationFrameScheduler {
    protected frameId: number | undefined;

    constructor(
        /** Runs once on each scheduled frame. */
        protected readonly callback: () => void,
    ) {}

    /** Does nothing if a frame is already scheduled. */
    public schedule() {
        this.frameId ??= globalThis.requestAnimationFrame(() => {
            this.frameId = undefined;
            this.callback();
        });
    }

    /** Drops the scheduled frame, if there is one. */
    public cancel() {
        if (this.frameId != undefined) {
            globalThis.cancelAnimationFrame(this.frameId);
            this.frameId = undefined;
        }
    }
}
