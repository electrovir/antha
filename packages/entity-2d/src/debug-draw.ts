// cspell:word rrggbb
import {type Coords, type PartialWithUndefined} from '@augment-vir/common';
import {type Transform2d} from './body-state.js';
import {PhysicsWorld2d} from './physics-world.js';

/** The largest 32-bit float, which Box2D's default drawing bounds reach to. */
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
        },
        upper: {
            x: maxFloat32,
            y: maxFloat32,
        },
    },
    /** Scales the length of drawn contact and friction forces. */
    forceScale: 1,
    /** Scales the size of drawn joints. */
    jointScale: 1,
    drawContacts: false,
    /** Draws contact points on the first shape of each contact instead of the second. */
    drawAnchorA: false,
    drawShapes: false,
    drawChainNormals: false,
    drawJoints: false,
    /** Draws joint details, such as limits and anchor frames. */
    drawJointExtras: false,
    /** Draws each shape's bounding box. */
    drawBounds: false,
    /** Draws each dynamic body's center of mass. */
    drawMass: false,
    drawBodyNames: false,
    /** Colors contacts and joints by the solver batch (graph color) they are solved in. */
    drawGraphColors: false,
    /** Labels contact points with their feature ids. */
    drawContactFeatures: false,
    drawContactNormals: false,
    drawContactForces: false,
    drawFrictionForces: false,
    /** Draws the bounding box of each island of touching bodies. */
    drawIslands: false,
};

/**
 * What {@link PhysicsWorld2d.drawDebug} draws. Nothing is drawn unless enabled.
 *
 * @category Internal
 */
export type DebugDrawOptions2d = PartialWithUndefined<typeof debugDrawTemplate>;

/**
 * Everything Box2D's debug drawing drew, in world space. Rotations are in radians, and colors are
 * `0xRRGGBB`.
 *
 * @category Internal
 */
export type DebugDrawing2d = {
    polygons: {
        vertices: Coords[];
        color: number;
    }[];
    /** Filled polygons, rounded by `radius`. */
    solidPolygons: {
        vertices: Coords[];
        radius: number;
        color: number;
    }[];
    circles: {
        center: Coords;
        radius: number;
        color: number;
    }[];
    /** Filled circles, with the rotation of their body. */
    solidCircles: {
        center: Coords;
        radius: number;
        rotation: number;
        color: number;
    }[];
    solidCapsules: {
        start: Coords;
        end: Coords;
        radius: number;
        color: number;
    }[];
    lines: {
        start: Coords;
        end: Coords;
        color: number;
    }[];
    /** Body frames, drawn at a length of your choosing. */
    transforms: Transform2d[];
    points: {
        position: Coords;
        /** In pixels, not game units. */
        size: number;
        color: number;
    }[];
    strings: {
        position: Coords;
        text: string;
        color: number;
    }[];
    bounds: {
        lower: Coords;
        upper: Coords;
        color: number;
    }[];
};
