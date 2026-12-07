# FluxInject

FluxInject launches the Fluxer desktop app with Chromium remote debugging enabled, then injects a small plugin manager into Fluxer pages. It does not patch Fluxer's installed application files.

This is an unofficial community project and is not affiliated with Fluxer.

## Features

- A Plugins tab inside Fluxer settings, plus the `Ctrl+Shift+P` plugin panel shortcut.
- A bundled MessageLogger that highlights deleted messages and preserves the previous text of edited messages.
- Support for adding, enabling, disabling, and removing custom JavaScript plugins.
- A standalone Read All plugin in `ReadAll.js` that uses Fluxer's native action to mark unread community channels as read.
- Plugin settings stored in Fluxer's local storage and in a launcher-side state file.

## Requirements

- Fluxer desktop app.
- Node.js 22 or newer. The launcher uses Node's built-in global `WebSocket`.
- A platform where Fluxer's Chromium/Electron remote-debugging flags work.

Keep the launcher process running while using Fluxer with plugins. Fully quit Fluxer before starting another copy through the launcher; an already-running Fluxer instance may simply receive the second launch without the debugging flags.

## Linux and Flatpak

The launcher can try to find common native Linux Fluxer installations automatically:

```sh
node FluxInject/fluxer-inject.mjs
```

Flatpak is not auto-detected. Launch it by passing the Flatpak command after `--`:

```sh
FXP_ALLOW_UNSAFE_EVAL=1 node FluxInject/fluxer-inject.mjs -- flatpak run app.fluxer.Fluxer
```

Replace `app.fluxer.Fluxer` with the installed application ID if yours differs. The Flatpak command above has been used with Fluxer on an Arch-derived Linux system; the same approach should apply to Arch Linux with the matching Flatpak app ID installed.

For a native installation in a non-standard location, set `FLUXER_PATH` or pass the executable command after `--`:

```sh
FLUXER_PATH=/path/to/fluxer FXP_ALLOW_UNSAFE_EVAL=1 node FluxInject/fluxer-inject.mjs
```

## Windows

The launcher contains Windows Fluxer path detection. Windows has not been tested for this project, so treat support as experimental. If detection fails, pass the Fluxer executable directly from PowerShell:

```powershell
$env:FXP_ALLOW_UNSAFE_EVAL = "1"
node .\FluxInject\fluxer-inject.mjs -- "C:\Path\To\Fluxer.exe"
```

Use the path to the executable installed on your machine.

## Other Platforms

macOS is not tested, and automatic Fluxer discovery is not implemented for macOS. The launcher accepts a command after `--`, but manual launching on macOS is unverified.

| Platform | Status |
| --- | --- |
| Linux x86_64, native install | Automatic discovery for common paths; tested in the project environment |
| Linux, Flatpak | Manual launch command; tested on an Arch-derived system |
| Windows | Path detection and manual executable launch are implemented; unverified |
| macOS | Unverified; no automatic discovery |

## Custom Plugins

Custom plugins are JavaScript and run inside the Fluxer page. To allow their code to be compiled, start the launcher with `FXP_ALLOW_UNSAFE_EVAL=1` as shown above. The launcher warns when this option is enabled. Only install or add code you trust: plugins can interact with the page and the Fluxer account currently signed in.

To add the included Read All plugin:

1. Start Fluxer through the launcher with `FXP_ALLOW_UNSAFE_EVAL=1`.
2. Open **Plugins** in Fluxer settings.
3. Under **Add custom plugin**, choose `ReadAll.js` and select **Add & enable**.

`test-plugin.js` is an example of the custom-plugin file format. `MessageLogger.js` is a standalone script; the bundled MessageLogger is already included in the injector's plugin manager.

## Persistence

Plugin definitions and enabled states are stored in Fluxer's local storage and written by the launcher to `fluxer-plugin-state.json` beside `fluxer-inject.mjs`. Keep this file private: custom plugin source is stored in it. The repository's `.gitignore` excludes it.

Changing the launch directory does not itself clear settings, but launching a different Fluxer profile or app origin can use separate local storage. Do not clear Fluxer's app data if you want to preserve local settings.

## Troubleshooting

- **Fluxer was not found:** use the Flatpak command above, set `FLUXER_PATH`, or pass the app command after `--`.
- **Custom plugin reports an `unsafe-eval` CSP error:** fully quit Fluxer and relaunch with `FXP_ALLOW_UNSAFE_EVAL=1`.
- **No plugins appear:** make sure Fluxer was started by `fluxer-inject.mjs`, not by the regular Fluxer executable directly. The launcher prints `ready` after connecting.
- **The launcher exits or reports that Fluxer quit:** fully close any existing Fluxer process, including a tray instance, then launch again.

## Project Files

- `FluxInject/fluxer-inject.mjs`: desktop launcher and local DevTools Protocol injector.
- `FluxInject/fluxer-plugin-injector.user.js`: injected plugin manager and bundled MessageLogger.
- `ReadAll.js`: standalone custom Read All plugin body.
- `MessageLogger.js`: standalone MessageLogger script.
- `test-plugin.js`: example custom plugin body.

## License

No license is included yet. Add a license before publishing if you want to specify how others may use, modify, or redistribute this project.