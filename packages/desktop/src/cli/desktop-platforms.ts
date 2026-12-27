// cspell:words koffi
import {OperatingSystem} from '@augment-vir/node';
import {CpuArchitecture} from '../steamworks/steamworks-library.js';

/**
 * What each packaged platform is built for.
 *
 * @category Internal
 */
export const desktopPlatforms: Readonly<
    Record<
        OperatingSystem,
        {
            architectures: ReadonlyArray<CpuArchitecture>;
            /** Node's `process.platform`, which koffi names its native modules after. */
            nodePlatform: string;
            /** Whether apps need koffi's native module even without Steam's library. */
            alwaysNeedsKoffi: boolean;
        }
    >
> = {
    [OperatingSystem.Linux]: {
        architectures: [
            CpuArchitecture.X64,
            CpuArchitecture.Arm64,
        ],
        nodePlatform: 'linux',
        /** For controller rumble. */
        alwaysNeedsKoffi: true,
    },
    [OperatingSystem.Mac]: {
        architectures: [
            CpuArchitecture.Arm64,
        ],
        nodePlatform: 'darwin',
        alwaysNeedsKoffi: false,
    },
    [OperatingSystem.Windows]: {
        architectures: [
            CpuArchitecture.X64,
            CpuArchitecture.Arm64,
        ],
        nodePlatform: 'win32',
        alwaysNeedsKoffi: false,
    },
};
