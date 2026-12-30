#requires -Version 7.0
[CmdletBinding()]
param([switch]$SkipCompiler, [switch]$RemoteSetup)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-StrictMode -Version Latest
if (!$IsWindows -or ![Environment]::Is64BitProcess) { throw 'Use 64-bit PowerShell 7 on Windows x64.' }

$root = Split-Path -Parent $PSScriptRoot
$tar = Join-Path $env:SystemRoot 'System32\tar.exe'
if (!(Test-Path -LiteralPath $tar -PathType Leaf)) { throw 'Windows tar.exe is required.' }
if (Test-Path -LiteralPath (Join-Path $root 'web\connection.json')) {
    throw 'Keep web/ free of host addresses. Use -RemoteSetup to generate a paired client.'
}
if (!$RemoteSetup -and (Test-Path -LiteralPath (Join-Path $root 'dist\Kite Studio\web\connection.json'))) {
    throw 'This dist directory contains a remote client. Move dist aside before making a local build.'
}

function New-BuildDirectory([string]$path) {
    $dir = [IO.Directory]::CreateDirectory($path)
    if ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Unexpected directory link at $path" }
    return $dir.FullName
}
$cache = New-BuildDirectory (Join-Path $PSScriptRoot '.cache')
$dist = New-BuildDirectory (Join-Path $root 'dist')
$app = New-BuildDirectory (Join-Path $dist 'Kite Home')
$runtime = New-BuildDirectory (Join-Path $app 'runtime')
$modules = New-BuildDirectory (Join-Path $app 'host')
$web = New-BuildDirectory (Join-Path $app 'web')
$marker = Join-Path $app 'local-only.txt'
$nodeName = 'node-v24.24.0-win-x64'
$stage = Join-Path $cache ('home-' + [Guid]::NewGuid().ToString('N'))
[void](New-Item -ItemType Directory -Path $stage)

function Get-PinnedArchive([string]$name, [string]$url, [string]$sha256) {
    $file = Join-Path $cache $name
    $existing = Test-Path -LiteralPath $file -PathType Leaf
    $candidate = $file
    if (!$existing) {
        $candidate = Join-Path $stage 'download.tmp'
        Write-Host "Fetching $name"
        Invoke-WebRequest -Uri $url -OutFile $candidate -TimeoutSec 300
    }
    if ((Get-FileHash -LiteralPath $candidate -Algorithm SHA256).Hash -ne $sha256) {
        throw "Unexpected SHA-256 for $name. Check $file before retrying."
    }
    if (!$existing) {
        [void](New-BuildDirectory (Split-Path -Parent $file))
        Move-Item -LiteralPath $candidate -Destination $file
    }
    return $file
}

$previousPath = $env:PATH
try {
    $nodeZip = Get-PinnedArchive "$nodeName.zip" "https://nodejs.org/dist/v24.24.0/$nodeName.zip" '97CDE0E6F2BFC44422CDB37EA507CA06F257B8BD70852EE532D44684E46561FC'
    $cli = Get-PinnedArchive 'opencode-test\cli.tgz' 'https://registry.npmjs.org/@opencode/cli-windows-x64/-/cli-windows-x64-2.7.0.tgz' '00E438DAF7C55947F97DC4EC21A04831DE9D244152F881E214123AAC2CA46254'
    $license = Get-PinnedArchive 'opencode-2.7.0-LICENSE' 'https://raw.githubusercontent.com/anomalyco/opencode/v2.7.0/LICENSE' '625F0F619133F89BBBB2ABE37369613DFA1885EBA1E50D02170DEB62BB42CB6B'

    # Use the npm shipped with this exact Node release. Only Node and its license ship.
    & $tar -xf $nodeZip -C $stage "$nodeName/node.exe" "$nodeName/LICENSE" "$nodeName/node_modules/npm"
    if ($LASTEXITCODE) { throw 'Node.js extraction failed.' }
    $tools = Join-Path $stage $nodeName
    $node = Join-Path $tools 'node.exe'
    $env:PATH = "$tools;$previousPath"
    Copy-Item -LiteralPath $node,(Join-Path $tools 'LICENSE') -Destination $runtime -Force
    & $tar -xf $cli -C $stage 'package/bin/opencode.exe'
    if ($LASTEXITCODE) { throw 'OpenCode extraction failed.' }
    $opencode = Join-Path $stage 'package\bin\opencode.exe'
    if ((Get-FileHash -LiteralPath $opencode -Algorithm SHA256).Hash -ne 'C5B30F63511B44E04F3D1C4A5474EE03133E2549047032F932D9E7CB4F121522') {
        throw 'Unexpected OpenCode executable.'
    }
    Copy-Item -LiteralPath $opencode -Destination $runtime -Force
    Copy-Item -LiteralPath $license -Destination (Join-Path $runtime 'OpenCode-LICENSE.txt') -Force

    foreach ($name in 'art.mjs','engines.mjs','example.mjs','home.mjs','opencode.mjs','provider.mjs','relay.mjs','studio.mjs','remix.mjs','versions.mjs','efforts.json','package.json','package-lock.json') {
        Copy-Item -LiteralPath (Join-Path $root "host\$name") -Destination $modules -Force
    }
    Push-Location -LiteralPath $modules
    try {
        & $node (Join-Path $tools 'node_modules\npm\bin\npm-cli.js') ci --ignore-scripts --no-fund --no-audit --prefer-offline --no-update-notifier --cache (Join-Path $cache 'npm') --userconfig (Join-Path $stage 'empty.npmrc')
        if ($LASTEXITCODE) { throw 'Locked host dependencies could not be installed.' }
        & $node --input-type=module -e "await import('./relay.mjs'); await import('./studio.mjs'); await import('./provider.mjs')"
        if ($LASTEXITCODE) { throw 'Could not load the packaged host modules.' }
    } finally { Pop-Location }

    # Keep implicit startup local until a matched client has passed all checks.
    Set-Content -LiteralPath $marker -Value 'Start in local demo mode. Run windows/build-home.ps1 -RemoteSetup to create a matched remote client.' -Encoding ascii
    if (!$SkipCompiler) { & (Join-Path $PSScriptRoot 'compiler.ps1') -Verify }
    & (Join-Path $root 'controller\build.ps1') -Verify
    if ($RemoteSetup) {
        # Explicit opt-in. Reserve the address without opening a public route.
        & $node (Join-Path $modules 'relay.mjs')
        if ($LASTEXITCODE) { throw 'Relay registration failed. Check your connection and try again.' }
    }
    & (Join-Path $PSScriptRoot 'build.ps1') -Verify -HomeClient:$RemoteSetup
    & (Join-Path $PSScriptRoot 'bundle.ps1') -Verify -HomeClient:$RemoteSetup

    # The verified bundle limits the allowed file names. Never copy a relay preset into the host web root.
    $archive = [IO.Compression.ZipFile]::OpenRead((Join-Path $dist 'Kite-Studio-Windows.zip'))
    try {
        foreach ($entry in $archive.Entries) {
            if ($entry.FullName -cmatch '^Kite Studio/web/[^/\\]+$' -and $entry.Name -ne 'connection.json') {
                [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $web $entry.Name), $true)
            }
        }
    } finally { $archive.Dispose() }
    Copy-Item -LiteralPath (Join-Path $dist 'Kite-Studio.exe') -Destination $app -Force
    if ($RemoteSetup) { Remove-Item -LiteralPath $marker }
    Write-Output "Ready to open: $app\Kite Host.exe"
    if (!$RemoteSetup) { Write-Output 'Local demo only. Enter the displayed loopback URL and code in Kite-Studio.exe.' }
} finally {
    $env:PATH = $previousPath
    $resolved = (Resolve-Path -LiteralPath $stage).Path
    if ((Split-Path -Parent $resolved) -eq $cache -and (Split-Path -Leaf $resolved) -match '^home-[0-9a-f]{32}$') {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
