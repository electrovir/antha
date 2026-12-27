/* node:coverage disable: this only calls Steam. */
import {type SteamApi} from '@antha/steam';
import {assert} from '@augment-vir/assert';
import {createArray} from '@augment-vir/common';
import {createOutputBuffer} from '../native-buffers.js';
import {
    type SteamMethodImplementations,
    type SteamworksContext,
} from '../steam-method-implementations.js';

/**
 * Implements `steam.cloud`.
 *
 * @category Internal
 */
export function createCloudMethods({
    steamworks: {
        functions: {SteamRemoteStorage},
    },
}: Readonly<SteamworksContext>): SteamMethodImplementations<SteamApi['cloud']> {
    return {
        isEnabled() {
            return (
                SteamRemoteStorage.IsCloudEnabledForAccount() &&
                SteamRemoteStorage.IsCloudEnabledForApp()
            );
        },
        listFiles() {
            return createArray(SteamRemoteStorage.GetFileCount(), (index) => {
                const byteSize = createOutputBuffer('int32');

                return {
                    path: SteamRemoteStorage.GetFileNameAndSize(index, byteSize) || '',
                    byteSize: byteSize.readInt32LE(),
                };
            });
        },
        readFile({path}) {
            if (!SteamRemoteStorage.FileExists(path)) {
                return undefined;
            }

            const data = new Uint8Array(SteamRemoteStorage.GetFileSize(path));
            assert.strictEquals(
                SteamRemoteStorage.FileRead(path, data, data.length),
                data.length,
                `Steam failed to read all of '${path}'.`,
            );

            return data;
        },
        writeFile({data, path}) {
            assert.isTrue(
                SteamRemoteStorage.FileWrite(path, data, data.length),
                `Steam Cloud refused to save '${path}'. It may be empty, or the game may be out of quota.`,
            );
        },
        deleteFile({path}) {
            assert.isTrue(
                SteamRemoteStorage.FileDelete(path) || !SteamRemoteStorage.FileExists(path),
                `Steam Cloud failed to delete '${path}'.`,
            );
        },
    };
}
