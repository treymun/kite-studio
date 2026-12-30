# Build Kite Home on Windows

Start from a clean source checkout on x64 Windows 10 or 11. Use 64-bit PowerShell 7, .NET Framework 4.8, the Windows `tar.exe` utility and the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Choose a short local path such as `C:\src\kite`. The first build downloads packages. A separate installation of Node, npm, OpenCode, Visual Studio or a C++ compiler is unnecessary.

## Local demo

From the repository root, run the following command in PowerShell.

```powershell
.\windows\build-home.ps1
```

Use `-SkipCompiler` for a smaller build without the C++ toolchain. On a rebuild this skips the compiler step and leaves any previous compiler in place. Close both apps before rebuilding. When switching from a remote build back to a local one, move the old `dist` folder aside first so a previous address cannot remain in the extracted client.

1. Open `dist\Kite Home\Kite Host.exe`. Leave the whole folder together. A local build includes `local-only.txt`, which selects the local demo on startup even if this Windows account previously configured remote access.
2. Open `dist\Kite Home\Kite-Studio.exe` on the same PC. Enter the full `http://127.0.0.1:…` address from Kite Host and the current pairing code. The port can change each time you start the host.
3. Try a sample change such as “add a scarf”. The local demo works offline after the build. It uses sample replies without a provider key. **Explore demos** also works in the client on its own.

The default build does not register a relay, open a public route, start the installed host or change system settings. Verification uses temporary test sessions, including a loopback WebView2 check.

## Pair across households

On the hosting PC, run this command only when you want to reserve a public HTTPS address with OpenTunnel and build a client for that address.

```powershell
.\windows\build-home.ps1 -RemoteSetup
```

This runs `host/relay.mjs` to register or reuse the relay identity under `%LOCALAPPDATA%\Kite Studio\Host`. Registration does not open the route. The client build embeds only the public origin from `connection.json`. Keep the relay files, host folder and host data private. Never publish a matched client or its ZIP as a generic release.

1. Open `dist\Kite Home\Kite Host.exe` under the **same Windows account**. Remote startup opens the route, including in demo mode. Existing saved settings may start a live session. Check the host status before sharing a code.
2. For the [browser app](https://treymun.github.io/kite-studio/), choose **Copy host address** once the host is online. Share the HTTPS address and code privately. The other person chooses **Connect to host** and enters both. See [Pair a browser](../docs/CONNECT.md#pair-a-browser) for session limits.
   For the matching Windows client, privately send **only** `dist\Kite-Studio.exe` to the intended person on Windows x64 with WebView2. Have them open the app and enter the one-time code shown on the host. No address or provider key is needed on the other PC.
   For Android, see the [experimental private APK instructions](../android/tools/README.md#code-only-pairing).
3. Keep the host awake and connected. **Disconnect all** revokes device access and the pending code. **Stop host** or closing the host ends the route. If the relay address changes, rebuild with `-RemoteSetup` and replace the client.

Use [Kite Host controls](../controller/README.md) to configure live providers, review shell commands and manage access. Live requests can incur charges. An approved command runs with the host operator's Windows permissions. Use an isolated Windows account or VM when a stronger boundary is needed.

## What the build checks

- Node.js 24.24.0 and `@opencode/cli-windows-x64` 2.7.0 come from pinned archives. The script checks SHA-256 for both archives, the OpenCode executable and its [license](https://github.com/anomalyco/opencode/blob/v2.7.0/LICENSE). The Node and OpenCode licenses are in `runtime`.
- Node's bundled npm runs `npm ci --ignore-scripts` from the copied host lockfile. Build tools and download caches stay under `windows\.cache`. The host uses its own runtime.
- [compiler.ps1](compiler.ps1) verifies the LLVM-MinGW archive and compiles a small Windows program unless skipped. [The controller](../controller/build.ps1), [Windows client](build.ps1) and [single-file launcher](bundle.ps1) run their verification steps. The build leaves the extracted client and a ZIP alongside the single-file client in `dist`.
- Keep keys, local configuration and personal files out of `web`, which supplies the client assets. The executables are unsigned. Build from source you trust.
