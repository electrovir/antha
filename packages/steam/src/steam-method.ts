import {defineShape, type Shape} from 'object-shape-tester';

/**
 * One Steam API method: the shape its params are checked against, and its result's type.
 *
 * @category Internal
 */
export type SteamMethodDefinition<Params extends Shape = Shape, Result = any> = {
    paramsShape: Params;
    /** Only carries the type. Never set at run time. */
    resultType?: (() => Result) | undefined;
};

/**
 * Groups of method definitions, keyed by group name and then method name.
 *
 * @category Internal
 */
export type SteamApiDefinition = Readonly<
    Record<string, Readonly<Record<string, SteamMethodDefinition>>>
>;

/**
 * Defines a Steam API method. Curried so the result type is explicit while the params are inferred:
 * `defineSteamMethod<boolean>()({name: ''})`.
 *
 * @category Internal
 */
export function defineSteamMethod<Result>() {
    return <const ParamsInit extends Record<string, unknown>>(
        paramsInit: ParamsInit,
    ): SteamMethodDefinition<Shape<ParamsInit>, Result> => {
        return {
            paramsShape: defineShape(paramsInit),
        };
    };
}

/**
 * The params a method takes.
 *
 * @category Internal
 */
export type SteamMethodParams<Method extends SteamMethodDefinition> =
    Method['paramsShape']['runtimeType'];

/**
 * What a method resolves to.
 *
 * @category Internal
 */
export type SteamMethodResult<Method extends SteamMethodDefinition> =
    Method extends SteamMethodDefinition<any, infer Result> ? Result : never;
