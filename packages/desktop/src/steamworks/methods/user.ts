/* node:coverage disable: this only calls Steam. */
import {type SteamApi, SteamAvatarSize} from '@antha/steam';
import {assert} from '@augment-vir/assert';
import {createArray} from '@augment-vir/common';
import {createOutputBuffer} from '../native-buffers.js';
import {
    type SteamMethodImplementations,
    type SteamworksContext,
} from '../steam-method-implementations.js';
import {assertSteamSuccess} from '../steam-result.js';
import {loadSteamUser, toSteamUser} from '../steam-users.js';
import {type NativeInteger, type SteamworksFunctions} from '../steamworks-functions.js';

/** Steam's `k_EFriendFlagImmediate`, for people who are actually friends. */
const realFriends = 4;
/** Steam's `k_EPersonaStateOffline`. Every other state is some form of online. */
const offlineState = 0;
/** What Steam's avatar functions return while the image is still downloading. */
const loadingImageId = -1;

const avatarFunctionNames = {
    [SteamAvatarSize.Small]: 'GetSmallFriendAvatar',
    [SteamAvatarSize.Medium]: 'GetMediumFriendAvatar',
    [SteamAvatarSize.Large]: 'GetLargeFriendAvatar',
} as const satisfies Record<SteamAvatarSize, keyof SteamworksFunctions['SteamFriends']>;

/**
 * Implements `steam.user`.
 *
 * @category Internal
 */
export function createUserMethods(
    context: Readonly<SteamworksContext>,
): SteamMethodImplementations<SteamApi['user']> {
    const {SteamFriends, SteamUser, SteamUtils} = context.steamworks.functions;

    async function loadAvatarImageId({
        size,
        userId,
    }: Readonly<{
        size: SteamAvatarSize;
        userId: NativeInteger;
    }>) {
        const imageId = SteamFriends[avatarFunctionNames[size]](userId);

        if (imageId !== loadingImageId) {
            return imageId;
        }

        const loadedAvatar = await context.dispatcher.waitForCallback({
            name: 'AvatarImageLoaded',
            isMatch(avatar) {
                return BigInt(avatar.userId) === BigInt(userId);
            },
            timeout: {
                seconds: 15,
            },
        });
        assert.isDefined(loadedAvatar, 'Steam took too long to load an avatar.');

        return SteamFriends[avatarFunctionNames[size]](userId);
    }

    return {
        getCurrentUser() {
            return toSteamUser(context, SteamUser.GetSteamID());
        },
        async getUser({userId}) {
            await loadSteamUser(context, {
                isAvatarNeeded: false,
                userId: BigInt(userId),
            });
            return toSteamUser(context, BigInt(userId));
        },
        listFriends() {
            return createArray(SteamFriends.GetFriendCount(realFriends), (index) => {
                const friendId = SteamFriends.GetFriendByIndex(index, realFriends);

                return {
                    ...toSteamUser(context, friendId),
                    isOnline: SteamFriends.GetFriendPersonaState(friendId) !== offlineState,
                };
            });
        },
        async getAvatar({size, userId}) {
            await loadSteamUser(context, {
                isAvatarNeeded: true,
                userId: BigInt(userId),
            });
            const imageId = await loadAvatarImageId({
                size,
                userId: BigInt(userId),
            });
            const width = createOutputBuffer('uint32');
            const height = createOutputBuffer('uint32');

            /** Zero means the player has no avatar. */
            if (!imageId || !SteamUtils.GetImageSize(imageId, width, height)) {
                return undefined;
            }

            const pixels = new Uint8Array(width.readUInt32LE() * height.readUInt32LE() * 4);
            assert.isTrue(
                SteamUtils.GetImageRGBA(imageId, pixels, pixels.length),
                'Steam failed to read an avatar.',
            );

            return {
                width: width.readUInt32LE(),
                height: height.readUInt32LE(),
                pixels,
            };
        },
        async createAuthTicket({serviceName}) {
            const newTicketId = SteamUser.GetAuthTicketForWebApi(serviceName);
            assert.isTruthy(newTicketId, 'Steam refused to create an auth ticket.');

            try {
                const response = await context.dispatcher.waitForCallback({
                    name: 'GetTicketForWebApiResponse',
                    isMatch({ticketId}) {
                        return ticketId === newTicketId;
                    },
                    timeout: {
                        seconds: 30,
                    },
                });
                assert.isDefined(response, 'Steam took too long to create an auth ticket.');
                assertSteamSuccess(response.result, 'Steam failed to create an auth ticket');

                return {
                    ticketId: newTicketId,
                    hexTicket: Buffer.from(
                        response.ticket.subarray(0, response.ticketByteCount),
                    ).toString('hex'),
                };
            } catch (error) {
                SteamUser.CancelAuthTicket(newTicketId);
                throw error;
            }
        },
        cancelAuthTicket({ticketId}) {
            SteamUser.CancelAuthTicket(ticketId);
        },
    };
}
