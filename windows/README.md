# Kite Studio for Windows

## Open the app

Use a Windows 10 or 11 x64 machine with .NET Framework 4.8 and the [Microsoft Edge WebView2 Evergreen Runtime](https://developer.microsoft.com/microsoft-edge/webview2/).

The single-file client **Kite-Studio.exe** from [Releases](https://github.com/treymun/kite-studio/releases/latest) can open directly. If using a ZIP build instead, follow these steps.

1. Extract the entire `Kite-Studio-Windows.zip` into a new folder.
2. Open `Kite Studio.exe` in the extracted folder. Keep the DLLs, the web folder and the Microsoft license files beside the executable.
3. Choose **Connect**. Pair with the Kite Studio gateway using the host address and a fresh pairing code from the host owner. Never enter a model API key or an OpenCode password in the Windows client.

This build is unsigned. Windows may show an unrecognized publisher warning. Verify the source of the package before running it. The client requires no administrator rights or local OpenCode installation.

The public build uses `%LOCALAPPDATA%\Kite Studio\WebView2-Public`. A [home build](HOST.md) with a preset HTTPS address uses the separate `WebView2` profile and prompts for just the code. Each profile keeps its own device session, scores and Photos. The host owner can revoke paired devices at the gateway.

## Offline games

With PowerShell 7 and Node.js 24, run `.\windows\arcade.ps1` from the source root to create `dist\Kite-Arcade.zip`. Each game is one HTML page with its own library and license notice. The archive also includes Play.txt with controls. The arcade works without a host or a device pairing. Use the full client for the lessons, editor and saved records.

Kite supplies the engine through a comment after the doctype. The project stores its own JavaScript. Preview and Save HTML supply the matching library. Use one marker per page.

| Project comment | JavaScript name | Example |
|---|---|---|
| No marker | Built-in Canvas 2D | Starcatcher, Ink Garden |
| `<!--kite:three-->` | THREE | Cinder Vault, Orbit Garden |
| `<!--kite:babylon-->` | BABYLON | Sunset Ridge |
| `<!--kite:rot-->` | ROT | Dead Signal |
| `<!--kite:phaser-->` | Phaser | Ember Hollow |
| `<!--kite:matter-->` | Matter | Breakwater |
| `<!--kite:svg-->` | SVG | Clover Cove |

Sunset Ridge uses a small build of Babylon.js with custom meshes and shaders. The exports, package versions and hashes for the five new libraries are in `windows/check-engines.mjs`. Run `node windows/check-engines.mjs` on Windows x64 to compare the scripts and licenses against the pinned npm archives. This optional check downloads the archives, verifies their SHA-512 digests, and compiles the Babylon.js subset with the pinned esbuild binary. Use `--offline` to reuse cached archives. Building the client itself uses the checked-in files.

## Build and test

For these standalone commands put Node.js 24 on your PATH. From the project root in 64-bit PowerShell 7 on Windows, run the following commands.

~~~powershell
.\windows\build.ps1 -TestOnly
.\windows\build.ps1 -Verify
.\windows\bundle.ps1 -Verify
~~~

The first command checks the real WebView2 runtime using a small local fixture. It exercises bundled assets, an opaque sandboxed game frame, denied navigation, and a temporary loopback HTTP server with a CORS preflight. The second builds the portable app from `web/`, checks that the real interface renders in a temporary profile, and writes the app and ZIP to `dist/`. The third builds the standalone launcher from the verified ZIP. Omit `-Verify` for packaging without the runtime check.

The script uses the .NET Framework compiler already present on Windows and downloads a pinned, SHA-256-checked Microsoft WebView2 SDK from NuGet into `windows/.cache/` on first build. The ZIP contains only the app, the Microsoft components and license files, and the static client assets. Keep secrets and host files outside `web/`.

## Client boundaries

WebView2 maps the bundled files to `https://studio.kite.example/index.html`. This address is local to the app. The gateway must allow that exact origin, excluding the path. Remote gateways should use HTTPS with a trusted certificate.

The wrapper restricts the outer window to the packaged index, child navigation to blank or inline frames, and downloads to blobs created by the app origin. It disables host objects, WebView messages, popups, external protocol launches, and browser credential saving. Only the local app origin gets local and loopback network permission. Continue using a sandboxed `srcdoc` frame without same-origin privileges for previews, and restrict its resource loading using a content security policy. These client controls do not isolate any code running on the host PC.
