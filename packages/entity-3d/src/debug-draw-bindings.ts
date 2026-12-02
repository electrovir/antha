import {flattenBindingValues, readWasmInt32s} from '@antha/entity-core';
import {assertWrap} from '@augment-vir/assert';
import {type Coords3d, createArray, filterObject} from '@augment-vir/common';
import {type Transform3d} from './body-state.js';
import {allBits, writeInput} from './box3d-bindings.js';
import {type MainModule as Box3dModule} from './box3d/box3d.mjs';
import {type DebugDrawOptions3d, type DebugDrawing3d, debugDrawTemplate} from './debug-draw.js';

/**
 * Writes the drawing options and returns the collision mask to draw.
 *
 * @category Internal
 */
export function writeDebugDrawOptions(
    box3d: Box3dModule,
    {mask, ...options}: Readonly<DebugDrawOptions3d>,
) {
    writeInput(box3d, {
        floats: flattenBindingValues(debugDrawTemplate, {
            ...debugDrawTemplate,
            ...filterObject(options, (key, value) => value != undefined),
        }),
    });
    return mask ?? allBits;
}

/**
 * Reads the drawing a `drawWorld` or `drawReplay` binding call returned.
 *
 * @category Internal
 */
export function readDrawing(box3d: Box3dModule, pointer: number): DebugDrawing3d {
    const [
        start,
        count,
    ] = readWasmInt32s(box3d, pointer, 2);
    const values = box3d.HEAPF32.subarray(
        start / Float32Array.BYTES_PER_ELEMENT,
        start / Float32Array.BYTES_PER_ELEMENT + count,
    ).values();
    const reader: DrawingReader = {
        next() {
            return assertWrap.isDefined(values.next().value);
        },
        nextCoords() {
            return {
                x: reader.next(),
                y: reader.next(),
                z: reader.next(),
            };
        },
        nextTransform() {
            return {
                position: reader.nextCoords(),
                rotation: {
                    x: reader.next(),
                    y: reader.next(),
                    z: reader.next(),
                    w: reader.next(),
                },
            };
        },
    };
    const drawing: DebugDrawing3d = {
        shapes: [],
        segments: [],
        transforms: [],
        points: [],
        spheres: [],
        capsules: [],
        bounds: [],
        boxes: [],
        strings: [],
    };
    for (let kind = values.next(); !kind.done; kind = values.next()) {
        drawingReaders[assertWrap.isEnumValue(kind.value, DrawKind)](reader, drawing);
    }
    return drawing;
}

/** The values of the `DrawKind` enum in bindings.c. */
enum DrawKind {
    Shape,
    Segment,
    Transform,
    Point,
    Sphere,
    Capsule,
    Bounds,
    Box,
    String,
}

/** Reads numbers in order out of a drawing. */
type DrawingReader = {
    next(): number;
    nextCoords(): Coords3d;
    nextTransform(): Transform3d;
};

const drawingReaders: Record<
    DrawKind,
    (reader: Readonly<DrawingReader>, drawing: Readonly<DebugDrawing3d>) => void
> = {
    [DrawKind.Shape](reader, drawing) {
        drawing.shapes.push({
            owner: reader.next(),
            transform: reader.nextTransform(),
            color: reader.next(),
            material: reader.next(),
            spheres: createArray(reader.next(), () => {
                return {
                    center: reader.nextCoords(),
                    radius: reader.next(),
                };
            }),
            capsules: createArray(reader.next(), () => {
                return {
                    start: reader.nextCoords(),
                    end: reader.nextCoords(),
                    radius: reader.next(),
                };
            }),
            triangles: createArray(reader.next(), () => {
                return [
                    reader.nextCoords(),
                    reader.nextCoords(),
                    reader.nextCoords(),
                ];
            }),
        });
    },
    [DrawKind.Segment](reader, drawing) {
        drawing.segments.push({
            start: reader.nextCoords(),
            end: reader.nextCoords(),
            color: reader.next(),
        });
    },
    [DrawKind.Transform](reader, drawing) {
        drawing.transforms.push(reader.nextTransform());
    },
    [DrawKind.Point](reader, drawing) {
        drawing.points.push({
            position: reader.nextCoords(),
            size: reader.next(),
            color: reader.next(),
        });
    },
    [DrawKind.Sphere](reader, drawing) {
        drawing.spheres.push({
            center: reader.nextCoords(),
            radius: reader.next(),
            color: reader.next(),
            alpha: reader.next(),
        });
    },
    [DrawKind.Capsule](reader, drawing) {
        drawing.capsules.push({
            start: reader.nextCoords(),
            end: reader.nextCoords(),
            radius: reader.next(),
            color: reader.next(),
            alpha: reader.next(),
        });
    },
    [DrawKind.Bounds](reader, drawing) {
        drawing.bounds.push({
            lower: reader.nextCoords(),
            upper: reader.nextCoords(),
            color: reader.next(),
        });
    },
    [DrawKind.Box](reader, drawing) {
        drawing.boxes.push({
            extents: reader.nextCoords(),
            transform: reader.nextTransform(),
            color: reader.next(),
        });
    },
    [DrawKind.String](reader, drawing) {
        const position = reader.nextCoords();
        const color = reader.next();
        drawing.strings.push({
            position,
            text: String.fromCodePoint(...createArray(reader.next(), () => reader.next())),
            color,
        });
    },
};
