import {stat} from 'node:fs/promises';
import {isAbsolute, join, relative, resolve} from 'node:path';
import {parseUrl} from 'url-vir';

/**
 * Find the file that a request into a desktop app's web directory should be answered with. Any path
 * that isn't a file falls back to `index.html` so single-page-app routes load the game.
 *
 * @category Internal
 * @returns `undefined` when the request escapes `webDirPath`.
 */
export async function findBundledFilePath({
    requestUrl,
    webDirPath,
}: Readonly<{
    requestUrl: string;
    webDirPath: string;
}>) {
    const requestedFilePath = resolve(
        webDirPath,
        `.${decodeURIComponent(parseUrl(requestUrl).pathname)}`,
    );
    const relativeFilePath = relative(webDirPath, requestedFilePath);

    if (relativeFilePath.startsWith('..') || isAbsolute(relativeFilePath)) {
        return undefined;
    }

    const isFile = (await stat(requestedFilePath).catch(() => undefined))?.isFile();

    return isFile ? requestedFilePath : join(webDirPath, 'index.html');
}
