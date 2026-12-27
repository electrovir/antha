import {assertWrap, check} from '@augment-vir/assert';
import {extractErrorMessage, omitObjectKeys, type AnyFunction} from '@augment-vir/common';
import {MessageChannel, parentPort, workerData} from 'node:worker_threads';
import {
    configFunctionIndexKey,
    mapConfigValues,
    type ConfigFunctionCall,
    type ConfigFunctionReply,
    type LoadedConfigMessage,
} from './config-functions.js';
import {loadServerCliConfig} from './server-cli-config.js';

const configFunctions: AnyFunction[] = [];
const pendingCalls = new Set<Promise<void>>();
const {port1: callPort, port2: sentCallPort} = new MessageChannel();

async function replyToCall({functionIndex, args, replyPort}: Readonly<ConfigFunctionCall>) {
    try {
        replyPort.postMessage({
            isAccepted: Boolean(
                await assertWrap.isDefined(configFunctions[functionIndex])(...args),
            ),
        } satisfies ConfigFunctionReply);
    } catch (error) {
        replyPort.postMessage({
            errorMessage: extractErrorMessage(error),
        } satisfies ConfigFunctionReply);
    }
}

callPort.on('message', (configFunctionCall: ConfigFunctionCall) => {
    const call = replyToCall(configFunctionCall).finally(() => pendingCalls.delete(call));
    pendingCalls.add(call);
});
/** A config function can hold open handles, such as a database connection, that keep a thread alive. */
callPort.once('close', async () => {
    await Promise.all(pendingCalls);
    process.exit();
});

assertWrap.isDefined(parentPort).postMessage(
    {
        /** A logger can't be sent between threads, and the server only reads the first one anyway. */
        config: mapConfigValues(
            omitObjectKeys(await loadServerCliConfig(workerData), ['logger']),
            (value) => {
                if (!check.isFunction(value)) {
                    return value;
                }

                configFunctions.push(value);
                return {
                    [configFunctionIndexKey]: configFunctions.length - 1,
                };
            },
        ),
        callPort: sentCallPort,
    } satisfies LoadedConfigMessage,
    [sentCallPort],
);
