import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {DynamicTreeBase, type DynamicTreeModule} from './dynamic-tree-base.js';

const treePointer = 12;
const proxyId = 3;

function createModule() {
    const buffer = new ArrayBuffer(64);
    const calls: unknown[][] = [];
    const state = {
        storedCategory: 0n,
    };
    return {
        HEAPU8: new Uint8Array(buffer),
        HEAP32: new Int32Array(buffer),
        HEAPF32: new Float32Array(buffer),
        calls,
        state,
        _reserveInput() {
            return 8;
        },
        _destroyTree(...args: [number]) {
            calls.push([
                '_destroyTree',
                ...args,
            ]);
        },
        _destroyTreeProxy(
            ...args: [
                number,
                number,
            ]
        ) {
            calls.push([
                '_destroyTreeProxy',
                ...args,
            ]);
        },
        _setTreeProxyCategory(
            ...args: [
                number,
                number,
                bigint,
            ]
        ) {
            state.storedCategory = args[2];
            calls.push([
                '_setTreeProxyCategory',
                ...args,
            ]);
        },
        _getTreeProxyCategory() {
            return {
                valueOf() {
                    return state.storedCategory;
                },
            };
        },
    } satisfies DynamicTreeModule & Record<string, unknown>;
}

class FakeDynamicTree extends DynamicTreeBase<ReturnType<typeof createModule>> {
    public addProxy(id: number) {
        this.proxyIds.add(id);
    }

    public hasProxy(id: number) {
        return this.proxyIds.has(id);
    }
}

function createTree() {
    const wasmModule = createModule();
    const tree = new FakeDynamicTree(wasmModule, treePointer);
    tree.addProxy(proxyId);
    return {
        wasmModule,
        tree,
    };
}

describe(DynamicTreeBase.name, () => {
    it('passes the tree pointer to the module and forgets destroyed proxies', () => {
        const {wasmModule, tree} = createTree();

        tree.setProxyCategory({
            proxyId,
            category: 5n,
        });
        tree.destroyProxy(proxyId);

        assert.deepEquals(
            {
                calls: wasmModule.calls,
                hasProxy: tree.hasProxy(proxyId),
            },
            {
                calls: [
                    [
                        '_setTreeProxyCategory',
                        treePointer,
                        proxyId,
                        5n,
                    ],
                    [
                        '_destroyTreeProxy',
                        treePointer,
                        proxyId,
                    ],
                ],
                hasProxy: false,
            },
        );
    });

    it('reads categories as unsigned 64-bit values', () => {
        const {wasmModule, tree} = createTree();

        wasmModule.state.storedCategory = 6n;
        const small = tree.getProxyCategory(proxyId);
        wasmModule.state.storedCategory = -1n;

        assert.deepEquals(
            {
                small,
                wrapped: tree.getProxyCategory(proxyId),
            },
            {
                small: 6n,
                wrapped: 18_446_744_073_709_551_615n,
            },
        );
    });

    it('rejects unknown proxy ids', () => {
        const {tree} = createTree();

        assert.throws(() => tree.destroyProxy(99), {
            matchMessage: 'The dynamic tree has no proxy 99.',
        });
        assert.throws(
            () => {
                tree.setProxyCategory({
                    proxyId: 99,
                    category: 1n,
                });
            },
            {
                matchMessage: 'The dynamic tree has no proxy 99.',
            },
        );
        assert.throws(() => tree.getProxyCategory(99), {
            matchMessage: 'The dynamic tree has no proxy 99.',
        });
    });

    it('frees the tree once and throws on every later call', () => {
        const {wasmModule, tree} = createTree();

        tree.destroy();
        tree.destroy();

        assert.deepEquals(wasmModule.calls, [
            [
                '_destroyTree',
                treePointer,
            ],
        ]);
        assert.throws(() => tree.getProxyCategory(proxyId), {
            matchMessage: 'The dynamic tree has been destroyed.',
        });
    });
});
