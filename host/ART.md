# Optional pictures in Kite Studio

The live Windows host can send a drawing description directly to the [OpenAI Images API](https://developers.openai.com/api/reference/resources/images/methods/generate). The art feature is off until you configure a dedicated key. You can keep using a different model provider for coding.

Use a separate OpenAI API project with access to [GPT Image 2.5 Flare](https://developers.openai.com/api/docs/models/gpt-image-2.5-flare). Restrict the key to image generation where available. Image calls have their own API charges. Review pricing, parental permission and [OpenAI's safeguards for users under 18](https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance) before enabling this feature. Keep personal information out of descriptions. For a child below 13 or the applicable age of digital consent, OpenAI calls for Zero Data Retention before processing personal data. This prototype does not configure it.

## Enable on the trusted host

In the Windows **Studio host** terminal, set the normal live OpenCode settings first. Use this block in place of the usual host start command. The key stays in this process environment. Keep it out of the VM, code files, pairing form and client app.

```powershell
$env:KITE_ART_DAILY = '3'
try {
    $env:KITE_ART_KEY = [System.Net.NetworkCredential]::new('', (Read-Host 'Dedicated OpenAI image API key' -AsSecureString)).Password
    node host/studio.mjs
} finally {
    Remove-Item Env:KITE_ART_KEY -ErrorAction SilentlyContinue
}
```

Start the host without `KITE_ART_KEY` to turn off new pictures. The demo never submits image requests.

## Make and save a picture

Select **Make a picture** inside a project. Enter up to 1,000 characters. For example, try “Two friendly robots sharing a picnic on the moon.” Save a picture before creating the next one. The project keeps its latest preview and prompt history on the host. Each image request sends only the new description plus a family-friendly illustration instruction. It does not send the project files or prior images.

- The service requests one low-quality 1024 × 1024 PNG with the default content filter. This filter and the illustration instructions cannot guarantee that every result is appropriate. Supervise its use.
- The host accepts inline PNG data only, with a 3,000,000-character base64 limit and a 120-second timeout. It never follows a returned image link. Simplify the scene if the preview is too large.
- The daily allowance is shared by all devices. It defaults to 3 attempts per UTC day and supports 1–10. Each attempt creates an empty file in `~/.kite-studio/art-usage/YYYY-MM-DD/` on the host. Declined, failed and cancelled requests count once submitted. The provider can still bill for work already performed.
- Run `node --test test/art.test.mjs` for a local check with simulated replies. These tests do not use an API key or spend credits.
