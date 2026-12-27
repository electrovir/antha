import {assert, assertWrap} from '@augment-vir/assert';
import {getObjectTypedEntries} from '@augment-vir/common';
import {mkdir, readdir, readFile, realpath, stat, writeFile} from 'node:fs/promises';
import {basename, dirname, join, relative, sep} from 'node:path';
import {findContainedPath} from '../util/find-contained-path.js';

/**
 * Lists every file of an installed Workshop item, with `/` separators on every platform.
 *
 * @category Internal
 */
export async function listWorkshopFiles(installPath: string) {
    /** Items made with Steam's oldest Workshop API are one file instead of a directory. */
    if ((await stat(installPath)).isFile()) {
        return [
            basename(installPath),
        ];
    }

    return (
        await readdir(installPath, {
            recursive: true,
            withFileTypes: true,
        })
    )
        .filter((entry) => entry.isFile())
        .map((entry) => {
            return relative(installPath, join(entry.parentPath, entry.name)).replaceAll(sep, '/');
        })
        .toSorted();
}

/**
 * Reads one of the files from {@link listWorkshopFiles}. Rejects for anything outside of the item,
 * including through a symlink, because another player made the item.
 *
 * @category Internal
 */
export async function readWorkshopFile({
    installPath,
    path,
}: Readonly<{
    installPath: string;
    path: string;
}>) {
    const realInstallPath = await realpath(installPath);
    const dirPath = (await stat(realInstallPath)).isFile()
        ? dirname(realInstallPath)
        : realInstallPath;
    const failureMessage = `The Workshop item has no '${path}' file.`;
    const containedPath = assertWrap.isDefined(
        findContainedPath({
            dirPath,
            path,
        }),
        failureMessage,
    );
    const filePath = await realpath(containedPath).catch(() => {
        throw new Error(failureMessage);
    });
    /** An item that is one file sits beside unrelated files. */
    assert.isTrue(
        dirPath === realInstallPath
            ? !!findContainedPath({
                  dirPath,
                  path: filePath,
              })
            : filePath === realInstallPath,
        failureMessage,
    );

    return new Uint8Array(await readFile(filePath));
}

/**
 * Writes files for Steam to upload as a Workshop item. Keys are paths relative to `dirPath`.
 *
 * @category Internal
 */
export async function writeWorkshopFiles({
    dirPath,
    files,
}: Readonly<{
    dirPath: string;
    files: Readonly<Record<string, Uint8Array>>;
}>) {
    await Promise.all(
        getObjectTypedEntries(files).map(
            async ([
                path,
                data,
            ]) => {
                const filePath = assertWrap.isDefined(
                    findContainedPath({
                        dirPath,
                        path,
                    }),
                    `Invalid Workshop file path: '${path}'.`,
                );
                await mkdir(dirname(filePath), {
                    recursive: true,
                });
                await writeFile(filePath, data);
            },
        ),
    );
}

/** The first bytes of each image format that the Workshop accepts. */
const previewImageSignatures: Readonly<Record<string, ReadonlyArray<number>>> = {
    '.gif': [
        0x47,
        0x49,
        0x46,
    ],
    '.jpg': [
        0xff,
        0xd8,
        0xff,
    ],
    '.png': [
        0x89,
        0x50,
        0x4e,
        0x47,
    ],
};

/**
 * Picks the file extension for an image the Workshop accepts. Throws for any other data.
 *
 * @category Internal
 */
export function getPreviewImageExtension(image: Readonly<Uint8Array>) {
    const [extension] =
        getObjectTypedEntries(previewImageSignatures).find(
            ([
                ,
                signature,
            ]) => {
                return signature.every((byte, index) => image[index] === byte);
            },
        ) || [];

    return assertWrap.isDefined(
        extension,
        'A Workshop preview image must be a JPG, PNG, or GIF file.',
    );
}
