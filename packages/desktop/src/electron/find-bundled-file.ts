import {wrapInTry} from '@augment-vir/common';
import {stat} from 'node:fs/promises';
import {join} from 'node:path';
import {parseUrl} from 'url-vir';
import {findContainedPath} from '../util/find-contained-path.js';

/**
 * Find the file that a request into a desktop app's web directory should be answered with. Any path
 * that isn't a file falls back to `index.html` so single-page-app routes load the game.
 *
 * @category Internal
 * @returns `undefined` when the request escapes `webDirPath` or has a malformed percent escape.
 */
export async function findBundledFilePath({
    requestUrl,
    webDirPath,
}: Readonly<{
    requestUrl: string;
    webDirPath: string;
}>) {
    const decodedPath = wrapInTry(() => decodeURIComponent(parseUrl(requestUrl).pathname), {
        fallbackValue: undefined,
    });

    if (decodedPath == undefined) {
        return undefined;
    }

    const requestedFilePath = findContainedPath({
        dirPath: webDirPath,
        path: `.${decodedPath}`,
    });

    if (!requestedFilePath) {
        return undefined;
    }

    const isFile = (await stat(requestedFilePath).catch(() => undefined))?.isFile();

    return isFile ? requestedFilePath : join(webDirPath, 'index.html');
}
