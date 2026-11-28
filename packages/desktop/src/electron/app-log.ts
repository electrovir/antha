import {
    convertByteSize,
    extractErrorMessage,
    type AnyByteSize,
    type MaybePromise,
} from '@augment-vir/common';
import {getNowInIsoString} from 'date-vir';
import {appendFileSync, existsSync, mkdirSync, renameSync, statSync} from 'node:fs';
import {dirname} from 'node:path';

/**
 * Severity of an {@link AppLog} line.
 *
 * @category Internal
 */
export enum AppLogLevel {
    Info = 'info',
    Warning = 'warning',
    Error = 'error',
}

/**
 * What reported an {@link AppLogEntry}. Use it to skip entries an error tracker already captures on
 * its own.
 *
 * @category Internal
 */
export enum AppLogSource {
    /** Uncaught exceptions and unhandled rejections in Electron's main process. */
    MainProcess = 'main-process',
    /** The game page's process, or another Electron child process, exiting. */
    ProcessExit = 'process-exit',
    /** The game page failing to load, its preload script failing, or the page hanging. */
    GamePage = 'game-page',
    /** Warnings and errors the game page logged to its console. */
    GameConsole = 'game-console',
    /** The desktop app's own startup, shutdown, gamepad handling, and Steam integration. */
    Desktop = 'desktop',
}

/**
 * One line of an {@link AppLog}.
 *
 * @category Internal
 */
export type AppLogEntry = {
    level: AppLogLevel;
    source: AppLogSource;
    message: string;
    /**
     * The thrown value behind the entry, when there is one. Usually an `Error`, but a rejected
     * promise can carry anything.
     */
    error?: unknown;
};

/**
 * The default export of the module that a desktop config's `mainProcessModulePath` points at. The
 * module is bundled into the Electron main process and evaluated before the app starts, so it can
 * also initialize an error tracker like `@sentry/electron/main`.
 *
 * @category Main
 */
export type DesktopMainProcessModule = {
    /**
     * Called after each entry is written to `game.log`, including info entries. Errors it throws or
     * rejects with are written to `game.log` instead of reaching the app.
     */
    onLog?: ((entry: Readonly<AppLogEntry>) => MaybePromise<void>) | undefined;
};

/**
 * A log file that survives crashes, for debugging a packaged game after the fact.
 *
 * @category Internal
 */
export type AppLog = ReturnType<typeof createAppLog>;

/**
 * Same as `extractErrorMessage` but prefers an `Error`'s stack trace.
 *
 * @category Internal
 */
export function toErrorText(error: unknown) {
    return error instanceof Error ? error.stack || error.message : extractErrorMessage(error);
}

/**
 * Opens a log file for appending. When the file already exceeds `maxSize`, it is first moved to
 * `<name>.old.<ext>`, replacing any older one, so the log never grows without bound but the run
 * before a crash is still readable.
 *
 * @category Internal
 */
export function createAppLog({
    logFilePath,
    maxSize,
    onLog,
}: Readonly<{
    logFilePath: string;
    maxSize: Readonly<AnyByteSize>;
    onLog?: DesktopMainProcessModule['onLog'];
}>) {
    mkdirSync(dirname(logFilePath), {
        recursive: true,
    });

    if (
        existsSync(logFilePath) &&
        statSync(logFilePath).size >
            convertByteSize(maxSize, {
                bytes: true,
            }).bytes
    ) {
        renameSync(logFilePath, logFilePath.replace(/(\.[^./]+)?$/, '.old$1'));
    }

    function appendLine({level, message, error}: Readonly<Omit<AppLogEntry, 'source'>>) {
        /** Synchronous so the line is on disk even if the process crashes right after. */
        try {
            appendFileSync(
                logFilePath,
                `${getNowInIsoString()} [${level}] ${
                    error == undefined
                        ? message
                        : [
                              message,
                              toErrorText(error),
                          ].join(': ')
                }\n`,
            );
        } catch {
            /**
             * There's nowhere left to report this, and throwing here would crash the app from
             * inside its own `uncaughtException` handler.
             */
        }
    }

    function logHandlerFailure(error: unknown) {
        /** Not passed back to `onLog`, which could fail the same way forever. */
        appendLine({
            level: AppLogLevel.Error,
            message: 'The log handler failed',
            error,
        });
    }

    return {
        logFilePath,
        /** Appends one line to the log file, then passes the entry to `onLog`. */
        write(this: void, entry: Readonly<AppLogEntry>) {
            appendLine(entry);

            try {
                Promise.resolve(onLog?.(entry)).catch(logHandlerFailure);
            } catch (error) {
                logHandlerFailure(error);
            }
        },
    };
}
