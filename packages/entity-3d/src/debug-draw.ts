// cspell:word rrggbb
import {type Coords3d, type PartialWithUndefined} from '@augment-vir/common';
import {type Transform3d} from './body-state.js';
import {type PhysicsReplay3d} from './physics-replay.js';
import {PhysicsWorld3d} from './physics-world.js';

/** The largest 32-bit float, which Box3D's default drawing bounds reach to. */
const maxFloat32 = 3.4028234663852886e38;

/**
 * The default debug drawing options, in the order the bindings read them.
 *
 * @category Internal
 */
export const debugDrawTemplate = {
    /** Only things overlapping these bounds are drawn. Everything is drawn by default. */
    bounds: {
        lower: {
            x: -maxFloat32,
            y: -maxFloat32,
            z: -maxFloat32,
        },
        upper: {
            x: maxFloat32,
            y: maxFloat32,
            z: maxFloat32,
        },
    },
    /** Scales the length of drawn contact and friction forces. */
    forceScale: 1,
    /** Scales the size of drawn joints. */
    jointScale: 1,
    drawShapes: false,
    drawJoints: false,
    /** Draws joint details, such as limits and anchor frames. */
    drawJointExtras: false,
    /** Draws each shape's bounding box. */
    drawBounds: false,
    /** Draws each dynamic body's center of mass. */
    drawMass: false,
    drawBodyNames: false,
    drawContacts: false,
    /** Colors contacts and joints by the solver batch (graph color) they are solved in. */
    drawGraphColors: false,
    /** Labels contact points with their feature ids. */
    drawContactFeatures: false,
    drawContactNormals: false,
    drawContactForces: false,
    drawFrictionForces: false,
    /** Draws the bounding box of each island of touching bodies. */
    drawIslands: false,
    /** Draws contact points on the first shape of each contact instead of the second. */
    drawAnchorA: false,
};

/**
 * What {@link PhysicsWorld3d.drawDebug} draws. Nothing is drawn unless enabled.
 *
 * @category Internal
 */
export type DebugDrawOptions3d = PartialWithUndefined<
    typeof debugDrawTemplate & {
        /** Only draws shapes in one of these collision categories. */
        mask: bigint;
    }
>;

/**
 * A shape as Box3D's debug drawing draws it, broken into spheres, capsules, and triangles. Points
 * are in the frame of the shape's body, so place them with `transform`.
 *
 * @category Internal
 */
export type DebugShape3d = {
    /**
     * The shape's entity id. In {@link PhysicsReplay3d.drawDebug}, its body's place in
     * {@link PhysicsReplay3d.getBodies} instead.
     */
    owner: number;
    transform: Transform3d;
    color: number;
    /** Box3D's `b3DebugMaterial`: how shiny to draw the shape. */
    material: number;
    spheres: {
        center: Coords3d;
        radius: number;
    }[];
    capsules: {
        start: Coords3d;
        end: Coords3d;
        radius: number;
    }[];
    /** Wound counterclockwise when seen from outside. */
    triangles: [
        Coords3d,
        Coords3d,
        Coords3d,
    ][];
};

/**
 * Everything Box3D's debug drawing drew, in world space. Colors are `0xRRGGBB`, and `alpha` is from
 * 0 (clear) to 1.
 *
 * @category Internal
 */
export type DebugDrawing3d = {
    shapes: DebugShape3d[];
    segments: {
        start: Coords3d;
        end: Coords3d;
        color: number;
    }[];
    /** Body and joint frames, drawn at a length of your choosing. */
    transforms: Transform3d[];
    points: {
        position: Coords3d;
        /** In pixels, not meters. */
        size: number;
        color: number;
    }[];
    spheres: {
        center: Coords3d;
        radius: number;
        color: number;
        alpha: number;
    }[];
    capsules: {
        start: Coords3d;
        end: Coords3d;
        radius: number;
        color: number;
        alpha: number;
    }[];
    bounds: {
        lower: Coords3d;
        upper: Coords3d;
        color: number;
    }[];
    /** Boxes reaching `extents` from their center along each axis of `transform`. */
    boxes: {
        extents: Coords3d;
        transform: Transform3d;
        color: number;
    }[];
    strings: {
        position: Coords3d;
        text: string;
        color: number;
    }[];
};
