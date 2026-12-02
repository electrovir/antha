import {DynamicTreeBase, readWasmFloat32s, readWasmInt32s} from '@antha/entity-core';
import {type Coords, type PartialWithUndefined} from '@augment-vir/common';
import {allBits, readBounds} from './box2d-bindings.js';
import {type Bounds2d} from './box2d-module.js';
import {type MainModule as Box2dModule} from './box2d/box2d.mjs';
import {type PhysicsGeometry2d} from './physics-geometry.js';

/** Reads `writeFoundProxies` from `bindings.c`. */
function readFoundProxies(box2d: Box2dModule, pointer: number) {
    const [count] = readWasmInt32s(box2d, pointer, 1);
    return readWasmInt32s(box2d, pointer + Int32Array.BYTES_PER_ELEMENT, count);
}

/**
 * Box2D's dynamic tree: boxes (proxies) sorted for fast overlap and cast queries, like the tree
 * each world keeps its shapes in. Queries find every proxy whose box the query touches, in no
 * particular order. Create one with {@link PhysicsGeometry2d.createTree}.
 *
 * @category Main
 */
export class DynamicTree2d extends DynamicTreeBase<Box2dModule> {
    /** Adds a box and returns its proxy id. Ids of destroyed proxies get reused. */
    public createProxy({
        bounds,
        category,
    }: Readonly<{
        bounds: Readonly<Bounds2d>;
        /**
         * Filters queries: they only find proxies whose category is in their mask.
         *
         * @default every category
         */
        category?: bigint | undefined;
    }>) {
        const proxyId = this.wasm._createTreeProxy(
            this.requireTree(),
            bounds.lowerBound.x,
            bounds.lowerBound.y,
            bounds.upperBound.x,
            bounds.upperBound.y,
            category ?? allBits,
        );
        this.proxyIds.add(proxyId);
        return proxyId;
    }

    /** @throws Error if there is no proxy with this id. */
    public moveProxy({
        proxyId,
        bounds,
    }: Readonly<{
        proxyId: number;
        bounds: Readonly<Bounds2d>;
    }>) {
        this.wasm._moveTreeProxy(
            this.requireProxy(proxyId),
            proxyId,
            bounds.lowerBound.x,
            bounds.lowerBound.y,
            bounds.upperBound.x,
            bounds.upperBound.y,
        );
    }

    /**
     * The proxy's box, which can be slightly bigger than the box it was given.
     *
     * @throws Error if there is no proxy with this id.
     */
    public getProxyBounds(proxyId: number) {
        return readBounds(
            this.wasm,
            this.wasm._readTreeProxyBounds(this.requireProxy(proxyId), proxyId),
        );
    }

    /** Every proxy whose box overlaps `bounds`. */
    public queryBounds({
        bounds,
        mask,
    }: Readonly<{
        bounds: Readonly<Bounds2d>;
        /** @default every category */
        mask?: bigint | undefined;
    }>) {
        return readFoundProxies(
            this.wasm,
            this.wasm._queryTree(
                this.requireTree(),
                bounds.lowerBound.x,
                bounds.lowerBound.y,
                bounds.upperBound.x,
                bounds.upperBound.y,
                mask ?? allBits,
            ),
        );
    }

    /** Every proxy whose box the ray from `origin` along `translation` passes through. */
    public castRay({
        origin,
        translation,
        maxFraction,
        mask,
    }: Readonly<
        {
            origin: Readonly<Coords>;
            translation: Readonly<Coords>;
        } & PartialWithUndefined<{
            /** @default 1 */
            maxFraction: number;
            /** @default every category */
            mask: bigint;
        }>
    >) {
        return readFoundProxies(
            this.wasm,
            this.wasm._castTreeRay(
                this.requireTree(),
                origin.x,
                origin.y,
                translation.x,
                translation.y,
                maxFraction ?? 1,
                mask ?? allBits,
            ),
        );
    }

    /** Every proxy whose box `bounds` passes through while sweeping along `translation`. */
    public castBox({
        bounds,
        translation,
        maxFraction,
        mask,
    }: Readonly<
        {
            bounds: Readonly<Bounds2d>;
            translation: Readonly<Coords>;
        } & PartialWithUndefined<{
            /** @default 1 */
            maxFraction: number;
            /** @default every category */
            mask: bigint;
        }>
    >) {
        return readFoundProxies(
            this.wasm,
            this.wasm._castTreeBox(
                this.requireTree(),
                bounds.lowerBound.x,
                bounds.lowerBound.y,
                bounds.upperBound.x,
                bounds.upperBound.y,
                translation.x,
                translation.y,
                maxFraction ?? 1,
                mask ?? allBits,
            ),
        );
    }

    /** The tree's shape and memory use. */
    public getStats() {
        const pointer = this.wasm._readTreeStats(this.requireTree());
        const [
            height,
            areaRatio,
            proxyCount,
            byteCount,
        ] = readWasmFloat32s(this.wasm, pointer, 4);
        return {
            height,
            /** The internal boxes' total area divided by the root's. Lower makes faster queries. */
            areaRatio,
            proxyCount,
            byteCount,
            /** The box around every proxy. */
            rootBounds: readBounds(this.wasm, pointer + 4 * Float32Array.BYTES_PER_ELEMENT),
        };
    }
}
