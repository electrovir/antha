import {defineConfig} from '@virmator/frontend/configs/vite.config.base.js';
import {join, resolve} from 'node:path';

export default defineConfig(
    {
        forGitHubPages: !!process.env.FOR_GITHUB_PAGES,
        packageDirPath: resolve(import.meta.dirname, '..'),
    },
    (baseConfig) => {
        return {
            ...baseConfig,
            base: process.env.FOR_GITHUB_PAGES
                ? join(baseConfig.base || '', 'demo')
                : baseConfig.base,
        };
    },
);
