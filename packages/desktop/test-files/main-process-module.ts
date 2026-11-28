import {AppLogLevel, type DesktopMainProcessModule} from '../src/index.js';

export default {
    onLog({level, message}) {
        if (level === AppLogLevel.Error) {
            globalThis.reportError(new Error(`test main process module: ${message}`));
        }
    },
} satisfies DesktopMainProcessModule;
