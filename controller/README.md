# Kite Host controls

Open **Kite Host.exe** on the hosting computer. Keep the supplied `runtime`, `host` and `web` folders beside it. The program starts its own local services without administrator access. Closing the window stops these services.

Choose **Dusk**, **Aurora** or **Dawn** from the theme menu at the top right. Tab to the menu and use the arrow keys to switch. You can change the theme during a session without restarting. Kite saves the scene name in `%LOCALAPPDATA%\Kite Studio\Host\appearance.txt`. Local-only builds use `appearance.local.txt`.

![Kite Host with OpenCode Go selected, using test data](../docs/host-go.png)

## Start a session

- **Local preview** shows an address you can open on this PC. Use **Copy address** to paste it into a browser. A local preview cannot pair with a computer at another house.

- **Test for free** uses a sample project without API calls. The remote checkbox applies to test mode too.
- **Enter key** stops the demo and focuses the coding key field. **Load saved key** stops the demo and restores the saved provider settings. Pick OpenAI, Claude or OpenCode Go. The provider link opens the relevant console. Switching providers clears the coding key field. Keep keys on the host and out of messages.
- **Model** lists choices for the selected provider while the host is stopped. Click the arrow or press **Alt+Down** in the field, then choose a model. You can also paste a custom ID. The list is built in and doesn't check your account or use credits. The first live request checks access.
- **OpenCode Go** starts with `kimi-k3`. If you type a custom ID, omit the `opencode-go/` prefix. Use a key for a user covered by the plan. Enabling **Use balance** can incur extra charges. Pictures with Go or Claude require a separate OpenAI API key and are billed by OpenAI.
- **Reasoning** sits beside Model while the host is stopped. Auto uses the provider's default. Depending on the model, try Low for a quick color change, Medium for everyday builds, or High for a tricky bug. Higher levels may take longer and cost more. With Go, `kimi-k3` stays on Auto. The shortcut to `kimi-k3.2-flash` opens a separate workspace with Low, High and Maximum available. Changing models clears the level and turns off device choice.
- **Let paired users choose for each message** is off by default. Turn it on and choose **Apply** to let each paired user pick a level in **Thinking** for their next coding message. Sending a picture leaves this choice alone. A successful coding submission or switching projects restores the host setting. The model and credentials stay under host control.
- **Start live** uses the selected model and API account. Each provider and model combination has its own projects and paired devices. Switch back to reopen a previous workspace. Demo projects stay separate.
- **New code** requests a fresh pairing code. **Copy code** puts it on the Windows clipboard. Share the code only with the intended person. **Disconnect all** revokes devices and the pending code.
- **Copy host address** appears above the code once a remote session is ready. For the [browser app](https://treymun.github.io/kite-studio/), send the address and a fresh code privately. Have the other person choose **Connect**, paste the address into **Host address** and enter the code. The matching Windows client still needs only the code.
- **Show in folder** locates the matching Windows client. Share only **Kite-Studio.exe**. Keep the host folder private. If the remote client is missing, stop the host, then run `.\windows\build-home.ps1 -RemoteSetup` from the repository root in 64-bit PowerShell 7 to rebuild the matching client.
- **Stop host** ends the connection and unlocks settings. Use **Forget saved keys** while stopped to clear the saved settings.

## Read a live session

**Online** or **Local** describes the host connection. The provider panel shows the model and its last request result. Kite waits for the first prompt to check access. If access is denied, open the provider console to check the account and model, then stop the host to correct the settings. A provider rate limit is separate from Kite’s daily limit.

**Kite coding attempts today** counts attempts across coding providers in this host profile. It includes failed attempts, and one prompt may require several calls. The count resets at 00:00 UTC. Lowering the limit can leave today’s count above it. If Kite cannot read the counter, it displays **Unavailable**. Check the provider console for plan usage, balance and billing. OpenAI pictures have a separate daily limit.

## Review commands on the host

The host shows each proposed shell command in a scrollable, read-only window. Only the host operator can click **Allow once**. This permits that exact request under the current Windows account. Review every line, including commands joined together, and inspect any script or executable the command invokes. Even a short command can run other programs, change files outside the project, read private information or send data over the network.

**Decline** is the default. Closing the dialog, pressing Escape or leaving it unanswered for 60 seconds also declines the request. If the remote request is canceled, its matching dialog closes. No approval is remembered. The prompt covers shell commands. It does not provide a filesystem sandbox.

When enabled and available, Windows Data Protection encrypts saved settings for the current account under `%LOCALAPPDATA%\Kite Studio\Host\settings.dpapi`. Local-only builds use `settings.local.dpapi`. Other software running as this user can potentially access those keys. If encryption is unavailable the app keeps the keys in memory for this run. Closing the app clears in-memory settings.

## Build and verify

Run `.\controller\build.ps1 -Verify` from the repository root in PowerShell. The controller compiles with the .NET Framework 4.x x64 compiler and uses the existing application icon generator. The verification runs hidden with a simulated child process and synthetic inputs. It checks provider isolation, masking, startup defaults, local preview, pairing, revocation, command cancellation and all three themes without starting a server.

Run `.\controller\build.ps1 -Isolated -Snapshots` to keep the executable, artwork and fictional previews under `controller\.build` without changing the packaged host. The checks exercise simulated 1366 × 768 laptop work areas at 100%, 125% and 150%, a 1280 × 720 screen, a 1024 × 580 work area and a 1920 × 1080 desktop. They check control bounds, text fit, validation focus, provider state changes, counters and sharing instructions.

## Automatic launch

Without arguments, a build with `local-only.txt` next to the executable starts a local demo. A missing or invalid HTTPS origin in `%LOCALAPPDATA%\Kite Studio\Host\connection.json` also defaults to a local demo. Neither path loads saved provider keys. A configured home installation with a bundled client starts with its saved settings or opens a remote demo when no settings exist.

The `--remote` argument enables the remote checkbox on first setup. `--demo --remote` starts a remote demo without loading any saved credentials. `--start` starts live mode only when protected settings can be read and include a key. There is no background startup registration in this executable.
