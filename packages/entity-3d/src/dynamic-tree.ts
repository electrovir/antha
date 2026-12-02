import {DynamicTreeBase, readWasmFloat32s} from '@antha/entity-core';
import {assertWrap} from '@augment-vir/assert';
import {type Coords3d, type PartialWithUndefined} from '@augment-vir/common';
import {allBits, flattenBounds, flattenCoords3d, readBounds, writeInput} from './box3d-bindings.js';
import {type Bounds3d} from './box3d-module.js';
import {type MainModule as Box3dModule} from './box3d/box3d.mjs';
import {readFoundIds} from './dynamic-tree-bindings.js';
import {type PhysicsGeometry3d} from './physics-geometry.js';

/**
 * Filters which proxies a {@link DynamicTree3d} query finds, by their category.
 *
 * @category Internal
 */
export type TreeFilter3d = PartialWithUndefined<{
    /** @default every category */
    mask: bigint;
    /** Only finds proxies whose category has every bit of `mask`, instead of any bit. */
    requireAllBits: boolean;
}>;

/**
 * Box3D's dynamic tree: boxes (proxies) sorted for fast overlap and cast queries, like the tree
 * each world keeps its shapes in. Queries find every proxy whose box the query touches, in no
 * particular order. Create one with {@link PhysicsGeometry3d.createTree}.
 *
 * @category Main
 */
export class DynamicTree3d extends DynamicTreeBase<Box3dModule> {
    /** Adds a box and returns its proxy id. Ids of destroyed proxies get reused. */
    public createProxy({
        bounds,
        category,
    }: Readonly<{
        bounds: Readonly<Bounds3d>;
        /**
         * Filters queries: they only find proxies whose category matches their mask.
         *
         * @default every category
         */
        category?: bigint | undefined;
    }>) {
        const proxyId = this.wasm._createTreeProxy(
            this.requireTree(),
            ...assertWrap.isLengthExactly(flattenBounds(bounds), 6),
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
        bounds: Readonly<Bounds3d>;
    }>) {
        this.wasm._moveTreeProxy(
            this.requireProxy(proxyId),
            proxyId,
            ...assertWrap.isLengthExactly(flattenBounds(bounds), 6),
            0,
        );
    }

    /**
     * Grows the proxy's box to also cover `bounds`, which is cheaper than
     * {@link DynamicTree3d.moveProxy} for a proxy that only ever grows.
     *
     * @throws Error if there is no proxy with this id.
     */
    public enlargeProxy({
        proxyId,
        bounds,
    }: Readonly<{
        proxyId: number;
        bounds: Readonly<Bounds3d>;
    }>) {
        this.wasm._moveTreeProxy(
            this.requireProxy(proxyId),
            proxyId,
            ...assertWrap.isLengthExactly(flattenBounds(bounds), 6),
            1,
        );
    }

    /** @throws Error if there is no proxy with this id. */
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
        requireAllBits,
    }: Readonly<
        {
            bounds: Readonly<Bounds3d>;
        } & TreeFilter3d
    >) {
        return readFoundIds(
            this.wasm,
            this.wasm._queryTree(
                this.requireTree(),
                ...assertWrap.isLengthExactly(flattenBounds(bounds), 6),
                mask ?? allBits,
                Number(!!requireAllBits),
            ),
        );
    }

    /** Every proxy whose box the ray from `origin` along `translation` passes through. */
    public castRay({
        origin,
        translation,
        maxFraction,
        mask,
        requireAllBits,
    }: Readonly<
        {
            origin: Readonly<Coords3d>;
            translation: Readonly<Coords3d>;
        } & PartialWithUndefined<{
            /** @default 1 */
            maxFraction: number;
        }> &
            TreeFilter3d
    >) {
        return readFoundIds(
            this.wasm,
            this.wasm._castTreeRay(
                this.requireTree(),
                origin.x,
                origin.y,
                origin.z,
                translation.x,
                translation.y,
                translation.z,
                maxFraction ?? 1,
                mask ?? allBits,
                Number(!!requireAllBits),
            ),
        );
    }

    /** Every proxy whose box `bounds` passes through while sweeping along `translation`. */
    public castBox({
        bounds,
        translation,
        maxFraction,
        mask,
        requireAllBits,
    }: Readonly<
        {
            bounds: Readonly<Bounds3d>;
            translation: Readonly<Coords3d>;
        } & PartialWithUndefined<{
            /** @default 1 */
            maxFraction: number;
        }> &
            TreeFilter3d
    >) {
        writeInput(this.wasm, {
            floats: [
                ...flattenBounds(bounds),
                ...flattenCoords3d(translation),
                maxFraction ?? 1,
            ],
        });
        return readFoundIds(
            this.wasm,
            this.wasm._castTreeBox(this.requireTree(), mask ?? allBits, Number(!!requireAllBits)),
        );
    }

    /**
     * The proxy whose box is closest to `point`, and the distance to it. 0 distance when the point
     * is inside the box. Undefined when no proxy is within `maxDistance`.
     */
    public queryClosest({
        point,
        maxDistance,
        mask,
        requireAllBits,
    }: Readonly<
        {
            point: Readonly<Coords3d>;
        } & PartialWithUndefined<{
            /** @default Infinity */
            maxDistance: number;
        }> &
            TreeFilter3d
    >) {
        const [
            proxyId,
            distance,
        ] = readWasmFloat32s(
            this.wasm,
            this.wasm._queryTreeClosest(
                this.requireTree(),
                point.x,
                point.y,
                point.z,
                maxDistance ?? Infinity,
                mask ?? allBits,
                Number(!!requireAllBits),
            ),
            2,
        );
        return proxyId < 0
            ? undefined
            : {
                  proxyId,
                  distance,
              };
    }

    /**
     * Rebuilds the tree for faster queries, which is worth it after many proxies moved. Returns how
     * many proxies were sorted.
     */
    public rebuild({
        isFullBuild,
    }: Readonly<
        PartialWithUndefined<{
            /** Rebuilds the whole tree instead of only the parts that moved. */
            isFullBuild: boolean;
        }>
    > = {}) {
        return this.wasm._rebuildTree(this.requireTree(), Number(!!isFullBuild));
    }

    /** The tree's shape and memory use, for deciding when to call {@link rebuild}. */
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
