/**
 * How a joint connects its two bodies.
 *
 * @category Main
 */
export enum JointType {
    /** Keeps two points a set distance apart, optionally as a spring, like a rope or a strut. */
    Distance = 'distance',
    /** Only stops the two bodies from colliding with each other. */
    Filter = 'filter',
    /** Drives body B toward a target velocity and offset relative to body A. */
    Motor = 'motor',
    /** Drives body B toward a velocity on each axis separately, for character movers. */
    Mover = 'mover',
    /** A spring along `normal`, for holding a character mover up off the ground. */
    Pogo = 'pogo',
    /** Lets body B slide along frame A's x axis without turning. */
    Prismatic = 'prismatic',
    /** Lets the bodies turn around a shared point, like a hinge. */
    Revolute = 'revolute',
    /** Holds the bodies together, optionally with some flex. */
    Weld = 'weld',
    /** Lets body B spin and slide along frame A's x axis, like a wheel on a suspension. */
    Wheel = 'wheel',
}

/**
 * Settings every joint type has. Their key order is the order the bindings read them in, so don't
 * reorder them.
 *
 * @category Internal
 */
export const baseJointSettings = {
    /** Where the joint attaches to body A, relative to its position and rotation. */
    frameA: {
        position: {
            x: 0,
            y: 0,
        },
        /** Radians. */
        angle: 0,
    },
    frameB: {
        position: {
            x: 0,
            y: 0,
        },
        angle: 0,
    },
    /**
     * Each step where the joint pulls harder than this, both entities get a `jointStrained` call.
     * Leave it out to never report force.
     */
    forceThreshold: 0,
    torqueThreshold: 0,
    constraintHertz: 0,
    constraintDampingRatio: 0,
    /** Lets the two bodies collide with each other. */
    collideConnected: false,
};

/**
 * The settings of each joint type. Their key order is the order the bindings read them in, so don't
 * reorder them. Angles are in radians and lengths in game units.
 *
 * @category Internal
 */
export const jointTypeSettings = {
    [JointType.Distance]: {
        length: 0,
        enableSpring: false,
        lowerSpringForce: 0,
        upperSpringForce: 0,
        hertz: 0,
        dampingRatio: 0,
        enableLimit: false,
        minLength: 0,
        maxLength: 0,
        enableMotor: false,
        maxMotorForce: 0,
        motorSpeed: 0,
    },
    [JointType.Filter]: {},
    [JointType.Motor]: {
        linearVelocity: {
            x: 0,
            y: 0,
        },
        maxVelocityForce: 0,
        angularVelocity: 0,
        maxVelocityTorque: 0,
        linearHertz: 0,
        linearDampingRatio: 0,
        maxSpringForce: 0,
        angularHertz: 0,
        angularDampingRatio: 0,
        maxSpringTorque: 0,
    },
    [JointType.Mover]: {
        linearVelocity: {
            x: 0,
            y: 0,
        },
        maxVelocityForce: {
            x: 0,
            y: 0,
        },
    },
    [JointType.Pogo]: {
        normal: {
            x: 0,
            y: 0,
        },
        hertz: 0,
        dampingRatio: 0,
        restLength: 0,
        maxTensionForce: 0,
        maxCompressionForce: 0,
        impulse: 0,
        velocity: 0,
    },
    [JointType.Prismatic]: {
        enableSpring: false,
        hertz: 0,
        dampingRatio: 0,
        targetTranslation: 0,
        enableLimit: false,
        lowerTranslation: 0,
        upperTranslation: 0,
        enableMotor: false,
        maxMotorForce: 0,
        motorSpeed: 0,
    },
    [JointType.Revolute]: {
        targetAngle: 0,
        enableSpring: false,
        hertz: 0,
        dampingRatio: 0,
        enableLimit: false,
        lowerAngle: 0,
        upperAngle: 0,
        enableMotor: false,
        maxMotorTorque: 0,
        motorSpeed: 0,
    },
    [JointType.Weld]: {
        linearHertz: 0,
        angularHertz: 0,
        linearDampingRatio: 0,
        angularDampingRatio: 0,
    },
    [JointType.Wheel]: {
        enableSpring: false,
        hertz: 0,
        dampingRatio: 0,
        enableLimit: false,
        lowerTranslation: 0,
        upperTranslation: 0,
        enableMotor: false,
        maxMotorTorque: 0,
        motorSpeed: 0,
    },
} satisfies Record<JointType, object>;
