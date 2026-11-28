import {OperatingSystem, SteamImage, type DesktopConfig} from '@antha/desktop';

export default {
    appId: 'com.electrovir.antha-demos',
    productName: 'Antha Demos',
    webDir: 'dist',
    outputDir: 'dist-desktop',
    viteConfigPath: 'configs/vite.config.ts',
    appIcons: {
        [OperatingSystem.Linux]: 'app-icons/linux.png',
        [OperatingSystem.Mac]: 'app-icons/mac.png',
        [OperatingSystem.Windows]: 'app-icons/windows.png',
    },
    steam: {
        images: {
            [SteamImage.Cover]: 'steam-art/cover.png',
            [SteamImage.WideCover]: 'steam-art/wide-cover.png',
            [SteamImage.Hero]: 'steam-art/hero.png',
            [SteamImage.Logo]: 'steam-art/logo.png',
            [SteamImage.Icon]: 'steam-art/icon.png',
        },
    },
} satisfies DesktopConfig;
