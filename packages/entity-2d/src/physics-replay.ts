import {
    type CollisionFilter,
    PhysicsReplayBase,
    readFilterBits,
    readWasmFloat32s,
    readWasmInt32s,
    writeWasmInputBytes,
} from '@antha/entity-core';
import {assertWrap} from '@augment-vir/assert';
import {type Coords, createArray, type PartialWithUndefined} from '@augment-vir/common';
import {type Transform2d} from './body-state.js';
import {loadBox2d} from './box2d-bindings.js';
import {type MainModule as Box2dModule} from './box2d/box2d.mjs';
import {readDrawing, writeDebugDrawOptions} from './debug-draw-bindings.js';
import {type DebugDrawOptions2d} from './debug-draw.js';
import {PhysicsWorld2d} from './physics-world.js';

/**
 * Which world query a recording saw. Values match Box2D's `b2ReplayQueryType`.
 *
 * @category Internal
 */
export enum ReplayQueryType2d {
    OverlapBounds,
    OverlapShape,
    CastRay,
    CastShape,
    CollideMover,
    CastRayClosest,
    CastMover,
}

/**
 * A world query made during one recorded frame, and what it found.
 *
 * @category Internal
 */
export type ReplayQuery2d = {
    type: ReplayQueryType2d;
    filter: CollisionFilter;
    /** For overlap queries, relative to `origin`. */
    bounds: {
        lower: Coords;
        upper: Coords;
    };
    origin: Coords;
    translation: Coords;
    hits: {
        /**
         * The hit body's place in the order the recording's bodies were created, matching
         * {@link PhysicsReplay2d.getBodies}. Undefined when the body no longer exists.
         */
        bodyIndex: number | undefined;
        point: Coords;
        normal: Coords;
        fraction: number;
    }[];
};

/** The int32 values `readReplayQuery` in bindings.c writes before each query's hits. */
const replayQueryLength = 14;

/** The int32 values `readReplayQuery` in bindings.c writes for each hit. */
const replayQueryHitLength = 6;

/** `sizeof(b2RecHeader)` in Box2D. */
const recordingHeaderLength = 32;

/**
 * Plays back a recording from {@link PhysicsWorld2d.stopRecording} in its own world, one step
 * (frame) at a time. Recordings don't save entity ids, so bodies are known by the order they were
 * created in.
 *
 * @category Main
 */
export class PhysicsReplay2d extends PhysicsReplayBase<Box2dModule> {
    /**
     * Loads the Box2D module matching the recording's `pixelsPerMeter`, because a replay changes
     * its module's length scale to the recording's.
     *
     * @throws Error if Box2D can't read the recording.
     */
    public static async create(recording: Uint8Array) {
        const lengthScale = readRecordingLengthScale(recording);
        if (lengthScale == undefined) {
            throw new Error(invalidRecordingMessage);
        }
        const box2d = await loadBox2d(lengthScale);
        writeWasmInputBytes(box2d, recording);
        const replay = box2d._createReplay(recording.byteLength);
        if (!replay) {
            throw new Error(invalidRecordingMessage);
        }
        return new PhysicsReplay2d(box2d, replay);
    }

    /**
     * Replays the whole recording in a new world and checks that every step matches what was
     * recorded. False for recordings Box2D can't read.
     */
    public static async replaysExactly(recording: Uint8Array) {
        const lengthScale = readRecordingLengthScale(recording);
        if (lengthScale == undefined) {
            return false;
        }
        const box2d = await loadBox2d(lengthScale);
        writeWasmInputBytes(box2d, recording);
        return !!box2d._validateRecording(recording.byteLength);
    }

    /** What the recording holds and the world settings it was recorded with. */
    public getInfo() {
        const replay = this.requireReplay();
        const [
            frameCount,
            stepSeconds,
            subStepCount,
            pixelsPerMeter,
            lowerX,
            lowerY,
            upperX,
            upperY,
        ] = readWasmFloat32s(this.wasm, this.wasm._readReplayInfo(replay), 8);
        return {
            frameCount,
            stepSeconds,
            subStepCount,
            pixelsPerMeter,
            /** Contains every body during the whole recording. */
            bounds: {
                lower: {
                    x: lowerX,
                    y: lowerY,
                },
                upper: {
                    x: upperX,
                    y: upperY,
                },
            },
        };
    }

    /**
     * Each recorded body, in the order they were created, or undefined for bodies destroyed by the
     * current frame.
     */
    public getBodies() {
        const replay = this.requireReplay();
        const pointer = this.wasm._readReplayBodies(replay);
        const [count] = readWasmFloat32s(this.wasm, pointer, 1);
        const values = readWasmFloat32s(
            this.wasm,
            pointer + Float32Array.BYTES_PER_ELEMENT,
            count * 4,
        );
        return createArray(count, (index): Transform2d | undefined => {
            const [
                exists,
                x,
                y,
                rotation,
            ] = assertWrap.isLengthExactly(values.slice(index * 4, index * 4 + 4), 4);
            return exists
                ? {
                      position: {
                          x,
                          y,
                      },
                      rotation,
                  }
                : undefined;
        });
    }

    /** The world queries made during the last replayed frame. */
    public getFrameQueries() {
        const replay = this.requireReplay();
        const [
            ,
            ,
            ,
            ,
            ,
            ,
            ,
            queryCount,
        ] = readWasmInt32s(this.wasm, this.wasm._readReplayStatus(replay), 8);
        return createArray(queryCount, (queryIndex): ReplayQuery2d => {
            const pointer = this.wasm._readReplayQuery(replay, queryIndex);
            const [
                type,
                categoryLow,
                categoryHigh,
                maskLow,
                maskHigh,
                ,
                ,
                ,
                ,
                ,
                ,
                ,
                ,
                hitCount,
            ] = readWasmInt32s(this.wasm, pointer, replayQueryLength);
            const [
                ,
                ,
                ,
                ,
                ,
                lowerX,
                lowerY,
                upperX,
                upperY,
                originX,
                originY,
                translationX,
                translationY,
            ] = readWasmFloat32s(this.wasm, pointer, replayQueryLength);
            const hitsPointer = pointer + replayQueryLength * Int32Array.BYTES_PER_ELEMENT;
            return {
                type: assertWrap.isEnumValue(type, ReplayQueryType2d),
                filter: {
                    category: readFilterBits({
                        low: categoryLow,
                        high: categoryHigh,
                    }),
                    mask: readFilterBits({
                        low: maskLow,
                        high: maskHigh,
                    }),
                },
                bounds: {
                    lower: {
                        x: lowerX,
                        y: lowerY,
                    },
                    upper: {
                        x: upperX,
                        y: upperY,
                    },
                },
                origin: {
                    x: originX,
                    y: originY,
                },
                translation: {
                    x: translationX,
                    y: translationY,
                },
                hits: createArray(hitCount, (hitIndex) => {
                    const hitPointer =
                        hitsPointer +
                        hitIndex * replayQueryHitLength * Int32Array.BYTES_PER_ELEMENT;
                    const [bodyIndex] = readWasmInt32s(this.wasm, hitPointer, 1);
                    const [
                        ,
                        pointX,
                        pointY,
                        normalX,
                        normalY,
                        fraction,
                    ] = readWasmFloat32s(this.wasm, hitPointer, replayQueryHitLength);
                    return {
                        bodyIndex: bodyIndex < 0 ? undefined : bodyIndex,
                        point: {
                            x: pointX,
                            y: pointY,
                        },
                        normal: {
                            x: normalX,
                            y: normalY,
                        },
                        fraction,
                    };
                }),
            };
        });
    }

    /**
     * Draws the replayed world, like {@link PhysicsWorld2d.drawDebug}, plus the last replayed
     * frame's queries when `drawFrameQueries` is set.
     */
    public drawDebug({
        drawFrameQueries,
        frameQueryIndex,
        ...options
    }: Readonly<
        DebugDrawOptions2d &
            PartialWithUndefined<{
                drawFrameQueries: boolean;
                /** Draws only this query from {@link PhysicsReplay2d.getFrameQueries}. */
                frameQueryIndex: number;
            }>
    >) {
        const replay = this.requireReplay();
        writeDebugDrawOptions(this.wasm, options);
        return readDrawing(
            this.wasm,
            this.wasm._drawReplay(replay, drawFrameQueries ? (frameQueryIndex ?? -1) : -2),
        );
    }
}

const invalidRecordingMessage = 'Invalid recording: it is not from PhysicsWorld2d.stopRecording.';

/** The `lengthScale` in a recording's header, unless the header is missing or invalid. */
function readRecordingLengthScale(recording: Uint8Array) {
    const lengthScale =
        recording.byteLength < recordingHeaderLength
            ? 0
            : new DataView(recording.buffer, recording.byteOffset).getFloat32(12, true);
    return lengthScale > 0 ? lengthScale : undefined;
}
