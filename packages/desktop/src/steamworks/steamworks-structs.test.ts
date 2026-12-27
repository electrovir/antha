// cspell:words koffi offsetof
import {assert} from '@augment-vir/assert';
import {OperatingSystem} from '@augment-vir/node';
import {describe, it} from '@augment-vir/test';
import koffi from 'koffi';
import {createSteamworksStructTypes, findCallbackName} from './steamworks-structs.js';

describe(createSteamworksStructTypes.name, () => {
    /** The sizes come from compiling the SDK's own headers for each platform's packing. */
    it('packs structs tighter outside of Windows', () => {
        function getSizes(operatingSystem: OperatingSystem) {
            const {callbacks, structs} = createSteamworksStructTypes(koffi, operatingSystem);

            return {
                callbackMessage: koffi.sizeof(structs.CallbackMessage),
                leaderboardEntry: koffi.sizeof(structs.LeaderboardEntry),
                workshopItemDetails: koffi.sizeof(structs.WorkshopItemDetails),
                callCompleted: koffi.sizeof(callbacks.SteamAPICallCompleted),
            };
        }

        assert.deepEquals(getSizes(OperatingSystem.Mac), getSizes(OperatingSystem.Linux));
        assert.deepEquals(
            [
                getSizes(OperatingSystem.Linux),
                getSizes(OperatingSystem.Windows),
            ],
            [
                {
                    callbackMessage: 20,
                    leaderboardEntry: 28,
                    workshopItemDetails: 9772,
                    callCompleted: 16,
                },
                {
                    callbackMessage: 24,
                    leaderboardEntry: 32,
                    workshopItemDetails: 9784,
                    callCompleted: 16,
                },
            ],
        );
    });
    it('decodes text and byte arrays', () => {
        const {structs} = createSteamworksStructTypes(koffi, OperatingSystem.Linux);
        const buffer = Buffer.alloc(koffi.sizeof(structs.WorkshopItemDetails));
        buffer.writeBigUInt64LE(2n ** 63n);
        buffer.write('My level', koffi.offsetof(structs.WorkshopItemDetails, 'title'));

        const {itemId, title} = koffi.decode(buffer, structs.WorkshopItemDetails);

        assert.deepEquals(
            {
                itemId,
                title,
            },
            {
                itemId: 2n ** 63n,
                title: 'My level',
            },
        );
    });
});

describe(findCallbackName.name, () => {
    it('ignores callbacks this package has no use for', () => {
        assert.deepEquals(
            [
                findCallbackName(703),
                findCallbackName(1),
            ],
            [
                'SteamAPICallCompleted',
                undefined,
            ],
        );
    });
});
