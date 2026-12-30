# Hosting and building projects

[Open Kite Studio](https://treymun.github.io/kite-studio/) · [Games and editor](PLAY.md) · [Windows setup](../windows/HOST.md) · [Host controls](../controller/README.md)

Live projects use OpenCode on the host PC. A host operator selects the provider, sets the budget and approves shell commands. The paired user can describe a change, play the result and inspect the code.

## Connect two devices

![Kite Studio desktop pairing screen with the Dusk scene](pairing.png)

Start with a short path such as `C:\src\kite` on Windows x64. From the checkout in PowerShell 7, run the [host build](../windows/HOST.md).

~~~powershell
.\windows\build-home.ps1
~~~

The default build is local. Open `dist\Kite Home\Kite Host.exe` and the Windows client on the same computer. Choose **Connect**, enter the loopback address printed by the host and use the current code. Demo replies are scripted.

To host across networks, read [Pair across households](../windows/HOST.md#pair-across-households) before running `.\windows\build-home.ps1 -RemoteSetup`. This registers or reuses an OpenTunnel HTTPS address. Starting the remote host opens the route, including in demo mode. Keep that PC online, awake and running Kite Host.

| Client | What to enter |
|---|---|
| Browser with a compatible remote host | Host HTTPS address and a fresh code in each tab |
| Public Windows client or experimental Android APK | Host HTTPS address and one-time code |
| Private Windows client or [matching Android APK](../android/tools/README.md#code-only-pairing) built on the host | One-time code only |

### Pair a browser

1. On the hosting PC, start an updated Kite Host with remote access on. Once it’s online, choose **Copy host address**. Send that HTTPS address and the current code privately to the person you want to pair.
2. In the [browser app](https://treymun.github.io/kite-studio/), choose **Connect to host** on the opening screen or **Connect** in the workspace. Enter the address and code from a host you trust. Keep provider keys on the host.
3. Keep the tab open. Browser access lasts up to eight hours and ends on reload, when you close the tab or when the host stops. Choose **Host → Disconnect this device** before closing the tab to remove it from the host’s count immediately. Choose **New code** on the host to pair again.

If the host only shows a local preview address, use the Windows client on that PC or follow [remote setup](../windows/HOST.md#pair-across-households). For an older host, use the [downloadable client](https://github.com/treymun/kite-studio/releases/latest).

### Manage access

Send host addresses, matched clients and pairing codes privately. Do not share the host directory. Codes work once, expire after ten minutes and have six attempts. Switching from demo to live requires a new pairing.

The Windows and Android apps can remember live pairings for seven days. Each provider and model has its own workspace. Paired devices in that workspace can access the same projects. **Disconnect all** revokes devices and the pending code. **Stop host** closes the connection.

## Choose the coding provider

In Kite Host, choose **Enter key**, select OpenAI, Claude or **OpenCode Go** and pick a **Model** from the list. To use a model outside the list, paste its ID in the same field. Enter an authorized coding API key and choose **Start live**. The host reports access after the first request. No provider credentials belong in the client or a prompt.

Before starting, click **Reasoning** next to Model. Auto follows the model's usual setting. Low suits quick edits and High gives difficult problems more thinking time. Higher settings may use more credits. To let someone choose per message, enable **Let paired users choose for each message**. Their [Thinking menu](thinking.png) resets after a successful send. Each model has its own choices. Go's `kimi-k3` uses Auto. Its shortcut to `kimi-k3.2-flash` offers adjustable levels in a separate workspace. Pair again after switching models.

- For Go, use an eligible [OpenCode Console key](https://opencode.ai/docs/console/go/) and a bare model ID such as `kimi-k3`. Disable **Use balance** in the provider console to prevent spending beyond the plan allowance. Kite uses the [Go endpoint](https://opencode.ai/docs/console/harnesses/#base-urls) without a billing fallback. Check [OpenCode’s terms](https://opencode.ai/legal/terms-of-service) and obtain any required permission before giving someone else access.
- Check API billing separately from a chat subscription. Coding and optional OpenAI pictures have separate request limits. The defaults are 30 model attempts and three image attempts per UTC day. A single prompt may use several requests. Failed attempts may count. Set provider spending limits as well.
- See [provider details](../host/PROVIDER.md) and [image configuration](../host/ART.md). Model requests can include prompts, source and relevant tool output. Only connect authorized users and projects you can share with the selected provider.

## Host access and storage

OpenCode can read and edit project files. Kite asks the host operator to approve each shell command. Approved commands run with the Windows account’s permissions and can affect files beyond the project. Review the entire command and any scripts it runs. Unanswered requests expire after 60 seconds. Use a dedicated account or VM when isolation matters.

OpenTunnel routes the device API. OpenCode, the model bridge and approvals stay local. The relay sees connection metadata. Keep the [relay trust model](https://github.com/anomalyco/opentunnel/blob/dev/docs/trust-boundary.md) in mind when choosing a network. Preview frames block direct network access and run without same-origin privileges. Review exported code before running it.

Kite keeps host data under `%LOCALAPPDATA%\Kite Studio\Host` or `LocalHost` for local-only builds. Project folders, usage records, device grants, saved credentials and the relay identity are private. See [Windows client profiles](../windows/README.md) for local device data.

## From a prompt to a playable project

![The code editor and running Breakwater preview](editor.png)

In a demo, open **Chat → Plan project → Tools**. Pick a tool to add it to your message or leave the choice to Kite. For a bridge that can collapse under a truck, try **Matter.js**. For a village where you can move houses, try **SVG.js**. **Keep draft** saves your plan until you close Kite. **Copy** lets you keep it elsewhere. In the downloadable client, **Connect** carries the plan to a new project after pairing with a live host.

![Trying the third-person camera before adding it to a message](idea-chase.png)

1. Pair with a live host, choose **New project** and give it a name. Type an idea such as “I want to sail between three lighthouses.” Choose **3D · Three.js** to request a 3D scene, or open **Add to prompt**. In Games, tap **Try it** to play a short example. Select **Add this style**. In Apps, try a sketchbook, task list, quiz or timer. Extras can add touch controls, help or checkpoints. **Use message** returns the editable draft to Chat. Press **Send** when you're ready.
2. Play in **Preview**. Check a phone-sized layout or expand the game. All seven options under **Add to prompt → Tools** work offline in Preview. WebGL support for 3D games depends on the device.
3. Open **Code → Edit a copy**. Use Ctrl+F to find a line and Ctrl+Enter to run an HTML edit. Ctrl+S exports a file. Save local drafts before closing. With a live workspace, **Remix** makes a separate project you can continue in chat.
4. Open **Version history** to compare earlier results, play one or remix it. The host keeps up to six previous versions within a 12 MiB history budget per project. Export anything important.
5. With image generation configured, make a picture and choose **Use in app**. Pick a background, title screen or game object, then edit the prompt before sending. Kite supplies the image as `window.KITE_ART` to the preview and exported HTML when referenced in the source.

| [![Photos from three games](album.png)](album.png) | [![Using an existing project picture in a new app](art-choices.png)](art-choices.png) |
|---|---|
| Photos stay on the device. | Project art can travel with a remix. |

Web projects are self-contained HTML. The Windows host can also build `main.cpp` with LLVM-MinGW if you include the compiler. C++ source is viewable and exportable on the client. Native executables stay on the hosting PC.

## Build and verify

- [Windows client](../windows/README.md) and [desktop host](../windows/HOST.md). Windows executables are unsigned. Verify downloads against the release checksums.
- [Android evaluation build](../android/tools/README.md) for Android 10 or newer with a current Android System WebView. Test signed. Physical-device testing is still needed.
- [Optional manual VM build](../MANUAL-VM.md). This uses a different host package.
- [Artwork notes and library credits](../ARTWORK.md#game-artwork).

With Node.js 24 on PATH, run the local suites from the source root. The packaged-host checks require the Windows build above with its compiler. The provider fixtures use simulated responses.

~~~powershell
node --test --test-concurrency=2 test/*.test.mjs test/host-scope.mjs
node test/opencode-live.mjs --local-smoke --native --compile --go
node test/home-smoke.mjs --test-pairing --native
~~~

For input-driven playtests try `node test/star-playtest.mjs 8 --ride --dragon`, `node test/orbit-playtest.mjs 8 --fast --ghost` and `node test/ink-playtest.mjs 8 --fly --restore`. Set `$env:KITE_EXTENDED_VERIFY='1'` before building the Windows client with `-Verify` to play complete rounds in WebView2.
