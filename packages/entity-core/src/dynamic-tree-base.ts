import {type WasmMemoryModule} from './wasm-memory.js';

/**
 * The tree functions of a physics module that are the same in every dimension.
 *
 * @category Internal
 */
export type DynamicTreeModule = WasmMemoryModule & {
    /** Frees the tree. */
    _destroyTree(tree: number): void;
    /** Removes one proxy from the tree. */
    _destroyTreeProxy(tree: number, proxyId: number): void;
    /** Sets the category bits that tree queries filter a proxy by. */
    _setTreeProxyCategory(tree: number, proxyId: number, category: bigint): void;
    /** Reads a proxy's category bits. */
    _getTreeProxyCategory(
        tree: number,
        proxyId: number,
    ): {
        /** The category bits. */
        valueOf(): bigint;
    };
};

/**
 * The part of a dynamic tree wrapper that does not depend on the number of dimensions: tree
 * lifetime and proxy bookkeeping.
 *
 * @category Internal
 */
export abstract class DynamicTreeBase<Module extends DynamicTreeModule> {
    protected tree: number | undefined;
    protected readonly proxyIds = new Set<number>();

    constructor(
        protected readonly wasm: Module,
        tree: number,
    ) {
        this.tree = tree;
    }

    /** @throws Error if the tree was destroyed. */
    protected requireTree() {
        if (this.tree == undefined) {
            throw new Error('The dynamic tree has been destroyed.');
        }
        return this.tree;
    }

    /** @throws Error if the tree was destroyed or has no proxy with this id. */
    protected requireProxy(proxyId: number) {
        const tree = this.requireTree();
        if (!this.proxyIds.has(proxyId)) {
            throw new Error(`The dynamic tree has no proxy ${proxyId}.`);
        }
        return tree;
    }

    /** @throws Error if there is no proxy with this id. */
    public destroyProxy(proxyId: number) {
        this.wasm._destroyTreeProxy(this.requireProxy(proxyId), proxyId);
        this.proxyIds.delete(proxyId);
    }

    /** @throws Error if there is no proxy with this id. */
    public setProxyCategory({
        proxyId,
        category,
    }: Readonly<{
        proxyId: number;
        category: bigint;
    }>) {
        this.wasm._setTreeProxyCategory(this.requireProxy(proxyId), proxyId, category);
    }

    /** @throws Error if there is no proxy with this id. */
    public getProxyCategory(proxyId: number) {
        return BigInt.asUintN(
            64,
            this.wasm._getTreeProxyCategory(this.requireProxy(proxyId), proxyId).valueOf(),
        );
    }

    /** Releases the tree. Every later call throws. */
    public destroy() {
        if (this.tree != undefined) {
            this.wasm._destroyTree(this.tree);
        }
        this.tree = undefined;
    }
}
