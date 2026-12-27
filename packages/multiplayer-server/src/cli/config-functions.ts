import {check} from '@augment-vir/assert';
import {mapObjectValues} from '@augment-vir/common';
import {type MessagePort} from 'node:worker_threads';

/**
 * Functions can't be sent between threads, so a reloaded config's functions stay in the worker that
 * loaded them, and the config is sent with an object holding this key in place of each function.
 *
 * @category Internal
 */
export const configFunctionIndexKey = 'multiplayer-server config function index';

/**
 * The config a worker loaded. Calls to its functions are sent through `callPort`, and closing
 * `callPort` stops the worker once the calls it already received have finished.
 *
 * @category Internal
 */
export type LoadedConfigMessage = {
    config: unknown;
    callPort: MessagePort;
};

/**
 * A call to one of a worker's config functions. The result is sent back through `replyPort`.
 *
 * @category Internal
 */
export type ConfigFunctionCall = {
    functionIndex: number;
    args: unknown[];
    replyPort: MessagePort;
};

/**
 * The outcome of a {@link ConfigFunctionCall}. A server config's only functions are origin checks,
 * so the result is whether the origin was accepted. Neither field can fail to be sent between
 * threads, as a raw result or thrown value could.
 *
 * @category Internal
 */
export type ConfigFunctionReply =
    | {
          isAccepted: boolean;
      }
    | {
          errorMessage: string;
      };

/**
 * Replaces values anywhere inside a config's plain objects. A value that `mapValue` replaces is not
 * searched further.
 *
 * Its return type is annotated because it's recursive.
 *
 * @category Internal
 */
export function mapConfigValues(value: unknown, mapValue: (value: unknown) => unknown): unknown {
    const mappedValue = mapValue(value);

    if (mappedValue !== value) {
        return mappedValue;
    } else if (check.isPlainObject(value)) {
        return mapObjectValues(value, (key, entry) => mapConfigValues(entry, mapValue));
    } else {
        return value;
    }
}
