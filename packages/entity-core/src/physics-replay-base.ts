import {readWasmInt32s, type WasmMemoryModule} from './wasm-memory.js';

/**
 * The replay functions of a physics module that are the same in every dimension.
 *
 * @category Internal
 */
export type PhysicsReplayModule = WasmMemoryModule & {
    /** Advances the replay one frame and returns nonzero when it stepped. */
    _stepReplayFrame(replay: number): number;
    /** Rewinds the replay to its first frame. */
    _restartReplay(replay: number): void;
    /** Jumps the replay to a frame. */
    _seekReplayFrame(replay: number, frame: number): void;
    /** Returns a pointer to the replay's frame and keyframe status values. */
    _readReplayStatus(replay: number): number;
    /** Sets how much memory the replay may spend on keyframes and how far apart they are. */
    _setReplayKeyframePolicy(replay: number, budgetBytes: number, minInterval: number): void;
    /** Frees the replay. */
    _destroyReplay(replay: number): void;
};

/**
 * The part of a physics replay that does not depend on the number of dimensions: playback control
 * and lifetime.
 *
 * @category Internal
 */
export abstract class PhysicsReplayBase<Module extends PhysicsReplayModule> {
    protected replay: number | undefined;

    protected constructor(
        protected readonly wasm: Module,
        replay: number,
    ) {
        this.replay = replay;
    }

    /** @throws Error if the replay was destroyed. */
    protected requireReplay() {
        if (this.replay == undefined) {
            throw new Error('The physics replay has been destroyed.');
        }
        return this.replay;
    }

    /** Replays the next frame. Returns false, replaying nothing, once at the end. */
    public stepFrame() {
        return !!this.wasm._stepReplayFrame(this.requireReplay());
    }

    /** Goes back to before the first frame. */
    public restart() {
        this.wasm._restartReplay(this.requireReplay());
    }

    /**
     * Jumps to just after `frame` was replayed, starting from the closest saved keyframe before it.
     * Frame 0 is before the first frame.
     */
    public seekFrame(frame: number) {
        this.wasm._seekReplayFrame(this.requireReplay(), frame);
    }

    /** Where playback is and how keyframes are being saved. */
    public getStatus() {
        const [
            frame,
            isAtEnd,
            divergedFrame,
            keyframeBudgetBytes,
            keyframeMinInterval,
            keyframeInterval,
            keyframeBytes,
        ] = readWasmInt32s(this.wasm, this.wasm._readReplayStatus(this.requireReplay()), 7);
        return {
            /** How many frames have been replayed. */
            frame,
            isAtEnd: !!isAtEnd,
            /** The first frame that didn't match the recording, if any. */
            divergedFrame: divergedFrame < 0 ? undefined : divergedFrame,
            /** See {@link PhysicsReplayBase.setKeyframePolicy}. */
            keyframeBudgetBytes,
            keyframeMinInterval,
            /** How many frames apart keyframes are currently saved. */
            keyframeInterval,
            /** Memory the saved keyframes use. */
            keyframeBytes,
        };
    }

    /**
     * Seeking replays from the closest keyframe, a saved copy of the world. Keyframes are saved at
     * least `minInterval` frames apart, spreading further apart to keep their memory under
     * `budgetBytes`.
     */
    public setKeyframePolicy({
        budgetBytes,
        minInterval,
    }: Readonly<{
        budgetBytes: number;
        minInterval: number;
    }>) {
        this.wasm._setReplayKeyframePolicy(this.requireReplay(), budgetBytes, minInterval);
    }

    /** Releases the replay's world. Every later call throws. */
    public destroy() {
        if (this.replay != undefined) {
            this.wasm._destroyReplay(this.replay);
        }
        this.replay = undefined;
    }
}
