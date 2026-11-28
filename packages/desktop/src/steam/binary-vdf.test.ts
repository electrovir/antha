import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {parseBinaryVdf, toBinaryVdf} from './binary-vdf.js';

function encodeInt32(value: number) {
    const bytes = Buffer.alloc(4);
    bytes.writeInt32LE(value);
    return bytes;
}

function encodeUint64(value: bigint) {
    const bytes = Buffer.alloc(8);
    bytes.writeBigUInt64LE(value);
    return bytes;
}

/** Laid out the way Steam writes `shortcuts.vdf`. */
const shortcutsFileBytes = Buffer.concat([
    Buffer.from('\x00shortcuts\x00'),
    Buffer.from('\x000\x00'),
    Buffer.from('\x02appid\x00'),
    encodeInt32(-123_456),
    Buffer.from('\x01AppName\x00Café\x00'),
    Buffer.from('\x07LastPlayTime\x00'),
    encodeUint64(2n ** 63n),
    Buffer.from('\x00tags\x00\x08'),
    Buffer.from('\x08\x08\x08'),
]);

describe(parseBinaryVdf.name, () => {
    it('reads every value type', () => {
        assert.deepEquals(parseBinaryVdf(shortcutsFileBytes), {
            shortcuts: {
                0: {
                    appid: -123_456,
                    AppName: 'Café',
                    LastPlayTime: 2n ** 63n,
                    tags: {},
                },
            },
        });
    });
    it('rejects an unknown value type', () => {
        assert.throws(() => parseBinaryVdf(Buffer.from('\x05key\x00')), {
            matchMessage: 'unexpected byte 5 at byte 0',
        });
    });
    it('rejects a truncated file', () => {
        assert.throws(() => parseBinaryVdf(Buffer.from('\x01key')), {
            matchMessage: 'unterminated string at byte 1',
        });
    });
});

describe(toBinaryVdf.name, () => {
    it('writes the bytes it read', () => {
        assert.deepEquals(toBinaryVdf(parseBinaryVdf(shortcutsFileBytes)), shortcutsFileBytes);
    });
});
