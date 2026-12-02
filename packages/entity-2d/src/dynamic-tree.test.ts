import {assert, assertWrap} from '@augment-vir/assert';
import {createArray, omitObjectKeys} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {DynamicTree2d} from './dynamic-tree.js';
import {PhysicsGeometry2d} from './physics-geometry.js';
import {allTreeBits, roundGeometry} from './physics-geometry.mock.js';

describe(DynamicTree2d.name, () => {
    it('queries proxies in dynamic trees', async () => {
        const geometry = await PhysicsGeometry2d.create();
        const tree = geometry.createTree();
        const proxyIds = createArray(5, (index) => {
            return tree.createProxy({
                bounds: {
                    lowerBound: {
                        x: index * 10,
                        y: 0,
                    },
                    upperBound: {
                        x: index * 10 + 1,
                        y: 1,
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
        tree.moveProxy({
            proxyId: second,
            bounds: {
                lowerBound: {
                    x: 0,
                    y: 5,
                },
                upperBound: {
                    x: 1,
                    y: 6,
                },
            },
        });
        tree.setProxyCategory({
            proxyId: third,
            category: 4n,
        });
        tree.destroyProxy(fourth);

        assert.deepEquals(
            roundGeometry({
                found: tree
                    .queryBounds({
                        bounds: {
                            lowerBound: {
                                x: -1,
                                y: -1,
                            },
                            upperBound: {
                                x: 100,
                                y: 2,
                            },
                        },
                    })
                    .toSorted(),
                masked: tree.queryBounds({
                    bounds: {
                        lowerBound: {
                            x: -1,
                            y: -1,
                        },
                        upperBound: {
                            x: 100,
                            y: 2,
                        },
                    },
                    mask: 2n,
                }),
                ray: tree
                    .castRay({
                        origin: {
                            x: 0.5,
                            y: -1,
                        },
                        translation: {
                            x: 0,
                            y: 10,
                        },
                    })
                    .toSorted(),
                shortRay: tree.castRay({
                    origin: {
                        x: 0.5,
                        y: -1,
                    },
                    translation: {
                        x: 0,
                        y: 10,
                    },
                    maxFraction: 0.3,
                    mask: allTreeBits,
                }),
                box: tree
                    .castBox({
                        bounds: {
                            lowerBound: {
                                x: -2,
                                y: 0,
                            },
                            upperBound: {
                                x: -1,
                                y: 1,
                            },
                        },
                        translation: {
                            x: 50,
                            y: 0,
                        },
                    })
                    .toSorted(),
                shortBox: tree.castBox({
                    bounds: {
                        lowerBound: {
                            x: -2,
                            y: 0,
                        },
                        upperBound: {
                            x: -1,
                            y: 1,
                        },
                    },
                    translation: {
                        x: 50,
                        y: 0,
                    },
                    maxFraction: 0.1,
                    mask: 1n,
                }),
                categories: [
                    tree.getProxyCategory(first),
                    tree.getProxyCategory(third),
                    tree.getProxyCategory(fifth),
                ],
                bounds: tree.getProxyBounds(second),
                stats: omitObjectKeys(tree.getStats(), ['byteCount']),
            }),
            {
                found: [
                    0,
                    2,
                    4,
                ],
                masked: [
                    4,
                    0,
                ],
                ray: [
                    0,
                    1,
                ],
                shortRay: [
                    0,
                ],
                box: [
                    0,
                    2,
                    4,
                ],
                shortBox: [
                    0,
                ],
                categories: [
                    allTreeBits,
                    4n,
                    2n,
                ],
                bounds: {
                    lowerBound: {
                        x: 0,
                        y: 5,
                    },
                    upperBound: {
                        x: 1,
                        y: 6,
                    },
                },
                stats: {
                    height: 2,
                    areaRatio: 0.617,
                    proxyCount: 4,
                    rootBounds: {
                        lowerBound: {
                            x: 0,
                            y: 0,
                        },
                        upperBound: {
                            x: 41,
                            y: 6,
                        },
                    },
                },
            },
        );
        assert.isAbove(tree.getStats().byteCount, 0);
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
