import {type MaybePromise} from '@augment-vir/common';
import {mkdir, mkdtemp, rm} from 'node:fs/promises';
import {join, resolve} from 'node:path';

const notCommittedDirPath = resolve(import.meta.dirname, '..', '..', '..', '..', '.not-committed');

/**
 * Runs `callback` with a new empty directory inside the repo's `.not-committed` directory, then
 * deletes that directory even when `callback` throws.
 *
 * @category Internal
 */
export async function withScratchDir<T>(
    prefix: string,
    callback: (scratchDirPath: string) => MaybePromise<T>,
) {
    await mkdir(notCommittedDirPath, {
        recursive: true,
    });
    const scratchDirPath = await mkdtemp(join(notCommittedDirPath, prefix));

    try {
        return await callback(scratchDirPath);
    } finally {
        await rm(scratchDirPath, {
            force: true,
            recursive: true,
        });
    }
}
