#requires -Version 7.3
<#
.SYNOPSIS
Build and verify a locally signed evaluation APK. The default build has no host address.
#>
[CmdletBinding()]
param(
    [string]$JdkHome = $env:JAVA_HOME,
    [string]$SdkRoot = ($env:ANDROID_HOME ?? $env:ANDROID_SDK_ROOT),
    [string]$EvaluationSigningDirectory,
    [switch]$Offline,
    [switch]$HomeClient
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if (-not $IsWindows) { throw 'This build script uses Windows executables.' }

$web = Join-Path (Split-Path $PSScriptRoot -Parent) 'web'
$cache = Join-Path $PSScriptRoot '.cache'
$assets = @(
    'index.html','style.css','studio.css','editor.css','workbench.css','photos.css','ideas.css','ideas.js',
    'app.js','studio.js','editor.js','workbench.js','photos.js','syntax.js',
    'starcatcher.html','ink.html','orbit.html','vault.html','vault.jpg','kite.svg','dusk.png','aurora.png',
    'dawn.png','covers.svg','skies.svg','app.webmanifest','three.min.js','three-license.txt',
    'ridge.html','signal.html','ember.html','wreck.html','farm.html',
    'ridge.jpg','signal.jpg','sample.jpg','ink.jpg','orbit.jpg','ember.jpg','wreck.jpg','farm.jpg',
    'babylon.min.js','rot.min.js','phaser.min.js','matter.min.js','svg.min.js',
    'babylon-license.txt','rot-license.txt','phaser-license.txt','matter-license.txt','svg-license.txt'
)
function Assert-LocalInput([string]$Path) {
    $item = Get-Item -LiteralPath $Path -Force
    if ($item.LinkType -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Linked build input refused: $Path"
    }
    if ($item.Name -eq 'connection.json') { throw 'Use a clean checkout without a private connection.json.' }
}
function Test-InputTree([string]$Path) {
    Assert-LocalInput $Path
    foreach ($item in Get-ChildItem -LiteralPath $Path -Force) {
        if ($item.PSIsContainer) { Test-InputTree $item.FullName }
        else { Assert-LocalInput $item.FullName }
    }
}
function Get-PinnedTool([string]$Name, [string]$Url, [string]$Sha256) {
    $file = Join-Path $cache $Name
    if (-not (Test-Path -LiteralPath $file)) {
        if ($Offline) { throw "Missing cached build prerequisite: $Name" }
        Write-Host "Fetching $Name"
        $temp = Join-Path $work "$Name.part"
        & "$env:SystemRoot\System32\curl.exe" --disable --proto '=https' --fail --silent --show-error --location --retry 2 --max-time 300 --output $temp $Url
        if ((Get-FileHash -LiteralPath $temp).Hash -ne $Sha256) { throw "Unexpected download hash: $Name" }
        [IO.File]::Move($temp, $file)
    }
    Assert-LocalInput $file
    if ((Get-FileHash -LiteralPath $file).Hash -ne $Sha256) { throw "Unexpected cache hash: $Name" }
    return $file
}

Assert-LocalInput $PSScriptRoot
Assert-LocalInput "$PSScriptRoot/AndroidManifest.xml"
if (Test-Path -LiteralPath "$PSScriptRoot/connection.json") { throw 'Keep host addresses out of the source tree.' }
foreach ($inputTree in @($web, "$PSScriptRoot/res", "$PSScriptRoot/src", "$PSScriptRoot/tools")) {
    Test-InputTree $inputTree
}
if (-not (Test-Path -LiteralPath $cache)) { New-Item -ItemType Directory -Path $cache | Out-Null }
Assert-LocalInput $cache
# A release can use its original evaluation signer without copying secrets
# into the clean checkout. Never create or replace an external signer.
$signing = $cache
if ($PSBoundParameters.ContainsKey('EvaluationSigningDirectory')) {
    if ([string]::IsNullOrWhiteSpace($EvaluationSigningDirectory)) { throw 'Select an existing evaluation signing directory.' }
    Assert-LocalInput $EvaluationSigningDirectory
    $signing = (Get-Item -LiteralPath $EvaluationSigningDirectory).FullName
    foreach ($name in 'evaluation.p12','evaluation.pass') {
        if (-not (Test-Path -LiteralPath "$signing/$name" -PathType Leaf)) { throw 'Incomplete evaluation signing directory.' }
        Assert-LocalInput "$signing/$name"
    }
}
$work = Join-Path $cache ([IO.Path]::GetRandomFileName())
New-Item -ItemType Directory -Path $work | Out-Null
try {
    $null = New-Item -ItemType Directory -Path "$work/assets/web","$work/gen","$work/classes","$work/dex","$work/signer"
    foreach ($name in $assets) { Copy-Item -LiteralPath "$web/$name" -Destination "$work/assets/web/$name" }
    $mode = 'public'
    $packageName = 'studio.kite.client'
    $rename = @()
    if ($HomeClient) {
        $mode = 'home'
        $packageName = 'studio.kite.home'
        $rename = @('--rename-manifest-package',$packageName)
        # Use only the HTTPS origin. Never copy the host's registration, keys or device profile.
        $configFile = Join-Path $env:LOCALAPPDATA 'Kite Studio/Host/connection.json'
        try {
            $origin = (Get-Content -LiteralPath $configFile -Raw | ConvertFrom-Json).origin
            if ($origin -isnot [string] -or $origin -cnotmatch '^https://kite-[0-9a-f]{32}\.[a-z0-9.-]+\z') { throw 'Invalid origin' }
        } catch { throw 'Configure the private HTTPS connection in Kite Host before building with -HomeClient.' }
        [IO.File]::WriteAllText("$work/assets/web/connection.json",(@{origin=$origin}|ConvertTo-Json -Compress))
        $assets += 'connection.json'
    }

    # Prefer a local JDK. Extract downloaded tools fresh from checked archives.
    if (-not $JdkHome) {
        $javac = Get-Command javac.exe -CommandType Application -ErrorAction SilentlyContinue
        if ($javac) { $JdkHome = Split-Path (Split-Path $javac.Source -Parent) -Parent }
        elseif (Test-Path "$env:ProgramFiles/Android/Android Studio/jbr/bin/javac.exe") {
            $JdkHome = "$env:ProgramFiles/Android/Android Studio/jbr"
        } else {
            $archive = Get-PinnedTool 'temurin17.zip' `
                'https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.21.1%2B2/OpenJDK17U-jdk_x64_windows_hotspot_17.0.21.1_2.zip' `
                'eafba0944f777abdc74d5aad16049c9b5a1275b6ce99e2939ba9f7f3e6f08c87'
            [IO.Compression.ZipFile]::ExtractToDirectory($archive, $work)
            $JdkHome = "$work/jdk-17.0.21.1+2"
        }
    }
    $bin = (Get-Item -LiteralPath "$JdkHome/bin").FullName
    foreach ($tool in 'java','javac','jar','keytool') {
        if (-not (Test-Path -LiteralPath "$bin/$tool.exe")) { throw "JDK missing $tool.exe. Set -JdkHome to JDK 17 or newer." }
    }
    $google = 'https://dl.google.com/dl/android/maven2/com/android/tools'
    if (-not $SdkRoot) { $SdkRoot = "$env:LOCALAPPDATA/Android/Sdk" }
    $framework = "$SdkRoot/platforms/android-35/android.jar"
    $javaLibrary = @()
    if (-not (Test-Path -LiteralPath $framework -PathType Leaf)) {
        Write-Warning 'Experimental build using the Android 15 source-built framework. This does not enforce public API visibility.'
        $framework = Get-PinnedTool 'android-all-15.jar' `
            'https://repo.maven.apache.org/maven2/org/robolectric/android-all/15-robolectric-12650502/android-all-15-robolectric-12650502.jar' `
            '6c0670454f6fcee9f1b17aa393e81d71bf26e7e6ae7c5777ed3924b062191d5b'
        $javaLibrary = @('--lib', $JdkHome)
    }
    $tools = Get-ChildItem -LiteralPath "$SdkRoot/build-tools" -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match '^\d+\.\d+\.\d+$' -and [version]$_.Name -ge [version]'35.0.0' } |
        Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
    if ($tools -and (Test-Path -LiteralPath "$tools/aapt2.exe") -and
        (Test-Path -LiteralPath "$tools/lib/d8.jar") -and (Test-Path -LiteralPath "$tools/lib/apksigner.jar")) {
        $aapt = "$tools/aapt2.exe"
        $d8 = "$tools/lib/d8.jar"
        $signer = "$tools/lib/apksigner.jar"
    } else {
        $aaptArchive = Get-PinnedTool 'aapt2-8.13.2-14304508-windows.jar' `
            "$google/build/aapt2/8.13.2-14304508/aapt2-8.13.2-14304508-windows.jar" `
            '5dc730c3dc454b76d779a46036c06fd9c874039a31e22214434ecdbe64c3300a'
        [IO.Compression.ZipFile]::ExtractToDirectory($aaptArchive, "$work/aapt")
        $aapt = "$work/aapt/aapt2.exe"
        if ((Get-FileHash -LiteralPath $aapt).Hash -ne '1f02121ed78cf80865c1dfae460d227021bc64338f307591a6a8686f0e100233') {
            throw 'Unexpected AAPT2 executable hash.'
        }
        $d8 = Get-PinnedTool 'r8-8.13.25.jar' "$google/r8/8.13.25/r8-8.13.25.jar" `
            '0d4f2f68c4fcbc9434eff122f41feb6fb1d98efd2faa530cec1abacab1cea03d'
        $signer = Get-PinnedTool 'apksig-8.13.2.jar' "$google/build/apksig/8.13.2/apksig-8.13.2.jar" `
            'c070ed1394629d74641aa0906f60b2ffa1ee77e6366a1f93437f59717b1aeb89'
    }

    & $aapt compile --dir "$PSScriptRoot/res" -o "$work/res.zip"
    & $aapt link -o "$work/unsigned.apk" --manifest "$PSScriptRoot/AndroidManifest.xml" -I $framework `
        --min-sdk-version 29 --target-sdk-version 35 --java "$work/gen" @rename "$work/res.zip"
    $sources = @(Get-ChildItem -LiteralPath "$PSScriptRoot/src","$work/gen" -File -Filter '*.java' -Recurse).FullName
    & "$bin/javac.exe" --release 8 -encoding UTF-8 -proc:none -g:none -classpath $framework -d "$work/classes" @sources
    & "$bin/jar.exe" --create --file "$work/classes.jar" --no-manifest -C "$work/classes" .
    & "$bin/java.exe" -Xmx512m -cp $d8 com.android.tools.r8.D8 --min-api 29 --release --lib $framework @javaLibrary --output "$work/dex" "$work/classes.jar"
    # Windows AAPT2 can emit backslashes for nested asset paths. Use explicit ZIP names.
    $entries = foreach ($name in $assets) { '-C'; $work; "assets/web/$name" }
    & "$bin/jar.exe" --update --file "$work/unsigned.apk" -C "$work/dex" classes.dex @entries
    & "$bin/javac.exe" --release 17 -encoding UTF-8 -proc:none -cp $signer -d "$work/signer" "$PSScriptRoot/tools/TestSign.java"

    $keystore = "$signing/evaluation.p12"
    $password = "$signing/evaluation.pass"
    $output = "$cache/Kite-Studio-test.apk"
    if ($HomeClient) {
        $privateDir = Join-Path $cache 'private'
        [void][IO.Directory]::CreateDirectory($privateDir)
        Assert-LocalInput $privateDir
        $output = Join-Path $privateDir 'Kite-Studio-Home-test.apk'
    }
    foreach ($entry in $keystore,$password,$output) {
        if (Test-Path -LiteralPath $entry) { Assert-LocalInput $entry }
    }
    if (-not (Test-Path -LiteralPath $keystore)) {
        if ($PSBoundParameters.ContainsKey('EvaluationSigningDirectory')) { throw 'Evaluation signer unavailable.' }
        $random = [Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
        [IO.File]::WriteAllText("$work/local.pass", [Convert]::ToHexString($random))
        & "$bin/keytool.exe" -genkeypair -keystore "$work/local.p12" -storetype PKCS12 -alias kite `
            -keyalg RSA -keysize 3072 -validity 3650 -dname 'CN=Kite Studio Local Evaluation' `
            -storepass:file "$work/local.pass" -keypass:file "$work/local.pass"
        [IO.File]::Move("$work/local.pass", $password)
        [IO.File]::Move("$work/local.p12", $keystore)
    }
    & "$bin/java.exe" -cp "$signer;$work/signer" TestSign $work $keystore $password $mode
    $badge = & $aapt dump badging "$work/signed.apk"
    if (-not ($badge -cmatch "^package: name='$([regex]::Escape($packageName))' .*compileSdkVersion='35'") -or
        -not ($badge -cmatch "^(?:minSdkVersion|sdkVersion):'29'") -or
        -not ($badge -cmatch "^targetSdkVersion:'35'") -or
        -not ($badge -cmatch "^launchable-activity: name='studio\.kite\.client\.MainActivity'") -or
        @( $badge -cmatch '^uses-permission' ).Count -ne 1 -or
        -not ($badge -cmatch "^uses-permission: name='android\.permission\.INTERNET'")) {
        throw 'Package or platform check failed.'
    }
    [IO.File]::Move("$work/signed.apk", $output, $true)
    Write-Host "Experimental local test APK: $output"
    Write-Host "SHA-256 $((Get-FileHash -LiteralPath $output).Hash)"
} finally {
    $run = Get-Item -LiteralPath $work -Force
    if ($run.Parent.FullName -eq (Get-Item -LiteralPath $cache -Force).FullName -and -not $run.LinkType) {
        Remove-Item -LiteralPath $run.FullName -Recurse -Force
    }
}
