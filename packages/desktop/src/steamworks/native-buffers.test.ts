// cspell:words héllo
import {assert} from '@augment-vir/assert';
import {describe, it, itCases} from '@augment-vir/test';
import {createOutputBuffer, readNativeText, toUint64Array} from './native-buffers.js';

describe(createOutputBuffer.name, () => {
    it('fits each value type', () => {
        const wideBuffer = createOutputBuffer('uint64');
        const narrowBuffer = createOutputBuffer('float');
        wideBuffer.writeBigUInt64LE(2n ** 64n - 1n);
        narrowBuffer.writeFloatLE(0.5);

        assert.deepEquals(
            [
                wideBuffer.readBigUInt64LE(),
                narrowBuffer.readFloatLE(),
            ],
            [
                2n ** 64n - 1n,
                0.5,
            ],
        );
    });
});

describe(readNativeText.name, () => {
    itCases(readNativeText, [
        {
            it: 'stops at the null character',
            input: Buffer.from('héllo\0left over'),
            expect: 'héllo',
        },
        {
            it: 'reads a full buffer',
            input: Buffer.from('hello'),
            expect: 'hello',
        },
    ]);
});

describe(toUint64Array.name, () => {
    it('keeps every digit', () => {
        assert.deepEquals(
            [
                ...toUint64Array([
                    '18446744073709551615',
                    5,
                    6n,
                ]),
            ],
            [
                18_446_744_073_709_551_615n,
                5n,
                6n,
            ],
        );
    });
});
