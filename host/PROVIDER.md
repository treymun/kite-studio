# Kite model bridge

The model bridge runs inside Kite Host on Windows. The optional manual VM setup runs it in a separate process on the trusted PC. The bridge authenticates OpenCode, caps usage and makes the provider request. Keep the API key on the host. The VM token, OpenCode server password and Studio pairing code have different jobs.

Use a dedicated API project with a low spend limit where supported. Check model access, billing and any age requirements for the intended user before enabling it. Each accepted request sends conversation text, selected code and tool results to the provider for processing. Keep web login credentials, session cookies and subscription sign-in tokens out of the bridge. The demo needs no API key.

## OpenCode Go in Kite Host

Select **OpenCode Go** in Kite Host, enter a [Console API key](https://opencode.ai/docs/console/api/#personal-api-keys) from a workspace with an active Go plan and use a bare model ID such as `kimi-k3`. Choose a model that supports coding tools and streaming. The [Go plan guide](https://opencode.ai/docs/console/go/#usage) lists eligible keys. Go and Go Plus cover the subscriber’s personal key and workspace service account keys. Go Teams covers member keys and excludes service accounts.

**Access matters.** [OpenCode’s terms](https://opencode.ai/legal/terms-of-service) limit use to your own internal purposes and require express written approval to make the service available to a third party. This applies even when the key stays on the host. Use this option only for your own authorized access or an arrangement OpenCode has approved.

**Check Use balance before starting.** Turn it off on the Go subscription page if you want requests to stop at the plan limits. When enabled, OpenCode can bill the workspace balance after the allowance runs out. Go Teams starts with this setting on. Kite neither reads nor changes it. The host’s daily request cap is separate from [Go’s shared usage limits](https://opencode.ai/docs/console/go/#usage-beyond-limits).

The `opencode-go` bridge uses the [Go Chat Completions endpoint](https://opencode.ai/docs/console/harnesses/#base-urls) at `https://opencode.ai/inference/go/openai/v1/chat/completions`. It identifies itself as `Kite-Studio/1.0` and sends a stable opaque project ID in `x-opencode-session`. For [tool continuations](https://opencode.ai/docs/models/#reasoning) it preserves the previous assistant’s supported reasoning field. Kite never retries on another provider, model or billing endpoint.

The host passes a synchronous `getSessionId()` callback to `createProviderBridge`. A missing or invalid active session blocks the request before it uses a local quota slot. The standalone VM bridge below has no access to active projects and cannot use Go.

## Thinking levels in Kite Host

The Windows controller embeds [the model list](efforts.json) also read by the host. **Auto** omits all extra inference fields. A model outside the list stays on Auto. The optional standalone VM bridge also uses provider defaults. Keep the JSON file alongside `provider.mjs` when copying the host.

For eligible [OpenAI models](https://developers.openai.com/api/docs/models/gpt-5.4-mini) and [Go models](https://models.dev/api.json), the bridge sets `reasoning_effort` for the full coding job, including tool calls. The levels shown for [Kimi K3.2 Flash](https://platform.kimi.ai/docs/guide/kimi-k3-2-flash-quickstart) are restricted to the subset supported by Go. Claude's [compatibility endpoint](https://platform.claude.com/docs/en/cli-sdks-libraries/libraries/openai-sdk#thinking-support) ignores that field. For the listed Claude 4.5 models, Kite instead requests 1,024, 2,048 or 4,096 thinking tokens for Low, Medium or High, respectively. Thinking shares the available output budget. Other Claude models stay on Auto.

The paired API exposes only the model name, current level, control type and allowed choices. Without host permission, devices cannot override the level. With permission, omitted means follow the host and `default` means use the provider default for that one message. Picture requests reject a level. The bridge discards inference fields supplied by the coding process.

## 1. Configure the trusted PC for the optional VM setup

Start a **fresh PowerShell window** in the project folder with Node 24. The example uses an OpenAI Chat Completions model. Replace the model ID with one supported by your API project that handles text, streaming and function calls. Copy the same model ID to the other two places shown below.

| `KITE_PROVIDER` | API credential and model |
| --- | --- |
| `openai` | [OpenAI API](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) key and a Chat Completions model, such as `gpt-5.4-mini` |
| `anthropic` | [Anthropic API](https://platform.claude.com/docs/en/cli-sdks-libraries/libraries/openai-sdk) key and Claude API model ID. This uses Anthropic's OpenAI compatibility layer for evaluation. It lacks prompt caching and some models limit forced tool choices. |
| `openrouter` | [OpenRouter API](https://openrouter.ai/docs/api_reference/overview) key and one fixed text model ID. Check the data policy of the upstream provider. No plugins, route suffixes or automatic fallback model lists are sent. |

Generate the shared **VM token** once in a private terminal. Save it in a password manager for the VM administrator. Run this command separately from the setup block.

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

The next block prompts for secrets without putting them in shell history. Run only the bridge in this window. Press Ctrl+C to stop it.

```powershell
$env:KITE_PROVIDER = 'openai'
$env:KITE_MODEL = 'gpt-5.4-mini'
$env:KITE_DAILY_CALLS = '30'
$env:KITE_MAX_TOKENS = '4096'
try {
    $env:KITE_VM_TOKEN = [System.Net.NetworkCredential]::new('', (Read-Host 'VM token' -AsSecureString)).Password
    $env:KITE_PROVIDER_KEY = [System.Net.NetworkCredential]::new('', (Read-Host 'Provider API key' -AsSecureString)).Password
    node host/provider.mjs
} finally {
    Remove-Item Env:KITE_PROVIDER_KEY, Env:KITE_VM_TOKEN -ErrorAction SilentlyContinue
}
```

In the separate **Kite host** terminal, set only the same model ID (`$env:KITE_MODEL = 'gpt-5.4-mini'`) and its own OpenCode connection settings. Do not copy the API key to the project, the Studio app, the VM or the Kite host terminal.

## 2. Limit network access

The bridge listens only on `127.0.0.1:7474`. Use a private HTTPS proxy accessible **only from the build VM**, with a different port from the Studio app. Keep the VM off the home LAN and block access to other host services and shared directories. Any code in the VM could obtain its limited VM token or try to spend the quota.

One option is [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve). Before serving, restrict TCP 8443 on the host to the VM in the tailnet's access rules. Check that broad existing allow rules do not grant other devices access. In another host terminal, if port 8443 is free, use the foreground proxy below. Stop it with Ctrl+C. Avoid public tunnels, Funnel and router port forwarding.

```powershell
tailscale serve --https=8443 http://127.0.0.1:7474
```

Use the private HTTPS name printed by Serve as the base in the next step. From the VM, sending an empty POST to `/v1/chat/completions` without authentication should return 401. The same port should be unreachable from the client device. These checks consume no model calls.

## 3. Configure the Linux build VM

Merge the following into the OpenCode service user's [OpenCode v2 configuration](https://opencode.ai/docs/config/) at `~/.config/opencode/opencode.jsonc`. Preserve the workspace permissions in [OPENCODE.md](OPENCODE.md). Replace the host name and both instances of the model ID. The [custom provider](https://opencode.ai/docs/providers/) ID is always `kite`.

```json
{
  "model": "kite/gpt-5.4-mini",
  "providers": {
    "kite": {
      "name": "Kite",
      "env": ["KITE_VM_TOKEN"],
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": {
        "baseURL": "https://HOST-NAME.TAILNET-NAME.ts.net:8443/v1",
        "encoding": "none"
      },
      "models": {
        "gpt-5.4-mini": {
          "name": "Kite coding",
          "capabilities": { "tools": true, "input": ["text"], "output": ["text"] },
          "limit": { "context": 24576, "output": 4096 }
        }
      }
    }
  }
}
```

In the VM's Bash terminal before launching the OpenCode server, set the **VM token only** for this provider and disable free hosted models. Use a dedicated VM account without previous provider logins. Restrict outbound access at the network boundary. OpenCode settings alone cannot isolate this VM.

```bash
read -rs -p "VM token: " KITE_VM_TOKEN
echo
export KITE_VM_TOKEN
export OPENCODE_DISABLE_FREE_MODELS=1
```

If the VM is reset or a token is exposed, stop the bridge, generate a new VM token, then restart both processes. Stop the bridge to halt future API spending. Calls already sent may still be billed.

## Limits and testing

- The bridge accepts only authenticated POSTs to `/v1/chat/completions`. It permits one active model call and rejects redirects, browser origins, media inputs and provider-native tools. Games can use inline code and drawings. Image generation requires a separate provider integration.
- Input is limited to 128 KiB of uncompressed JSON including tool definitions, output to 2 MiB, and a model call to 120 seconds. Large projects may need shorter conversations or smaller files. The host can set the maximum generated tokens from 1 to 16,384 per call. Keep the VM's output limit at or below that value.
- The daily cap counts upstream attempts, including failed requests, retries and extra tool turns. One prompt may make several calls. This limits calls, not dollars. Set 1–500 calls per UTC day. The default is 30. Each attempt creates an empty numbered file under `~/.kite-studio/provider-usage/YYYY-MM-DD/` on the host. Run under one stable Windows user. Deleting today's files resets its limit.
- To verify the bridge without charges, run `node --test test/provider.test.mjs test/reasoning.test.mjs test/navigation.test.mjs` in the project directory. The tests use fake provider replies and loopback requests. A live provider and cross-household connection still need separate tests.
