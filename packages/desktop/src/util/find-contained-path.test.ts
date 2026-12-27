import {describe, itCases} from '@augment-vir/test';
import {resolve} from 'node:path';
import {findContainedPath} from './find-contained-path.js';

describe(findContainedPath.name, () => {
    const dirPath = resolve('/games/item');

    itCases(findContainedPath, [
        {
            it: 'resolves a nested path',
            input: {
                dirPath,
                path: 'levels/../levels/one.json',
            },
            expect: resolve('/games/item/levels/one.json'),
        },
        {
            it: 'keeps a file whose name starts with two dots',
            input: {
                dirPath,
                path: '..hidden.txt',
            },
            expect: resolve('/games/item/..hidden.txt'),
        },
        {
            it: 'rejects a parent',
            input: {
                dirPath,
                path: '../other/one.json',
            },
            expect: undefined,
        },
        {
            it: 'rejects a sibling that shares the prefix',
            input: {
                dirPath,
                path: resolve('/games/item-2/one.json'),
            },
            expect: undefined,
        },
    ]);
});
