import {assert, assertWrap} from '@augment-vir/assert';
import {createArray} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {DynamicTree3d} from './dynamic-tree.js';
import {PhysicsGeometry3d} from './physics-geometry.js';
import {roundGeometry} from './physics-geometry.mock.js';

describe(DynamicTree3d.name, () => {
    it('queries proxies in dynamic trees', async () => {
        const geometry = await PhysicsGeometry3d.create();
        const tree = geometry.createTree();
        const proxyIds = createArray(5, (index) => {
            return tree.createProxy({
                bounds: {
                    lowerBound: {
                        x: index * 10,
                        y: 0,
                        z: 0,
                    },
                    upperBound: {
                        x: index * 10 + 1,
                        y: 1,
                        z: 1,
                    },
                },
                category: index === 4 ? 2n : undefined,
            });
        });
        const [
            first,
            second,
            third,
            fourth,
            fifth,
        ] = assertWrap.isLengthExactly(proxyIds, 5);
        const everywhere = {
            lowerBound: {
                x: -1,
                y: -1,
                z: -1,
            },
            upperBound: {
                x: 100,
                y: 2,
                z: 2,
            },
        };

        assert.deepEquals(
            roundGeometry({
                closest: tree.queryClosest({
                    point: {
                        x: 12,
                        y: 0.5,
                        z: 0.5,
                    },
                }),
                tooFar: tree.queryClosest({
                    point: {
                        x: 12,
                        y: 0.5,
                        z: 0.5,
                    },
                    maxDistance: 0.5,
                }),
                maskedClosest: tree.queryClosest({
                    point: {
                        x: 40.5,
                        y: 0.5,
                        z: 0.5,
                    },
                    mask: 2n,
                }),
                stats: tree.getStats(),
                rebuilt: [
                    tree.rebuild(),
                    tree.rebuild({
                        isFullBuild: true,
                    }),
                ],
            }),
            {
                closest: {
                    proxyId: second,
                    distance: 1,
                },
                tooFar: undefined,
                maskedClosest: {
                    proxyId: fifth,
                    distance: 0,
                },
                stats: {
                    height: 3,
                    areaRatio: 1.072,
                    proxyCount: 5,
                    byteCount: 1544,
                    rootBounds: {
                        lowerBound: {
                            x: 0,
                            y: 0,
                            z: 0,
                        },
                        upperBound: {
                            x: 41,
                            y: 1,
                            z: 1,
                        },
                    },
                },
                rebuilt: [
                    1,
                    5,
                ],
            },
        );

        tree.enlargeProxy({
            proxyId: first,
            bounds: {
                lowerBound: {
                    x: 0,
                    y: 0,
                    z: 0,
                },
                upperBound: {
                    x: 3,
                    y: 1,
                    z: 1,
                },
            },
        });
        tree.moveProxy({
            proxyId: third,
            bounds: {
                lowerBound: {
                    x: 0,
                    y: 5,
                    z: 0,
                },
                upperBound: {
                    x: 1,
                    y: 6,
                    z: 1,
                },
            },
        });
        tree.setProxyCategory({
            proxyId: second,
            category: 6n,
        });
        tree.destroyProxy(fourth);

        assert.deepEquals(
            {
                enlarged: tree.getProxyBounds(first).upperBound,
                category: tree.getProxyCategory(second),
                found: tree
                    .queryBounds({
                        bounds: everywhere,
                    })
                    .toSorted(),
                allBits: tree
                    .queryBounds({
                        bounds: everywhere,
                        mask: 6n,
                        requireAllBits: true,
                    })
                    .toSorted(),
                ray: tree
                    .castRay({
                        origin: {
                            x: 0.5,
                            y: -1,
                            z: 0.5,
                        },
                        translation: {
                            x: 0,
                            y: 10,
                            z: 0,
                        },
                    })
                    .toSorted(),
                shortRay: tree.castRay({
                    origin: {
                        x: 0.5,
                        y: -1,
                        z: 0.5,
                    },
                    translation: {
                        x: 0,
                        y: 10,
                        z: 0,
                    },
                    maxFraction: 0.3,
                    mask: 2n ** 64n - 1n,
                }),
                box: tree
                    .castBox({
                        bounds: {
                            lowerBound: {
                                x: -2,
                                y: 0,
                                z: 0,
                            },
                            upperBound: {
                                x: -1,
                                y: 1,
                                z: 1,
                            },
                        },
                        translation: {
                            x: 15,
                            y: 0,
                            z: 0,
                        },
                    })
                    .toSorted(),
            },
            {
                enlarged: {
                    x: 3,
                    y: 1,
                    z: 1,
                },
                category: 6n,
                found: [
                    first,
                    second,
                    fifth,
                ].toSorted(),
                allBits: [
                    first,
                    second,
                ].toSorted(),
                ray: [
                    first,
                    third,
                ].toSorted(),
                shortRay: [first],
                box: [
                    first,
                    second,
                ].toSorted(),
            },
        );

        assert.throws(() => tree.destroyProxy(fourth), {
            matchMessage: `The dynamic tree has no proxy ${fourth}.`,
        });
        tree.destroy();
        tree.destroy();
        assert.throws(() => tree.getStats(), {
            matchMessage: 'The dynamic tree has been destroyed.',
        });
    });
});
