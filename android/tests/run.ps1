#requires -Version 7.3
<#
.SYNOPSIS
Run the production Android export parser on a local JVM and check wrapper source contracts.
#>
[CmdletBinding()]
param([string]$JdkHome)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$android = Split-Path -Parent $PSScriptRoot
$src = Join-Path $android 'src/studio/kite/client'
if (!$JdkHome) {
    $jdkRoot = Join-Path $android '.cache/jdk'
    if (!(Test-Path -LiteralPath $jdkRoot -PathType Container)) { throw 'Pass -JdkHome with the path to a local JDK 17 or later.' }
    $compilers = @(Get-ChildItem -LiteralPath $jdkRoot -Recurse -File -Filter javac.exe)
    if ($compilers.Count -ne 1) { throw 'Pass -JdkHome with the path to a single local JDK 17 or later.' }
    $JdkHome = $compilers[0].Directory.Parent.FullName
}
$javac = Join-Path $JdkHome 'bin/javac.exe'
$java = Join-Path $JdkHome 'bin/java.exe'
foreach ($tool in $javac, $java) {
    if (!(Test-Path -LiteralPath $tool -PathType Leaf)) { throw "Missing local test tool $tool" }
}

# Only these two files enter the JVM. No Android SDK, app profile or signing key is needed.
$testRoot = Get-Item -LiteralPath $PSScriptRoot -Force
if ($testRoot.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Refusing a linked test directory.' }
$leaf = 'classes-' + [Guid]::NewGuid().ToString('N')
$work = (New-Item -ItemType Directory -Path (Join-Path $testRoot.FullName $leaf)).FullName
try {
    & $javac -J-XX:-UsePerfData "-J-Djava.io.tmpdir=$work" "-J-Duser.home=$work" --release 8 -encoding UTF-8 -proc:none -classpath $work -d $work (Join-Path $src 'ExportFile.java') (Join-Path $PSScriptRoot 'ExportFileTest.java')
    & $java -XX:-UsePerfData "-Djava.io.tmpdir=$work" "-Duser.home=$work" -Xmx256m -classpath $work studio.kite.client.ExportFileTest
} finally {
    $output = Get-Item -LiteralPath $work -Force
    if ($output.Parent.FullName -ne $testRoot.FullName -or $output.Name -cne $leaf -or
            ($output.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Unexpected compiler output path.' }
    Remove-Item -LiteralPath $output.FullName -Recurse -Force
}

# These source checks flag changes for review. They never invoke the APK builder.
function Assert-KiteSource([bool]$Condition, [string]$Reason) {
    if (!$Condition) { throw "Android source contract changed. $Reason" }
}
[xml]$manifest = Get-Content -LiteralPath (Join-Path $android 'AndroidManifest.xml') -Raw -Encoding UTF8
$ns = 'http://schemas.android.com/apk/res/android'
$package = $manifest.DocumentElement.GetAttribute('package')
$app = $manifest.SelectSingleNode('/manifest/application')
$permissions = $manifest.SelectNodes('/manifest/*[starts-with(name(),"uses-permission")]')
Assert-KiteSource ($permissions.Count -eq 1 -and $permissions[0].GetAttribute('name',$ns) -ceq 'android.permission.INTERNET') 'Review app permissions.'
Assert-KiteSource ($app.GetAttribute('allowBackup',$ns) -ceq 'false' -and $app.GetAttribute('usesCleartextTraffic',$ns) -ceq 'false') 'Disable backup and cleartext.'
$components = $app.SelectNodes('activity|activity-alias|provider|receiver|service')
Assert-KiteSource ($components.Count -eq 1 -and $components[0].LocalName -eq 'activity') 'Review the launcher and other app components.'
$activity = $components[0].GetAttribute('name',$ns)
if ($activity.StartsWith('.')) { $activity = $package + $activity }
Assert-KiteSource ($package -ceq 'studio.kite.client' -and $activity -ceq 'studio.kite.client.MainActivity') 'Unexpected source manifest or launcher.'

$builder = Get-Content -LiteralPath (Join-Path $android 'build.ps1') -Raw -Encoding UTF8
Assert-KiteSource ($builder.Contains("'studio.kite.home'") -and $builder.Contains("'--rename-manifest-package'") -and $builder.Contains('studio\.kite\.client\.MainActivity')) 'Review private package isolation and launcher check.'
$public = [regex]::Match($builder, '(?s)\$assets\s*=\s*@\((.*?)\)').Groups[1].Value
$listed = @([regex]::Matches($public, "'([^']+)'") | ForEach-Object { $_.Groups[1].Value })
Assert-KiteSource ($listed.Count -gt 0 -and $listed -notcontains 'connection.json') 'The public asset list must exclude host configuration.'

$client = Get-Content -LiteralPath (Join-Path $src 'StudioWebClient.java') -Raw -Encoding UTF8
$main = Get-Content -LiteralPath (Join-Path $src 'MainActivity.java') -Raw -Encoding UTF8
$allowed = @([regex]::Matches($client, 'case\s+"([^"]+)"\s*:') | ForEach-Object { $_.Groups[1].Value })
Assert-KiteSource (!(Compare-Object -CaseSensitive ($listed + 'connection.json') $allowed)) 'Synchronize the flat WebView allowlist and APK assets.'
Assert-KiteSource ($client.Contains('"studio.kite.example"') -and $client.Contains('"https://" + HOST') -and $client.Contains('ORIGIN + "/index.html"')) 'Review the virtual HTTPS origin.'
Assert-KiteSource ($client.Contains('!HOME.equals(url) : !framePage(url)') -and $client.Contains('!main && path.startsWith("/api/")')) 'Review frame and remote API navigation.'
Assert-KiteSource ($client.Contains('!"https".equals(uri.getScheme())') -and $client.Contains('"about:blank".equals(url) || "about:srcdoc".equals(url)')) 'Review allowed request and preview schemes.'
Assert-KiteSource ($client -cmatch 'onReceivedSslError\([^{]*\)\s*\{\s*handler\.cancel\(\);') 'TLS errors must cancel.'
Assert-KiteSource (($main + $client) -notmatch '\b(addJavascriptInterface|getIntent|loadDataWithBaseURL|proceed)\s*\(') 'Review native bridges, external inputs or trust overrides.'
foreach ($required in 'setAllowFileAccess(false)', 'setAllowContentAccess(false)', 'setWebContentsDebuggingEnabled(false)',
        'MIXED_CONTENT_NEVER_ALLOW', 'Uri.parse(StudioWebClient.ORIGIN)', 'StudioWebClient.HOME.equals(view.getUrl())',
        'Intent.ACTION_CREATE_DOCUMENT', 'ContentResolver.SCHEME_CONTENT', 'Intent.FLAG_GRANT_WRITE_URI_PERMISSION') {
    Assert-KiteSource ($main.Contains($required)) "Missing $required"
}
$webApp = Get-Content -LiteralPath (Join-Path (Split-Path -Parent $android) 'web/app.js') -Raw -Encoding UTF8
Assert-KiteSource ($main.Contains('"kite-save-port-v1"') -and $webApp.Contains("'kite-save-port-v1'") -and $webApp.Contains("'kite-save-v1\n'")) 'Review the export channel handshake.'
Assert-KiteSource ($webApp.Contains('!e.isTrusted') -and $webApp.Contains('e.source!==null') -and $webApp.Contains('e.ports?.length!==1')) 'Review save-channel source restrictions.'
Write-Output "Android source checks passed for manifest, build variants, WebView, export handoff and $($listed.Count) public assets."
