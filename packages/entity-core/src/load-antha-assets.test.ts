import {AssetLoader} from '@antha/asset';
import {type AudioPlayer, type AudioSetupParams} from '@antha/audio';
import {assert} from '@augment-vir/assert';
import {type SelectFrom} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {createTestSuite} from './entity-store.mock.js';
import {loadAnthaAssets} from './load-antha-assets.js';

describe(loadAnthaAssets.name, () => {
    it('loads entity assets, audio files, and additional assets', async () => {
        const loadedResourceNames: string[] = [];
        const assetLoader = new AssetLoader();
        const {defineEntity} = createTestSuite();

        const AssetEntity = defineEntity({
            key: 'AssetEntity',
            assets: {
                entityAsset: {
                    maxProgress: 1,
                    load({incrementProgressCallback}) {
                        loadedResourceNames.push('entity');
                        incrementProgressCallback();
                        return {
                            value: undefined,
                        };
                    },
                },
            },
        });

        const audioFiles = [
            {
                sources: 'audio-file',
            },
        ] satisfies ReadonlyArray<Readonly<AudioSetupParams>>;
        const audioPlayer = {
            async loadFiles(files, options = {}) {
                loadedResourceNames.push(options.serial ? 'audio serial' : 'audio parallel');
                await options.progressCallback?.({
                    finished: true,
                    loaded: files.length,
                    total: files.length,
                });
                return [];
            },
        } satisfies SelectFrom<AudioPlayer, {loadFiles: true}>;

        await loadAnthaAssets({
            assetLoader,
            assets: [
                {
                    assetName: 'Additional asset',
                    maxProgress: 1,
                    load({incrementProgressCallback}) {
                        loadedResourceNames.push('additional');
                        incrementProgressCallback();
                        return {
                            value: undefined,
                        };
                    },
                },
            ],
            audio: {
                audioPlayer,
                files: audioFiles,
                serial: true,
            },
            entities: [AssetEntity],
        });

        assert.deepEquals(loadedResourceNames.toSorted(), [
            'additional',
            'audio serial',
            'entity',
        ]);
    });

    it('loads no assets when optional inputs are omitted', async () => {
        const loadedAssets = await loadAnthaAssets({
            assetLoader: new AssetLoader(),
        });

        assert.deepEquals(loadedAssets, []);
    });
});
