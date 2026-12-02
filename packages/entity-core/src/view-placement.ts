/**
 * Remembers what an entity's view was last placed at, so entity stores can skip views that would be
 * placed exactly where they already are.
 *
 * @category Internal
 */
export class ViewPlacement {
    protected view: object | undefined;
    protected previous: object | undefined;
    protected current: object | undefined;
    protected progress = Number.NaN;

    /**
     * Records this placement and returns `true` when it differs from the last one. Transforms are
     * compared by identity, so a physics body must replace its transform objects, not mutate them,
     * whenever they change. A body whose `previous` and `current` are the same object is at rest,
     * so `progress` is ignored for it. A different `view` always counts as a change.
     */
    public recordPlacement({
        view,
        previous,
        current,
        progress,
    }: Readonly<{view: object; previous: object; current: object; progress: number}>) {
        const isUnchanged =
            view === this.view &&
            previous === this.previous &&
            current === this.current &&
            (previous === current || progress === this.progress);
        this.view = view;
        this.previous = previous;
        this.current = current;
        this.progress = progress;
        return !isUnchanged;
    }
}
