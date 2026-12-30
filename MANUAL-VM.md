# Optional Windows VM setup

This guide covers the command-line host package from `windows/package-host.ps1`. For the desktop host with OpenCode Go, shell review and C++ support, follow [Kite Home](windows/HOST.md).

This configuration connects the client to a manually managed host on a private network. Projects live on the host PC. Use this route for single-page games and apps, with optional OpenAI pictures. Preview generated JavaScript in the restricted client frame and inspect source before running a standalone export.

## Try the Windows app

Extract **Kite-Studio-Windows.zip** and open **Kite Studio.exe**. Keep the supporting files in the same folder. The app is unsigned and uses the WebView2 Runtime on Windows 10 or 11 x64. The included Starcatcher game runs offline. Try **Add a scarf**, then **Play**. Arrow keys and dragging work. The offline chat handles a few example edits only.

To test pairing, extract **Kite-Studio-Host.zip** on the same PC. Run **Kite Host.cmd**, choose **1**, and enter the address and code in the Windows app under **Connect**. Name a project and send “sunset sky” and then “add a scarf”. This uses a scripted test host that listens on loopback only. Type **stop** when finished. Paired devices share the host's one workspace.

## Before live access

- Check provider eligibility for the intended user's age. For minors, review the selected provider's safeguards, including [OpenAI's under-18 guidance](https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance) if using OpenAI. Do not send a child's personal data. This prototype has no age verification, guaranteed content screening, parental review queue or Zero Data Retention configuration. Keep to supervised offline use until the setup is appropriate.
- Check for available API credit in [Claude Console](https://platform.claude.com/) or [OpenAI Platform](https://platform.openai.com/settings/organization/billing/overview). Subscription allowances and API balances are separate. Use a dedicated restricted API project. Never put a billing key in the client, its pairing dialog, a project or a chat.
- Use a **separate virtual machine** on your PC for OpenCode. Give it no access to personal folders or accounts. [OpenCode permissions alone do not isolate an agent](https://github.com/anomalyco/opencode/security/policy). This project does not install a VM, change the firewall or publish any ports.
- Use a private encrypted connection with device access rules. A normal shared network with all devices allowed to reach each other is too broad. No public port forwarding or public tunnel is needed. Keep the host awake, connected and running during use.

## How the connections work

| From | To | Allowed access |
| --- | --- | --- |
| Approved Windows or Android device | Windows host, private HTTPS port 443 | Studio app, pair code and project actions only |
| Windows host | Build VM, private HTTPS port 443 | Authenticated OpenCode server |
| Build VM | Windows host, private HTTPS port 8443 | Limited model bridge only |
| Windows host | Selected model provider | API calls over HTTPS |

Restrict all other connections between these devices. In particular, keep the client away from the VM, the model bridge, remote desktop and file shares. Use a separate VM network with internet and LAN restrictions. Keep other family members and devices out of this network. Disable direct guest access to any host drives, clipboard, network services and private data. A private overlay's rules only apply to traffic on that overlay.

## Set up the live host

1. Follow [the OpenCode VM instructions](host/OPENCODE.md) to create an isolated guest. The example uses Linux. Use a dedicated account, a dedicated projects directory, and the specified OpenCode v2 version.
2. Set up [the model bridge](host/PROVIDER.md) and VM provider. The Windows host package includes Node.js 24. In PowerShell at the extracted host root, replace `node` with `.\runtime\node.exe` in the guides if Node is not on your PATH. To launch the bridge, use **Kite Host.cmd → 2** or the manual commands in the guide. Use the same model ID in the bridge, VM provider and Studio host. The bridge accepts a separate random VM token. Keep your real provider key on Windows. Never use a personal subscription credential.
3. Start the OpenCode server in the VM, then connect the private endpoints as described in the two guides. The bridge must be reachable only from the VM and the OpenCode server only from the Windows host. The instructions use [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) as one option. Check your network's access rules before turning any proxy on.
4. For the Windows client connection, restrict the Windows host's private TCP port 443 to just the approved devices. If available, run `tailscale serve --https=443 http://127.0.0.1:7473` from a new terminal on the Windows host. Keep it open and note the private HTTPS address. This is the **only** address to share with the client. It differs from the private VM address and the bridge on 8443.
5. Open **Kite Host.cmd** a second time and choose **3**. Supply the OpenCode VM address, client-facing private HTTPS origin, model ID and separate OpenCode server password. Choose **N** for images initially. For optional pictures, see [the art guide](host/ART.md). With the manual launch commands instead, set `$env:KITE_PUBLIC_ORIGIN = 'https://HOST-NAME.TAILNET-NAME.ts.net'` before starting Studio. Omit a trailing slash. Each service listens on loopback only. Launching the host makes no paid model calls.
6. Send only the Windows client ZIP after confirming permission. On Windows, choose **Connect** and enter the Studio address and one-time code. On Android use the [experimental client](android/tools/README.md) with that HTTPS address. Type **pair** on the host for another code.
7. Test with a short request such as “Make a tap counter with a big blue button.” Then ask “Add a reset button.” Live requests can incur charges. If you change the selected model, start a new project. If a previous session's settings change, the connector refuses to resume it.

## Control access, cost and storage

- **pair** replaces any pending code. Codes expire after ten minutes, six incorrect guesses or one successful use. Client sessions last up to seven days or until the Studio service restarts. The client stores its device token in its own browser profile. Use **Host → Disconnect this device** before giving anyone else the device.
- **revoke** disconnects all devices, invalidates pending codes and requests cancellation. It cannot erase downloaded files or guarantee a refund for calls in progress. **stop** closes Studio. Stop the bridge and private proxies separately with Ctrl+C. Stop the VM to shut down all guest activity.
- The default is 30 model call attempts per day and, when enabled, 3 separate image attempts. Each chat prompt may require multiple calls. These are call limits. Monetary costs vary by provider, model, context and output. Set spending safeguards with the provider too. There is no automatic fallback or switching between balances.
- Projects and transcripts are saved as local JSON under `%USERPROFILE%\.kite-studio\projects`. The test host uses `test-projects`. The VM also holds the files and OpenCode sessions. Back up both together. Every paired device has the same access to all projects. Use one separate host setup per person. Messages, code and tool output can be sent to your selected provider. API keys are not included in the client package.
- A workspace holds up to 16 projects. The host retains up to 50 recent messages per project, one HTML preview and the latest picture. To start a fresh workspace without discarding the previous one, stop the host and VM, archive the entire projects directory and matching VM snapshot privately, and use a fresh VM project root. The host creates a new projects directory on restart.
- The browser preview restricts network, scripts from external sources, pop-ups and storage. Malicious or faulty code can still hang a preview. Restart the client if necessary. A rendered preview and an exported copy can keep running after a device is revoked.

## Verify the source build

From the source folder with Node 24 and PowerShell 7, run the following.

~~~powershell
node --test test/*.test.mjs
.\windows\build.ps1 -TestOnly
.\windows\build.ps1 -Verify
.\windows\package-host.ps1
~~~

The automated tests use isolated local directories and simulated upstream replies. No paid calls are needed. The optional OpenCode test is described in [OPENCODE.md](host/OPENCODE.md). See [Windows packaging](windows/README.md) for the desktop runtime and dependencies. The host build downloads the official Node.js 24.24.0 archive from nodejs.org, checks the pinned SHA-256 checksum and includes node.exe with its license. Test caches and browser profiles stay out of both ZIPs.
