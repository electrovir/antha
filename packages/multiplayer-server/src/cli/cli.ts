import {check} from '@augment-vir/assert';
import {ensureErrorAndPrependMessage, log} from '@augment-vir/common';
import {convertDuration} from 'date-vir';
import {once} from 'node:events';
import {MessageChannel, Worker, type MessagePort} from 'node:worker_threads';
import {startMultiplayerServer} from '../start-server.js';
import {
    configFunctionIndexKey,
    mapConfigValues,
    type ConfigFunctionCall,
    type ConfigFunctionReply,
    type LoadedConfigMessage,
} from './config-functions.js';
import {loadServerCliConfig, type MultiplayerServerCliConfig} from './server-cli-config.js';

export type {MultiplayerServerCliConfig} from './server-cli-config.js';

/**
 * Load a config file and start the multiplayer server from its options.
 *
 * @category Internal
 */
export async function runMultiplayerServerCli(configFilePath: string) {
    const config = await loadServerCliConfig(configFilePath);
    const multiplayerServer = await startMultiplayerServer(config);
    log.info(
        `Multiplayer signal server started at ${multiplayerServer.host}:${multiplayerServer.port}.`,
    );
    scheduleConfigReload({
        config,
        configFilePath,
        callPort: undefined,
    });
}

/**
 * Sends a call to one of the config functions that a worker loaded, and returns its result.
 *
 * @category Internal
 */
async function callConfigFunction({
    callPort,
    ...call
}: Readonly<Omit<ConfigFunctionCall, 'replyPort'> & {callPort: MessagePort}>) {
    const {port1: replyPort, port2: sentReplyPort} = new MessageChannel();
    callPort.postMessage(
        {
            ...call,
            replyPort: sentReplyPort,
        } satisfies ConfigFunctionCall,
        [sentReplyPort],
    );
    const [reply] = (await Promise.race([
        once(replyPort, 'message'),
        once(replyPort, 'close').then(() => {
            throw new Error('The multiplayer config worker stopped before answering.');
        }),
    ])) satisfies unknown[] as [ConfigFunctionReply];
    replyPort.close();

    if ('errorMessage' in reply) {
        throw new Error(reply.errorMessage);
    }

    return reply.isAccepted;
}

/**
 * Copies a fresh load of the config file into `config`, which the running server reads from.
 *
 * Config-vir runs a JS or TS config only once per thread, so each reload gets its own worker. That
 * worker keeps running the reloaded config's functions until the next successful reload, when
 * `callPort` is closed to stop it.
 */
function scheduleConfigReload({
    config,
    configFilePath,
    callPort,
}: Readonly<{
    config: MultiplayerServerCliConfig;
    configFilePath: string;
    callPort: MessagePort | undefined;
}>) {
    globalThis.setTimeout(
        async () => {
            const worker = new Worker(new URL('server-config-worker.js', import.meta.url), {
                workerData: configFilePath,
            });

            try {
                const [loadedConfig] = (await Promise.race([
                    once(worker, 'message'),
                    once(worker, 'exit').then(() => {
                        throw new Error('The multiplayer config worker exited without a config.');
                    }),
                ])) satisfies unknown[] as [LoadedConfigMessage];
                /** Without a listener, an error the worker throws later would crash this process. */
                worker.on('error', (error) => {
                    log.error(
                        ensureErrorAndPrependMessage(error, 'Multiplayer config worker failed.'),
                    );
                });
                Object.assign(
                    config,
                    mapConfigValues(loadedConfig.config, (value) => {
                        const functionIndex = check.isPlainObject(value)
                            ? value[configFunctionIndexKey]
                            : undefined;

                        return check.isNumber(functionIndex)
                            ? async (...args: unknown[]) => {
                                  return await callConfigFunction({
                                      callPort: loadedConfig.callPort,
                                      functionIndex,
                                      args,
                                  });
                              }
                            : value;
                    }),
                );
                callPort?.close();
                scheduleConfigReload({
                    config,
                    configFilePath,
                    callPort: loadedConfig.callPort,
                });
            } catch (error) {
                log.error(
                    ensureErrorAndPrependMessage(error, 'Failed to reload multiplayer config.'),
                );
                scheduleConfigReload({
                    config,
                    configFilePath,
                    callPort,
                });
            }
        },
        convertDuration(
            config.configReloadInterval || {
                minutes: 5,
            },
            {
                milliseconds: true,
            },
        ).milliseconds,
    );
}
