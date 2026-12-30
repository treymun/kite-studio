# Experimental Android test build

From the repository root on Windows x64, use PowerShell 7.3 or newer.

```powershell
pwsh -NoProfile -File android/build.ps1
```

The script writes **android/.cache/Kite-Studio-test.apk** for local evaluation. It builds the neutral client with package name `studio.kite.client`, minimum Android 10 (API 29) and target Android 15 (API 35). It never installs the APK, launches an emulator, uploads files or connects to a Kite host.

### Code-only pairing

After configuring a remote Windows host, run `pwsh -NoProfile -File android/build.ps1 -HomeClient` on that PC. The separate `studio.kite.home` build in `android/.cache/private/Kite-Studio-Home-test.apk` includes the host HTTPS address. Give this file only to the intended user. Keep it out of releases, public repositories and shared folders. A one-time pairing code is still required.

## Local tools and downloads

The script prefers JDK 17 or newer from `JAVA_HOME`, the command path or Android Studio. It looks in `ANDROID_HOME`, `ANDROID_SDK_ROOT` or the standard local SDK directory for an existing Android 35 platform and Build Tools 35 or newer. Supply explicit paths to select a particular installation.

```powershell
pwsh -NoProfile -File android/build.ps1 -JdkHome 'C:\Tools\jdk-17' -SdkRoot 'C:\Tools\Android\Sdk' -Offline
```

The first build can fetch approximately 398 MB when no tools are installed. Downloads stay in the ignored `android/.cache` directory. SHA-256 pins in the script are checked on every use. To prohibit downloads after the cache is populated, run `pwsh -NoProfile -File android/build.ps1 -Offline`.

- [Eclipse Temurin 17 archive](https://github.com/adoptium/temurin17-binaries/releases/tag/jdk-17.0.21.1%2B2) supplies the JDK. The script extracts a temporary copy and leaves system settings alone.
- [Google Maven AAPT2](https://developer.android.com/tools/aapt2#download_aapt2), [R8's D8 compiler](https://r8.googlesource.com/r8/+/refs/heads/main/README.md) and [apksig](https://android.googlesource.com/platform/tools/apksig/) compile resources and bytecode, then sign and verify the APK.
- Without a local `platforms/android-35/android.jar`, the script uses [Robolectric's source-built Android 15 framework](https://central.sonatype.com/artifact/org.robolectric/android-all/15-robolectric-12650502) for compile-time references. The artifact's POM specifies Apache 2.0. Its references include internal APIs. Use an existing public Android 35 SDK to check API visibility before release. Neither the framework nor the build utilities ship in the app.

The script does not run an installer or accept SDK licenses. Java compiler annotation processing is disabled. No Gradle project, cloud account, API key or signing service is needed.

## Signing and verification

The first build generates a dedicated test certificate and stores its key and random password together in `android/.cache/evaluation.p12` and `android/.cache/evaluation.pass`. Keep that directory private. Share only the APK for evaluation. Anyone with access to both files can sign compatible updates. Losing the pair creates a new signing identity on a fresh build. Android ordinarily requires removing the old installation before installing a differently signed copy, which can erase local app data.

For an update from a clean checkout, pass `-EvaluationSigningDirectory` with the absolute path to the previous build’s private evaluation directory. The build reads the existing pair in place. A missing or incomplete directory stops the build. Keep the same evaluation identity across updates, and keep separate identities for public and personal builds.

The build checks the manifest, launcher, SDK levels, internet-only permission, resource table alignment, DEX header and activity descriptor, v2/v3 signatures, signing identity and exact bytes of all allowlisted web assets. It rejects linked inputs and unexpected `connection.json` files. The private variant expects the validated origin. The test signer in this directory runs on the build machine only.

A passing build verifies package structure. On-device checks still need a compatible Android System WebView, pairing with an authorized test host, a preview and an export. Use a separate managed signing identity and a normal public SDK release process for distribution.
