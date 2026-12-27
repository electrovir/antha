// cspell:words libsteam linuxarm redistributable
import {OperatingSystem} from '@augment-vir/node';

/**
 * Processor types that desktop apps are built for. The values match `process.arch`.
 *
 * @category Internal
 */
export enum CpuArchitecture {
    Arm64 = 'arm64',
    X64 = 'x64',
}

/**
 * The directory inside Valve's Steamworks SDK that holds its libraries.
 *
 * @category Internal
 */
export const steamworksSdkLibrariesDirName = 'redistributable_bin';

/**
 * Each platform's Steam library, relative to the SDK's {@link steamworksSdkLibrariesDirName}.
 * `undefined` where Valve ships no library.
 *
 * @category Internal
 */
export const steamworksLibraryPaths: Readonly<
    Record<OperatingSystem, Readonly<Record<CpuArchitecture, string | undefined>>>
> = {
    [OperatingSystem.Linux]: {
        [CpuArchitecture.Arm64]: 'linuxarm64/libsteam_api.so',
        [CpuArchitecture.X64]: 'linux64/libsteam_api.so',
    },
    [OperatingSystem.Mac]: {
        [CpuArchitecture.Arm64]: 'osx/libsteam_api.dylib',
        [CpuArchitecture.X64]: 'osx/libsteam_api.dylib',
    },
    [OperatingSystem.Windows]: {
        [CpuArchitecture.Arm64]: undefined,
        [CpuArchitecture.X64]: 'win64/steam_api64.dll',
    },
};
