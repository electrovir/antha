import {wrapInTry} from '@augment-vir/common';
import {stat} from 'node:fs/promises';
import {isAbsolute, join, relative, resolve} from 'node:path';
import {parseUrl} from 'url-vir';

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

    const requestedFilePath = resolve(webDirPath, `.${decodedPath}`);
    const relativeFilePath = relative(webDirPath, requestedFilePath);

    if (relativeFilePath.startsWith('..') || isAbsolute(relativeFilePath)) {
        return undefined;
    }

    const isFile = (await stat(requestedFilePath).catch(() => undefined))?.isFile();

    return isFile ? requestedFilePath : join(webDirPath, 'index.html');
}
