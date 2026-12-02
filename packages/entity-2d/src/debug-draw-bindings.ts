import {flattenBindingValues, readWasmInt32s} from '@antha/entity-core';
import {assertWrap} from '@augment-vir/assert';
import {type Coords, createArray, filterObject} from '@augment-vir/common';
import {writeInputFloats} from './box2d-bindings.js';
import {type MainModule as Box2dModule} from './box2d/box2d.mjs';
import {type DebugDrawOptions2d, type DebugDrawing2d, debugDrawTemplate} from './debug-draw.js';

/**
 * Writes debug draw options where the next debug draw binding call reads them.
 *
 * @category Internal
 */
export function writeDebugDrawOptions(box2d: Box2dModule, options: Readonly<DebugDrawOptions2d>) {
    writeInputFloats(
        box2d,
        flattenBindingValues(debugDrawTemplate, {
            ...debugDrawTemplate,
            ...filterObject(options, (key, value) => value != undefined),
        }),
    );
}

/**
 * Reads the drawing a `drawWorld` or `drawReplay` binding call returned.
 *
 * @category Internal
 */
export function readDrawing(box2d: Box2dModule, pointer: number): DebugDrawing2d {
    const [
        start,
        count,
    ] = readWasmInt32s(box2d, pointer, 2);
    const values = box2d.HEAPF32.subarray(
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
            };
        },
    };
    const drawing: DebugDrawing2d = {
        polygons: [],
        solidPolygons: [],
        circles: [],
        solidCircles: [],
        solidCapsules: [],
        lines: [],
        transforms: [],
        points: [],
        strings: [],
        bounds: [],
    };
    for (let kind = values.next(); !kind.done; kind = values.next()) {
        drawingReaders[assertWrap.isEnumValue(kind.value, DrawKind)](reader, drawing);
    }
    return drawing;
}

/** The values of the `DrawKind` enum in bindings.c. */
enum DrawKind {
    Polygon,
    SolidPolygon,
    Circle,
    SolidCircle,
    SolidCapsule,
    Line,
    Transform,
    Point,
    String,
    Bounds,
}

/** Reads numbers in order out of a drawing. */
type DrawingReader = {
    next(): number;
    nextCoords(): Coords;
};

const drawingReaders: Record<
    DrawKind,
    (reader: Readonly<DrawingReader>, drawing: Readonly<DebugDrawing2d>) => void
> = {
    [DrawKind.Polygon](reader, drawing) {
        drawing.polygons.push({
            vertices: createArray(reader.next(), () => reader.nextCoords()),
            color: reader.next(),
        });
    },
    [DrawKind.SolidPolygon](reader, drawing) {
        drawing.solidPolygons.push({
            vertices: createArray(reader.next(), () => reader.nextCoords()),
            radius: reader.next(),
            color: reader.next(),
        });
    },
    [DrawKind.Circle](reader, drawing) {
        drawing.circles.push({
            center: reader.nextCoords(),
            radius: reader.next(),
            color: reader.next(),
        });
    },
    [DrawKind.SolidCircle](reader, drawing) {
        drawing.solidCircles.push({
            center: reader.nextCoords(),
            radius: reader.next(),
            rotation: reader.next(),
            color: reader.next(),
        });
    },
    [DrawKind.SolidCapsule](reader, drawing) {
        drawing.solidCapsules.push({
            start: reader.nextCoords(),
            end: reader.nextCoords(),
            radius: reader.next(),
            color: reader.next(),
        });
    },
    [DrawKind.Line](reader, drawing) {
        drawing.lines.push({
            start: reader.nextCoords(),
            end: reader.nextCoords(),
            color: reader.next(),
        });
    },
    [DrawKind.Transform](reader, drawing) {
        drawing.transforms.push({
            position: reader.nextCoords(),
            rotation: reader.next(),
        });
    },
    [DrawKind.Point](reader, drawing) {
        drawing.points.push({
            position: reader.nextCoords(),
            size: reader.next(),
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
    [DrawKind.Bounds](reader, drawing) {
        drawing.bounds.push({
            lower: reader.nextCoords(),
            upper: reader.nextCoords(),
            color: reader.next(),
        });
    },
};
