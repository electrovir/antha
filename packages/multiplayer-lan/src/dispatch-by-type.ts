/**
 * Calls the handler for `item.type`, typed for that member of the union, such as for each
 * `LanEvent` from `LanBridge.onEvent`.
 *
 * @category Util
 */
export function dispatchByType<const Item extends Readonly<{type: string}>, Result>(
    item: Item,
    handlers: Readonly<{
        [Type in Item['type']]: (item: Extract<Item, {type: Type}>) => Result;
    }>,
) {
    return (
        handlers[item.type satisfies string as Item['type']] satisfies (item: never) => Result as (
            item: Item,
        ) => Result
    )(item);
}
