# Android client checks

From the repository root, run this in PowerShell 7.3 or later on Windows.

```powershell
.\android\tests\run.ps1
```

The runner uses the single JDK in `android\.cache\jdk`. To choose a different local JDK 17 or later, pass `-JdkHome 'C:\path\to\jdk'`. It needs no Android SDK, network, signing credentials, emulator or attached phone. Compilation uses Java 8 compatibility, matching the app. Temporary classes are removed from the tests directory after each run.

## Coverage

- The JVM runs the production `ExportFile.parse` method with synthetic data. Checks cover valid Unicode filenames, unpaired surrogates, control characters, path separators, extension and MIME mapping, malformed envelopes and Base64, and the signature bytes of PNG, JPEG and WebP files.
- Boundary cases include the 128-character filename limit in Java UTF-16 units, the exact 10 MiB decoded limit, and oversized inputs whose encoded length still fits. The parser identifies image signatures without decoding image contents. It treats HTML and C++ as opaque bytes.
- Source checks compare the build’s public asset list with the WebView allowlist and check the manifest, separate home package, launcher, HTTPS origin, navigation rules, WebView settings and save-channel handoff. These checks deliberately flag source contract changes for review. The APK builder separately checks the actual launchable activity after packaging.

## Still needs an Android runtime

On a test device, check that both variants can coexist, a public build asks for the host address, a private build asks only for its pairing code, and a sandboxed preview cannot initiate a native save. Exercise Save and Cancel in the system picker, verify the saved bytes, then reopen the app and check rotation, keyboard insets, system Back, and pairing persistence. The local checks do not install or run an APK.
