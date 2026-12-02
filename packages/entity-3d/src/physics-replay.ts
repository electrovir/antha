import {
    type CollisionFilter,
    PhysicsReplayBase,
    readFilterBits,
    readWasmFloat32s,
    readWasmInt32s,
    writeWasmInputBytes,
} from '@antha/entity-core';
import {assertWrap} from '@augment-vir/assert';
import {type Coords3d, createArray, type PartialWithUndefined} from '@augment-vir/common';
import {type Transform3d} from './body-state.js';
import {box3dModule} from './box3d-bindings.js';
import {type MainModule as Box3dModule} from './box3d/box3d.mjs';
import {readDrawing, writeDebugDrawOptions} from './debug-draw-bindings.js';
import {type DebugDrawOptions3d} from './debug-draw.js';
import {PhysicsWorld3d} from './physics-world.js';

/**
 * Which world query a recording saw. Values match Box3D's `b3RecQueryType`.
 *
 * @category Internal
 */
export enum ReplayQueryType3d {
    OverlapBounds,
    OverlapShape,
    CastRay,
    CastShape,
    CastRayClosest,
    CastMover,
    CollideMover,
}

/**
 * A world query made during one recorded frame, and what it found.
 *
 * @category Internal
 */
export type ReplayQuery3d = {
    type: ReplayQueryType3d;
    filter: CollisionFilter;
    /** In world space, and swept along the whole cast for casts. */
    bounds: {
        lower: Coords3d;
        upper: Coords3d;
    };
    origin: Coords3d;
    translation: Coords3d;
    hits: {
        /**
         * The hit body's place in the order the recording's bodies were created, matching
         * {@link PhysicsReplay3d.getBodies}. Undefined when the body no longer exists.
         */
        bodyIndex: number | undefined;
        point: Coords3d;
        normal: Coords3d;
        fraction: number;
    }[];
};

/** The int32 values `readReplayQuery` in bindings.c writes before each query's hits. */
const replayQueryLength = 18;

/** The int32 values `readReplayQuery` in bindings.c writes for each hit. */
const replayQueryHitLength = 8;

/**
 * Plays back a recording from {@link PhysicsWorld3d.stopRecording} in its own world, one step
 * (frame) at a time. Recordings don't save entity ids, so bodies are known by the order they were
 * created in.
 *
 * @category Main
 */
export class PhysicsReplay3d extends PhysicsReplayBase<Box3dModule> {
    /** @throws Error if Box3D can't read the recording. */
    public static async create(recording: Uint8Array) {
        const box3d = await box3dModule;
        writeWasmInputBytes(box3d, recording);
        const replay = box3d._createReplay(recording.byteLength);
        if (!replay) {
            throw new Error(invalidRecordingMessage);
        }
        return new PhysicsReplay3d(box3d, replay);
    }

    /**
     * Replays the whole recording in a new world and checks that every step matches what was
     * recorded. False for recordings Box3D can't read.
     */
    public static async replaysExactly(recording: Uint8Array) {
        const box3d = await box3dModule;
        writeWasmInputBytes(box3d, recording);
        return !!box3d._validateRecording(recording.byteLength);
    }

    /** What the recording holds and the world settings it was recorded with. */
    public getInfo() {
        const [
            frameCount,
            stepSeconds,
            subStepCount,
            lowerX,
            lowerY,
            lowerZ,
            upperX,
            upperY,
            upperZ,
        ] = readWasmFloat32s(this.wasm, this.wasm._readReplayInfo(this.requireReplay()), 9);
        return {
            frameCount,
            stepSeconds,
            subStepCount,
            /** Contains every body during the whole recording. */
            bounds: {
                lower: {
                    x: lowerX,
                    y: lowerY,
                    z: lowerZ,
                },
                upper: {
                    x: upperX,
                    y: upperY,
                    z: upperZ,
                },
            },
        };
    }

    /**
     * Each recorded body, in the order they were created, or undefined for bodies destroyed by the
     * current frame.
     */
    public getBodies() {
        const pointer = this.wasm._readReplayBodies(this.requireReplay());
        const [count] = readWasmFloat32s(this.wasm, pointer, 1);
        const values = readWasmFloat32s(
            this.wasm,
            pointer + Float32Array.BYTES_PER_ELEMENT,
            count * 8,
        );
        return createArray(count, (index): Transform3d | undefined => {
            const [
                exists,
                x,
                y,
                z,
                rotationX,
                rotationY,
                rotationZ,
                rotationW,
            ] = assertWrap.isLengthExactly(values.slice(index * 8, index * 8 + 8), 8);
            return exists
                ? {
                      position: {
                          x,
                          y,
                          z,
                      },
                      rotation: {
                          x: rotationX,
                          y: rotationY,
                          z: rotationZ,
                          w: rotationW,
                      },
                  }
                : undefined;
        });
    }

    /**
     * The world queries made before the last replayed frame's step. Queries made after the
     * recording's last step only appear once {@link PhysicsReplayBase.stepFrame} returns false.
     */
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
        return createArray(queryCount, (queryIndex): ReplayQuery3d => {
            const pointer = this.wasm._readReplayQuery(replay, queryIndex);
            const [
                type,
                categoryLow,
                categoryHigh,
                maskLow,
                maskHigh,
            ] = readWasmInt32s(this.wasm, pointer, 5);
            const [
                lowerX,
                lowerY,
                lowerZ,
                upperX,
                upperY,
                upperZ,
                originX,
                originY,
                originZ,
                translationX,
                translationY,
                translationZ,
            ] = readWasmFloat32s(this.wasm, pointer + 5 * Float32Array.BYTES_PER_ELEMENT, 12);
            const [hitCount] = readWasmInt32s(
                this.wasm,
                pointer + (replayQueryLength - 1) * Int32Array.BYTES_PER_ELEMENT,
                1,
            );
            const hitsPointer = pointer + replayQueryLength * Int32Array.BYTES_PER_ELEMENT;
            return {
                type: assertWrap.isEnumValue(type, ReplayQueryType3d),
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
                        z: lowerZ,
                    },
                    upper: {
                        x: upperX,
                        y: upperY,
                        z: upperZ,
                    },
                },
                origin: {
                    x: originX,
                    y: originY,
                    z: originZ,
                },
                translation: {
                    x: translationX,
                    y: translationY,
                    z: translationZ,
                },
                hits: createArray(hitCount, (hitIndex) => {
                    const hitPointer =
                        hitsPointer +
                        hitIndex * replayQueryHitLength * Int32Array.BYTES_PER_ELEMENT;
                    const [bodyIndex] = readWasmInt32s(this.wasm, hitPointer, 1);
                    const [
                        pointX,
                        pointY,
                        pointZ,
                        normalX,
                        normalY,
                        normalZ,
                        fraction,
                    ] = readWasmFloat32s(this.wasm, hitPointer + Int32Array.BYTES_PER_ELEMENT, 7);
                    return {
                        bodyIndex: bodyIndex < 0 ? undefined : bodyIndex,
                        point: {
                            x: pointX,
                            y: pointY,
                            z: pointZ,
                        },
                        normal: {
                            x: normalX,
                            y: normalY,
                            z: normalZ,
                        },
                        fraction,
                    };
                }),
            };
        });
    }

    /**
     * Draws the replayed world, like {@link PhysicsWorld3d.drawDebug}, plus the last replayed
     * frame's queries when `drawFrameQueries` is set. Shape owners are body indexes from
     * {@link PhysicsReplay3d.getBodies}, or -1 for shapes not on a recorded body.
     */
    public drawDebug({
        drawFrameQueries,
        frameQueryIndex,
        highlightedFrameQueryIndex,
        ...options
    }: Readonly<
        DebugDrawOptions3d &
            PartialWithUndefined<{
                drawFrameQueries: boolean;
                /** Draws only this query from {@link PhysicsReplay3d.getFrameQueries}. */
                frameQueryIndex: number;
                /** Draws this query from {@link PhysicsReplay3d.getFrameQueries} highlighted. */
                highlightedFrameQueryIndex: number;
            }>
    >) {
        const replay = this.requireReplay();
        const mask = writeDebugDrawOptions(this.wasm, options);
        return readDrawing(
            this.wasm,
            this.wasm._drawReplay(
                replay,
                mask,
                drawFrameQueries ? (frameQueryIndex ?? -1) : -2,
                highlightedFrameQueryIndex ?? -1,
            ),
        );
    }
}

const invalidRecordingMessage = 'Invalid recording: it is not from PhysicsWorld3d.stopRecording.';
