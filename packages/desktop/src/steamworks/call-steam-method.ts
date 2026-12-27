import {type SteamApi, steamApi, type SteamApiDefinition} from '@antha/steam';
import {assertWrap} from '@augment-vir/assert';
import {type MaybePromise} from '@augment-vir/common';
import {assertWrapValidShape, defineShape, unknownShape} from 'object-shape-tester';
import {type SteamMethodImplementations} from './steam-method-implementations.js';

const steamCallShape = defineShape({
    group: '',
    method: '',
    params: unknownShape(),
});

/**
 * Implementations of every Steam method.
 *
 * @category Internal
 */
export type SteamApiImplementation = {
    [Group in keyof SteamApi]: SteamMethodImplementations<SteamApi[Group]>;
};

/** Same as `parent[key]` but ignores inherited keys, like `constructor`. */
function getOwnValue<Value>(parent: Readonly<Record<string, Value>> | undefined, key: string) {
    return parent && Object.hasOwn(parent, key) ? parent[key] : undefined;
}

/**
 * Runs the Steam method that a call from the game page names. Rejects for methods that don't exist
 * and params that don't match the method's definition.
 *
 * @category Internal
 */
export async function callSteamMethod(
    implementation: Readonly<SteamApiImplementation>,
    steamCall: unknown,
) {
    const {group, method, params} = assertWrapValidShape(steamCall, steamCallShape);
    const {paramsShape} = assertWrap.isDefined(
        getOwnValue(getOwnValue<SteamApiDefinition[string]>(steamApi, group), method),
        `Steam method '${group}.${method}' does not exist.`,
    );
    const runMethod = assertWrap.isDefined(
        getOwnValue(
            getOwnValue(
                implementation satisfies Record<keyof SteamApi, object> as Record<
                    string,
                    Record<string, (params: unknown) => MaybePromise<unknown>>
                >,
                group,
            ),
            method,
        ),
    );

    return await runMethod(assertWrapValidShape(params, paramsShape));
}
