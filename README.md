# Kite Studio

Make and play small games from a Windows or Android device. OpenCode runs on a Windows PC you control. On the other device, pair once, describe a change and play the result beside the conversation.

[Download the clients](https://github.com/treymun/kite-studio/releases/latest) · [Build the Windows host](windows/HOST.md) · [Android setup](android/tools/README.md) · [Host controls](controller/README.md)

![Starcatcher in Kite Studio. A fox pilots a kite through a ribbon of lanterns at sunset.](docs/sky-ride.png)

## Try it offline

Open **Kite-Studio.exe** on Windows 10 or 11 x64 with [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/). Click the project name or choose **Explore demos** at the pairing screen. The three games, their sample chat commands and the editor work without a host or API key. Choose **Appearance** to enable sound effects.

| [![A dragon wakes over the valley](docs/dragon-awake.png)](docs/dragon-awake.png) | [![A whale under an aurora](docs/whale-night.png)](docs/whale-night.png) | [![A butterfly wearing a hand-painted design](docs/butterfly-finish.png)](docs/butterfly-finish.png) |
|---|---|---|
| **Star dragon** · Under Play, open Moon meadow and pick Star dragon. Take nine stars to the blue lights, or use Help and Send. No timer. | **Whale rescue** · Tap gold pearls to guide three calves home. Choose Night flight at the reunion to fly a second route. | **Butterfly flight** · Paint and choose Fly. Visit five flowers to color your wings. Trace one continuous path for gold ribbons. Choose Draw on it to keep painting. |

| [![Orbit Garden ring flight](docs/warp.png)](docs/warp.png) | [![Ink Garden's final butterfly](docs/garden.png)](docs/garden.png) |
|---|---|
| **Orbit Garden** · Fly to six worlds, then line up eight gates in 25 seconds. Complete a clean run to race a ghost of your best flight this session. | **Ink Garden** · Trace the constellations to grow three illustrations. Draw on the final butterfly, or try vines and a kaleidoscope on a fresh canvas. |

- **Starcatcher** — Move with the arrow keys or drag. Pulse a red meteor in Meteor rush to turn it into fireworks. Catch 18 stars to unlock Sky ride. Chase 30 lanterns across the sky. Change the landscape with Twilight, Sunset or Aurora. Once you unlock Sky ride, choose it in the route selector or press F from the title screen.
- **Orbit Garden** — Drag to orbit the planets, then choose Fly. Tap a destination or steer with WASD. Collect three bonus stars during the survey. Return to Ring run from the orbital view after you unlock it. Press G on the race results screen for a ghost rematch after a clean finish.
- **Ink Garden** — Press V for vines, K for the kaleidoscope and P to watch your strokes grow. Try a pressure-sensitive pen. In Star Bloom you can trace the stars, tap them or press Space. Use the illustrated chooser to revisit unlocked constellations.
- **Photos** — Press C or tap the camera for a clean PNG of the game. Find Photos in Projects. Save a file, set a project cover or reopen a saved Ink Garden drawing with **Open drawing**. Very large drawings and captures during playback may be PNG only. The album holds 48 photos on this device. Export favorites before uninstalling or clearing app data.

<details>
<summary>See the other flight scenes, ghost race and kaleidoscope</summary>

| [![Moonlit village in Sky ride](docs/sky-moon.png)](docs/sky-moon.png) | [![Aurora above the fjord](docs/sky-aurora.png)](docs/sky-aurora.png) |
|---|---|
| [![Racing a ghost ship on the first gate](docs/ghost.png)](docs/ghost.png) | [![Eightfold ink vines](docs/prism.png)](docs/prism.png) |

</details>

## From a prompt to a playable project

![The code editor and running Starcatcher preview](docs/editor.png)

In a demo, choose **Plan project** in Chat. Your plan stays in memory while Kite is open. **Copy** lets you keep it elsewhere. **Connect** carries the plan to a new project after pairing with a live host.

![Trying the third-person camera before adding it to a message](docs/idea-chase.png)

1. Pair with a live host, choose **New project** and give it a name. Type an idea such as “I want to sail between three lighthouses.” Choose **3D · Three.js** to request a 3D scene, or open **Add to prompt**. In Games, tap **Try it** to play a short example. Select **Add this style**. In Apps, try a sketchbook, task list, quiz or timer. Extras can add touch controls, help or checkpoints. **Use message** returns the editable draft to Chat. Press **Send** when you're ready.
2. Play in **Preview**. Check a phone-sized layout or expand the game. The bundled Three.js library works offline. WebGL 2 support depends on the client.
3. Open **Code → Edit a copy**. Use Ctrl+F to find a line and Ctrl+Enter to run an HTML edit. Ctrl+S exports a file. Save local drafts before closing. With a live workspace, **Remix** makes a separate project you can continue in chat.
4. Open **Version history** to compare earlier results, play one or remix it. The host keeps up to six previous versions within a 12 MiB history budget per project. Export anything important.
5. With image generation configured, make a picture and choose **Use in app**. Pick a background, title screen or game object, then edit the prompt before sending. Kite supplies the image as `window.KITE_ART` to the preview and exported HTML when referenced in the source.

| [![Photos from three games](docs/album.png)](docs/album.png) | [![Using an existing project picture in a new app](docs/art-choices.png)](docs/art-choices.png) |
|---|---|
| Photos stay on the device. | Project art can travel with a remix. |

Web projects are self-contained HTML. The Windows host can also build `main.cpp` with LLVM-MinGW if you include the compiler. C++ source is viewable and exportable on the client. Native executables stay on the hosting PC.

## Connect two devices

![Kite Studio pairing screen with the Dusk scene](docs/pairing.png)

Start with a short path such as `C:\src\kite` on Windows x64. From the checkout in PowerShell 7, run the [host build](windows/HOST.md).

~~~powershell
.\windows\build-home.ps1
~~~

The default build is local. Open `dist\Kite Home\Kite Host.exe` and the Windows client on the same computer. Choose **Connect**, enter the loopback address printed by the host and use the current code. Demo replies are scripted.

To host across networks, read [Pair across households](windows/HOST.md#pair-across-households) before running `.\windows\build-home.ps1 -RemoteSetup`. This registers or reuses an OpenTunnel HTTPS address. Starting the remote host opens the route, including in demo mode. Keep that PC online, awake and running Kite Host.

| Client | What to enter |
|---|---|
| Public Windows client or experimental Android APK | Host HTTPS address and one-time code |
| Private Windows client or [matching Android APK](android/tools/README.md#code-only-pairing) built on the host | One-time code only |

Send a matched client and its code privately. Do not share the host directory. Codes work once, expire after ten minutes and have six attempts. Use **New code** for another device. Switching from demo to live requires a new pairing. Live grants last seven days and are scoped to a provider and model. Paired devices in that workspace can access the same projects. **Disconnect all** revokes devices and the pending code. **Stop host** closes the connection.

## Choose the coding provider

In Kite Host, choose **Enter key**, select OpenAI, Claude or **OpenCode Go**, enter an authorized coding API key and choose **Start live**. The host reports access after the first request. No provider credentials belong in the client or a prompt.

Before starting, click **Reasoning** next to Model. Auto follows the model's usual setting. Low suits quick edits and High gives difficult problems more thinking time. Higher settings may use more credits. To let someone choose per message, enable **Let paired users choose for each message**. Their [Thinking menu](docs/thinking.png) resets after a successful send. Each model has its own choices. Go's `kimi-k3` uses Auto. Its shortcut to `kimi-k3.2-flash` offers adjustable levels in a separate workspace. Pair again after switching models.

- For Go, use an eligible [OpenCode Console key](https://opencode.ai/docs/console/go/) and a bare model ID such as `kimi-k3`. Disable **Use balance** in the provider console to prevent spending beyond the plan allowance. Kite uses the [Go endpoint](https://opencode.ai/docs/console/harnesses/#base-urls) without a billing fallback. Check [OpenCode’s terms](https://opencode.ai/legal/terms-of-service) and obtain any required permission before giving someone else access.
- Check API billing separately from a chat subscription. Coding and optional OpenAI pictures have separate request limits. The defaults are 30 model attempts and three image attempts per UTC day. A single prompt may use several requests. Failed attempts may count. Set provider spending limits as well.
- See [provider details](host/PROVIDER.md) and [image configuration](host/ART.md). Model requests can include prompts, source and relevant tool output. Only connect authorized users and projects you can share with the selected provider.

## Host access and storage

OpenCode can read and edit project files. Kite asks the host operator to approve each shell command. Approved commands run with the Windows account’s permissions and can affect files beyond the project. Review the entire command and any scripts it runs. Unanswered requests expire after 60 seconds. Use a dedicated account or VM when isolation matters.

OpenTunnel routes the device API. OpenCode, the model bridge and approvals stay local. The relay sees connection metadata. Keep the [relay trust model](https://github.com/anomalyco/opentunnel/blob/dev/docs/trust-boundary.md) in mind when choosing a network. Preview frames block direct network access and run without same-origin privileges. Review exported code before running it.

Kite keeps host data under `%LOCALAPPDATA%\Kite Studio\Host` or `LocalHost` for local-only builds. Project folders, usage records, device grants, saved credentials and the relay identity are private. See [Windows client profiles](windows/README.md) for local device data.

## Build and verify

- [Windows client](windows/README.md) and [desktop host](windows/HOST.md). Windows executables are unsigned. Verify downloads against the release checksums.
- [Android evaluation build](android/tools/README.md) for Android 10 or newer with a current Android System WebView. Test signed. Physical-device testing is still needed.
- [Optional manual VM build](MANUAL-VM.md). This uses a different host package.
- [Artwork notes](ARTWORK.md) and [Three.js license](web/three-license.txt).

With Node.js 24 on PATH, run the local suites from the source root. The packaged-host checks require the Windows build above with its compiler. The provider fixtures use simulated responses.

~~~powershell
node --test --test-concurrency=2 test/*.test.mjs test/host-scope.mjs
node test/opencode-live.mjs --local-smoke --native --compile --go
node test/home-smoke.mjs --test-pairing --native
~~~

For input-driven playtests try `node test/star-playtest.mjs 8 --ride --dragon`, `node test/orbit-playtest.mjs 8 --fast --ghost` and `node test/ink-playtest.mjs 8 --fly --restore`. Set `$env:KITE_EXTENDED_VERIFY='1'` before building the Windows client with `-Verify` to play complete rounds in WebView2.
