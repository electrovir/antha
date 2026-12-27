import {isAbsolute, relative, resolve, sep} from 'node:path';

/**
 * Same as `path.resolve` but `undefined` when the result is outside of `dirPath`. This doesn't look
 * at symlinks.
 *
 * @category Internal
 */
export function findContainedPath({
    dirPath,
    path,
}: Readonly<{
    dirPath: string;
    path: string;
}>) {
    const resolvedPath = resolve(dirPath, path);
    const relativePath = relative(dirPath, resolvedPath);

    return relativePath === '..' || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)
        ? undefined
        : resolvedPath;
}
