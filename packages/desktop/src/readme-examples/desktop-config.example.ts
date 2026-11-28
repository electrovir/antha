import {OperatingSystem, SteamImage, type DesktopConfig} from '@antha/desktop';

export default {
    appId: 'io.github.my-name.my-game',
    productName: 'My Game',
    webDir: 'dist',
    outputDir: 'dist-desktop',
    viteConfigPath: 'configs/vite.config.ts',
    appIcons: {
        [OperatingSystem.Linux]: 'art/linux-icon.png',
        [OperatingSystem.Mac]: 'art/mac-icon.png',
        [OperatingSystem.Windows]: 'art/windows-icon.png',
    },
    steam: {
        images: {
            [SteamImage.Cover]: 'art/cover.png',
            [SteamImage.WideCover]: 'art/wide-cover.png',
            [SteamImage.Hero]: 'art/hero.png',
            [SteamImage.Logo]: 'art/logo.png',
            [SteamImage.Icon]: 'art/icon.png',
        },
    },
} satisfies DesktopConfig;
