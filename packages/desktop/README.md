# @antha/desktop

Packages a web game as a fullscreen [Electron](https://www.electronjs.org) desktop app. Built for [Antha](https://www.npmjs.com/package/@antha/engine) games but works with any web build that has an `index.html`.

Packaged apps run on Linux (x64, such as the Steam Deck, and arm64), Apple Silicon Macs, and Windows (x64 and arm64).

## Install

```sh
npm i -D @antha/desktop
```

## Config

Create a config file. Every path in it is relative to the directory the CLI runs from (normally your game's package directory).

<!-- example-link: src/readme-examples/desktop-config.example.ts -->

```TypeScript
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
```

## CLI

Open the game in the fullscreen desktop window without packaging it. When `viteConfigPath` is set, this starts a Vite dev server with that config and opens the window on it, so hot reloading works. Otherwise it loads the built `webDir`:

```sh
npx antha-desktop dev ./desktop.config.ts
```

Package the game (build its `webDir` first):

```sh
npx antha-desktop build ./desktop.config.ts
```

This packages the game for every platform this machine can build, then lists where each one went: Linux app folders in `<name>-linux-x64.tar.gz` (for the Steam Deck) and `<name>-linux-arm64.tar.gz`, an Apple Silicon `.app` in `<name>-mac.zip`, and Windows app folders in `<name>-windows-x64.zip` and `<name>-windows-arm64.zip`. Only a Mac can build the Mac app, and Windows can't build the Linux app. Add `--platform linux`, `--platform mac`, or `--platform windows` to package for just that one. The Mac app is signed without a certificate, so macOS blocks a downloaded copy until the player allows it in System Settings → Privacy & Security → Open Anyway.

The app version comes from the `package.json` in the directory the CLI runs from, and is `0.0.0` when that has no version.

## Release builds

To attach all three packaged apps to each GitHub release, add this as `.github/workflows/desktop-builds.yml`. It assumes a `build:desktop` npm script that builds the web game and then runs `antha-desktop build`, and an `outputDir` of `dist-desktop`:

```yaml
name: desktop-builds

on:
    release:
        types:
            - published

permissions:
    contents: read

jobs:
    desktop-builds:
        # Only macOS can build all three platforms.
        runs-on: macos-latest
        steps:
            - uses: actions/checkout@v4.1.7
              with:
                  persist-credentials: false
            - uses: actions/setup-node@v4.0.3
              with:
                  node-version-file: '.nvmrc'
                  cache: 'npm'
            - run: npm ci
            - run: npm run build:desktop
            - uses: actions/upload-artifact@v7.0.2
              with:
                  name: desktop-builds
                  path: |
                      dist-desktop/*.zip
                      dist-desktop/*.tar.gz
                  if-no-files-found: error
    desktop-upload:
        # Kept apart from the build so dependency code never runs with a token that can write.
        needs: desktop-builds
        runs-on: ubuntu-latest
        permissions:
            contents: write
        steps:
            - uses: actions/download-artifact@v8.0.2
              with:
                  name: desktop-builds
                  path: desktop-builds
            - run: gh release upload "${{ github.event.release.tag_name }}" desktop-builds/* --clobber --repo "$GITHUB_REPOSITORY"
              env:
                  GH_TOKEN: ${{ github.token }}
```

If the game also deploys to GitHub Pages, don't set `forGitHubPages: true` in its Vite config. On CI that prefixes every web path with the repo name, and the packaged app can't serve those paths. Set it from a flag that only the Pages workflow sets instead, such as `forGitHubPages: !!process.env.FOR_GITHUB_PAGES`.

GitHub doesn't start workflows from a release that another workflow created with its default token. If a workflow makes your releases that way (such as `electrovir/release-vir`), add these jobs to that workflow instead, with the first one's `needs:` set to the job that creates the release and `"$GITHUB_REF_NAME"` as the tag.

## Game page API

Inside the desktop app, the game page gets an API from `anthaDesktop`, which `@antha/util` exports. It is `undefined` in a normal browser, so it doubles as the check for whether the game runs in the desktop app. Import it from `@antha/util`, not `@antha/desktop`: this package pulls in Electron and Node code that a browser build can't load.

```TypeScript
import {anthaDesktop} from '@antha/util';

if (anthaDesktop) {
    /** Closes the window and exits the app. */
    anthaDesktop.quit();
}
```

## Steam APIs

[`@antha/steam`](https://www.npmjs.com/package/@antha/steam) gives the game page Steam's achievements, lobbies, cloud saves, and more. To turn it on:

1. Download the Steamworks SDK from [Valve's partner site](https://partner.steamgames.com) and unzip it. It's Valve's, so check its license before committing it to a public repo.
2. Set `steamworks` in the config:

```TypeScript
steamworks: {
    /** From the Steamworks site. Valve's test app, `480`, works for trying things out. */
    appId: 480,
    /** The unzipped folder that has `redistributable_bin` in it. */
    sdkDirPath: '../steamworks-sdk',
},
```

Builds include Valve's library for each platform. Players need Steam running, and to own the app. Otherwise, the game still runs but `steam` from `@antha/steam` is `undefined`. It's also `undefined` on Windows on Arm, which Valve has no library for.

`antha-desktop dev` connects to Steam too, so most features can be tried without packaging the game. Steam's overlay needs the packaged game to be launched from Steam and `enableOverlay: true` in `steamworks`. Turning that on can cost performance.

## LAN multiplayer

[`@antha/multiplayer-lan`](https://www.npmjs.com/package/@antha/multiplayer-lan) lets players on the same local network find and join each other's rooms. To turn it on, set `enableLan: true` in the config. Otherwise `lanBridge` from `@antha/multiplayer-lan` is `undefined`. `antha-desktop dev` opens the sockets too.

## Error reporting

Set `mainProcessModulePath` in the config to run your own module in Electron's main process. It is bundled into the app and evaluated before the app starts. Its default export's `onLog` receives every `game.log` entry.

For example, with [`@sentry/electron`](https://www.npmjs.com/package/@sentry/electron), which already reports main-process exceptions and process crashes on its own:

```TypeScript
import {AppLogLevel, AppLogSource, type DesktopMainProcessModule} from '@antha/desktop';
import * as Sentry from '@sentry/electron/main';

Sentry.init({
    dsn: 'https://...',
});

export default {
    onLog({level, source, message, error}) {
        if (
            level === AppLogLevel.Error &&
            (source === AppLogSource.GamePage || source === AppLogSource.Desktop)
        ) {
            Sentry.captureException(error ?? new Error(message));
        }
    },
} satisfies DesktopMainProcessModule;
```

## Steam Deck

1. Copy the `-linux-x64.tar.gz` from `outputDir` to the Deck and unpack it where the game should live, such as `~/Games`. To update the game later, unpack the new version over the old folder.
2. Add the game to Steam from a terminal on the Deck or over SSH, using the launcher named after your product in the unpacked folder. This command needs no display, so it never opens the game window:

    ```sh
    ./my-game add-to-steam
    ```

    This adds the game to every Steam account on the Deck, with the artwork from `steam.images`. Steam rewrites its list of non-Steam games when it exits, so if Steam is running, the command closes it first and starts it again afterwards. In Gaming Mode, that briefly restarts the Gaming Mode screen. Running the command again only replaces the artwork. Adding the launcher through Steam's "Add a Non-Steam Game" works too. Steam pins the logo to the bottom left of the hero unless the config sets `steam.logoPosition`, such as `{pin: SteamLogoPin.CenterCenter, widthPercent: 50, heightPercent: 50}`. Steam only picks up a new position when it restarts.

3. Launch it from Gaming Mode.

The packaged app writes `game.log` (startup, load failures, crashes, and the game's console warnings and errors) and Chromium's own `chromium.log` to `~/.config/<executable name>/logs`, where the executable name is `productName` lowercased with dashes (`my-game`). Read them over SSH to debug a game that misbehaves when launched from Steam.

Each time the game starts from Steam, it also installs any of its artwork that Steam lacks. That never replaces artwork the player picked. Steam may only show new artwork after it restarts.

Steam images must be `.png` or `.jpg`.

## macOS

1. Unzip the `-mac.zip` from `outputDir` and move the `.app` into `/Applications`.
2. Add the game to Steam from a terminal, using the executable inside the `.app`:

    ```sh
    "/Applications/My Game.app/Contents/MacOS/My Game" add-to-steam
    ```

    This works like the Steam Deck command above. Steam can't start a shortcut that points at the `.app` itself, so the shortcut points at this executable instead.

The app writes its logs to `~/Library/Logs/<executable name>`.

## Windows

1. Unzip the `-windows-x64.zip` (or `-windows-arm64.zip` on an ARM PC) from `outputDir` into its own folder where the game should live, such as `C:\Games\My Game`.
2. Add the game to Steam from PowerShell, using the `.exe` in that folder:

    ```powershell
    & "C:\Games\My Game\My Game.exe" add-to-steam | Out-Host
    ```

    This works like the Steam Deck command above. The pipe matters: the `.exe` is a windowed app, so without it PowerShell neither waits for the command nor shows its output.

The app writes its logs to `%APPDATA%\<executable name>\logs`.
