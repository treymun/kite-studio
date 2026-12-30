# OpenCode inside the build VM

Kite connects to a separate OpenCode v2 server in an isolated Linux virtual machine on the host PC. Client devices connect only to Kite. They never need the VM address, server password, bridge token, provider key or a local OpenCode installation.

## Prepare the workspace

1. Create a clean Linux VM with a persistent disk. Use a dedicated standard user called `kite` with no administrator rights. Disable shared folders, host drives, clipboard and other host integrations. Keep this VM separate from your own development environment and use network rules to block the LAN and other host services. [OpenCode's own security policy](https://github.com/anomalyco/opencode/security/policy) explains why the permission prompts alone are insufficient.
2. In the guest, as an administrator, provision the directory once. Install Node with npm, then sign in as the standard user for all subsequent OpenCode commands.

```bash
sudo install -d -m 700 -o kite -g "$(id -gn kite)" /srv/kite/projects
```

3. In the VM, install the [OpenCode v2 CLI](https://opencode.ai/product) into the dedicated user's home directory. The connector was written against the v2.7.0 schema. It will not work with v1.

```bash
npm install --prefix "$HOME/kite-cli" @opencode/cli@2.7.0
mkdir -p "$HOME/.config/opencode"
chmod 700 "$HOME/.config/opencode"
```

4. Follow [the model bridge setup](PROVIDER.md). Set the default model and provider ID `kite` in the VM configuration. The connector supplies the restrictive per-session permissions. No further permissions need to be added to the VM configuration. Keep the project root empty except for directories created by Kite. No personal login, API key, plug-ins, MCP servers, shared credentials or other accounts belong in this VM.
5. In a trusted terminal, create and save a separate random OpenCode server password. For instance, use a password manager to generate 32 random characters. Leave the model bridge token in the VM shell as described in the bridge guide. Use the same shell to launch the authenticated [OpenCode server](https://opencode.ai/docs/cli/web/).

```bash
cd /srv/kite/projects
read -rs -p "OpenCode server password: " OPENCODE_PASSWORD
echo
export OPENCODE_PASSWORD
"$HOME/kite-cli/node_modules/.bin/opencode" serve --hostname 127.0.0.1 --port 4096
```

## Connect the host

The simplest option on a private network is a separate [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) endpoint **inside the VM**. Before enabling it, restrict VM port 443 to the trusted Windows host. Check for other allow rules. The client devices must have no network route into the VM. The VM itself needs access to the model bridge on the host as described in [PROVIDER.md](PROVIDER.md). Do not enable OpenCode's remote pairing, public tunnels or router port forwarding.

In another VM terminal with permission to manage Tailscale, run the following foreground command if this port is available.

```bash
tailscale serve --https=443 http://127.0.0.1:4096
```

The Windows host should reach the printed HTTPS origin. A request from the host to its `/api/info` route without credentials should return HTTP 401. Check that the same address is unreachable from client devices. Keep the VM, bridge and their restricted private connections running. You can instead use an existing private tunnel that terminates on a loopback port on the Windows PC, e.g. `http://127.0.0.1:4096`.

In a new Windows PowerShell window in the project directory, configure the private **VM** origin without a path or trailing slash, plus the same model as the bridge. The optional public-origin setting described in the main guide refers to the separate private HTTPS address of **Kite Studio**, which is the only address you give the client.

```powershell
$env:KITE_OPENCODE_URL = 'https://VM-NAME.TAILNET-NAME.ts.net'
$env:KITE_ROOT = '/srv/kite/projects'
$env:KITE_MODEL = 'gpt-5.4-mini'
try {
    $env:KITE_OPENCODE_PASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host 'OpenCode server password' -AsSecureString)).Password
    node host/studio.mjs
} finally {
    Remove-Item Env:KITE_OPENCODE_PASSWORD -ErrorAction SilentlyContinue
}
```

## Validate and understand the limits

- The startup check verifies authentication and major version via `GET /api/info`. It does not test the provider. To verify the local implementation without billing, run `node --test test/opencode.test.mjs` on the host. These tests use a simulated server. No live VM, remote connection or paid model is exercised.
- An additional local smoke test passed with an authenticated OpenCode 2.7.0 Windows server and the actual Kite model bridge. The test supplied canned streaming replies on two turns, ran the OpenCode write tool on a static HTML fixture, resumed the same session and read the saved HTML through OpenCode. No paid provider was contacted. Developers can repeat it with `node test/opencode-live.mjs --local-smoke` after extracting the official `@opencode/cli-windows-x64@2.7.0` npm archive into `windows/.cache/opencode-test`. The opt-in harness checks the executable against the tested binary's SHA-256 digest, creates a throwaway local profile and stops the server on completion. Do not distribute that test cache.
- After configuring billing and the private network, test with a small project on the trusted PC first. Ask for a tap counter, then request a reset button in the same project. A live test consumes model calls.
- The connector uses the [v2 HTTP API](https://opencode.ai/docs/build/api). It provisions a marker via `POST /api/experimental/fs/write`, creates a session at that location, queues the prompt, and checks messages, permission requests and pending forms. It waits for the current turn's idle marker. A cancelled, blocked or timed-out request sends a best-effort interrupt. If a connection fails, check the VM or stop the model bridge before retrying. A provider may still bill a call in progress.
- Each project uses a server-generated UUID directory and an OpenCode session. File tools are limited to reading and editing that project's `index.html`. Other agent actions, including shell, network and package installation, are denied. The VM remains the isolation boundary. Never expose its OpenCode API to the client.
- The first version supports self-contained HTML, CSS, inline JavaScript and drawn graphics for browser games and apps. It reads `index.html` or a complete HTML block from a reply. Inline raster image data can be shown if returned. This bridge has no separate image generation model, native app compiler or arbitrary command execution. HTML returned only as a code block lives in chat history and the host's saved preview.
- V2's API is experimental. If the VM is reset or an existing session's model, permissions or directory changes, create a fresh project or restore the matching VM backup. Keep both the VM disk and host data when backing up projects. Stop the Studio host, the bridge and the VM to end all access.
