import {check} from '@augment-vir/assert';
import {getObjectTypedEntries} from '@augment-vir/common';

/**
 * A value in Steam's binary VDF format. Numbers are 32-bit ints and bigints are unsigned 64-bit
 * ints, so each round-trips to the same type it was read as.
 *
 * @category Internal
 */
export type BinaryVdfValue = string | number | bigint | BinaryVdfMap;

/**
 * A key-value map in Steam's binary VDF format, such as the contents of `shortcuts.vdf`.
 *
 * @category Internal
 */
export type BinaryVdfMap = {
    [key: string]: BinaryVdfValue;
};

enum BinaryVdfType {
    Map = 0,
    String = 1,
    Int32 = 2,
    Uint64 = 7,
    MapEnd = 8,
}

type ReadResult<Value> = {
    value: Value;
    offset: number;
};

const valueReaders: Record<
    Exclude<BinaryVdfType, BinaryVdfType.MapEnd>,
    (buffer: Readonly<Buffer>, offset: number) => ReadResult<BinaryVdfValue>
> = {
    [BinaryVdfType.Map]: readMap,
    [BinaryVdfType.String]: readString,
    [BinaryVdfType.Int32](buffer, offset) {
        return {
            value: buffer.readInt32LE(offset),
            offset: offset + 4,
        };
    },
    [BinaryVdfType.Uint64](buffer, offset) {
        return {
            value: buffer.readBigUInt64LE(offset),
            offset: offset + 8,
        };
    },
};

function readString(buffer: Readonly<Buffer>, offset: number) {
    const end = buffer.indexOf(0, offset);

    if (end === -1) {
        throw new Error(`Invalid binary VDF: unterminated string at byte ${offset}.`);
    }

    return {
        value: buffer.toString('utf8', offset, end),
        offset: end + 1,
    };
}

/** Annotated because this is recursive. */
function readMap(buffer: Readonly<Buffer>, offset: number): ReadResult<BinaryVdfMap> {
    const type = buffer[offset];

    if (!check.isEnumValue(type, BinaryVdfType)) {
        throw new Error(`Invalid binary VDF: unexpected byte ${String(type)} at byte ${offset}.`);
    } else if (type === BinaryVdfType.MapEnd) {
        return {
            value: {},
            offset: offset + 1,
        };
    }

    const key = readString(buffer, offset + 1);
    const entry = valueReaders[type](buffer, key.offset);
    const rest = readMap(buffer, entry.offset);

    return {
        value: {
            [key.value]: entry.value,
            ...rest.value,
        },
        offset: rest.offset,
    };
}

/**
 * Parses a binary VDF file, the format Steam uses for `shortcuts.vdf`.
 *
 * @category Internal
 */
export function parseBinaryVdf(buffer: Readonly<Buffer>) {
    return readMap(buffer, 0).value;
}

/** Annotated because this is recursive. */
function encodeEntry(key: string | number, value: Readonly<BinaryVdfValue>): Buffer {
    const keyBytes = Buffer.from(`${key}\0`);

    if (check.isString(value)) {
        return Buffer.concat([
            Buffer.of(BinaryVdfType.String),
            keyBytes,
            Buffer.from(`${value}\0`),
        ]);
    } else if (check.isNumber(value)) {
        const valueBytes = Buffer.alloc(4);
        valueBytes.writeInt32LE(value);
        return Buffer.concat([
            Buffer.of(BinaryVdfType.Int32),
            keyBytes,
            valueBytes,
        ]);
    } else if (check.isBigInt(value)) {
        const valueBytes = Buffer.alloc(8);
        valueBytes.writeBigUInt64LE(value);
        return Buffer.concat([
            Buffer.of(BinaryVdfType.Uint64),
            keyBytes,
            valueBytes,
        ]);
    } else {
        return Buffer.concat([
            Buffer.of(BinaryVdfType.Map),
            keyBytes,
            toBinaryVdf(value),
        ]);
    }
}

/**
 * Encodes a map in the binary VDF format, the inverse of {@link parseBinaryVdf}.
 *
 * @category Internal
 */
export function toBinaryVdf(map: Readonly<BinaryVdfMap>): Buffer {
    return Buffer.concat([
        ...getObjectTypedEntries(map).map(
            ([
                key,
                value,
            ]) => encodeEntry(key, value),
        ),
        Buffer.of(BinaryVdfType.MapEnd),
    ]);
}
