/**
 * How a joint connects its two bodies.
 *
 * @category Main
 */
export enum JointType {
    /**
     * A spring that turns body B to keep its frame's z axis parallel to frame A's, such as to keep
     * a body upright.
     */
    Parallel = 'parallel',
    /** Keeps two points a set distance apart, optionally as a spring, like a rope or a strut. */
    Distance = 'distance',
    /** Only stops the two bodies from colliding with each other. */
    Filter = 'filter',
    /** Drives body B toward a target velocity and offset relative to body A. */
    Motor = 'motor',
    /** Lets body B slide along frame A's x axis without turning. */
    Prismatic = 'prismatic',
    /** Lets the bodies turn around their frames' shared z axis, like a hinge. */
    Revolute = 'revolute',
    /** Lets the bodies turn freely around a shared point, like a ball and socket. */
    Spherical = 'spherical',
    /** Holds the bodies together, optionally with some flex. */
    Weld = 'weld',
    /**
     * Body A is the chassis and body B the wheel, which spins around frame B's z axis and slides
     * along frame A's x axis on its suspension. It can also steer around frame A's x axis.
     */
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
            z: 0,
        },
        rotation: {
            x: 0,
            y: 0,
            z: 0,
            w: 1,
        },
    },
    frameB: {
        position: {
            x: 0,
            y: 0,
            z: 0,
        },
        rotation: {
            x: 0,
            y: 0,
            z: 0,
            w: 1,
        },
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
 * reorder them. Angles are in radians and lengths in meters.
 *
 * @category Internal
 */
export const jointTypeSettings = {
    [JointType.Parallel]: {
        hertz: 0,
        dampingRatio: 0,
        maxTorque: 0,
    },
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
            z: 0,
        },
        maxVelocityForce: 0,
        angularVelocity: {
            x: 0,
            y: 0,
            z: 0,
        },
        maxVelocityTorque: 0,
        linearHertz: 0,
        linearDampingRatio: 0,
        maxSpringForce: 0,
        angularHertz: 0,
        angularDampingRatio: 0,
        maxSpringTorque: 0,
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
    [JointType.Spherical]: {
        enableSpring: false,
        hertz: 0,
        dampingRatio: 0,
        /** The rotation of frame B relative to frame A that the spring turns toward. */
        targetRotation: {
            x: 0,
            y: 0,
            z: 0,
            w: 1,
        },
        /** Limits how far frame B's z axis can tilt away from frame A's. */
        enableConeLimit: false,
        coneAngle: 0,
        /** Limits how far frame B can turn around its own z axis. */
        enableTwistLimit: false,
        lowerTwistAngle: 0,
        upperTwistAngle: 0,
        enableMotor: false,
        maxMotorTorque: 0,
        /** Radians per second around each axis. */
        motorVelocity: {
            x: 0,
            y: 0,
            z: 0,
        },
    },
    [JointType.Weld]: {
        linearHertz: 0,
        angularHertz: 0,
        linearDampingRatio: 0,
        angularDampingRatio: 0,
    },
    [JointType.Wheel]: {
        enableSuspensionSpring: false,
        suspensionHertz: 0,
        suspensionDampingRatio: 0,
        enableSuspensionLimit: false,
        lowerSuspensionLimit: 0,
        upperSuspensionLimit: 0,
        enableSpinMotor: false,
        maxSpinTorque: 0,
        /** Radians per second. */
        spinSpeed: 0,
        /** Without steering, the wheel always faces forward. */
        enableSteering: false,
        steeringHertz: 0,
        steeringDampingRatio: 0,
        targetSteeringAngle: 0,
        maxSteeringTorque: 0,
        enableSteeringLimit: false,
        lowerSteeringLimit: 0,
        upperSteeringLimit: 0,
    },
} satisfies Record<JointType, object>;
