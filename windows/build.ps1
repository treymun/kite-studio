[CmdletBinding()]
param([switch]$TestOnly, [switch]$Verify, [switch]$HomeClient)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (!(Test-Path -LiteralPath $compiler)) { throw 'Enable .NET Framework 4.8 on 64-bit Windows first.' }
$cache = (New-Item -ItemType Directory -Path (Join-Path $PSScriptRoot '.cache') -Force).FullName
$version = '1.0.4402.50'
$package = Join-Path $cache "WebView2.$version.nupkg"
$expected = 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'
if (!(Test-Path -LiteralPath $package)) {
    $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg"
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $package
}
if ((Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash -ne $expected) {
    throw "The Microsoft WebView2 package has the wrong checksum. Check $package before retrying."
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$stage = (New-Item -ItemType Directory -Path (Join-Path $cache ([Guid]::NewGuid().ToString('N')))).FullName
$app = (New-Item -ItemType Directory -Path (Join-Path $stage 'Kite Studio')).FullName
$core = Join-Path $app 'Microsoft.Web.WebView2.Core.dll'
$forms = Join-Path $app 'Microsoft.Web.WebView2.WinForms.dll'
$zip = [IO.Compression.ZipFile]::OpenRead($package)
try {
    foreach ($file in @('lib/net462/Microsoft.Web.WebView2.Core.dll', 'lib/net462/Microsoft.Web.WebView2.WinForms.dll',
            'runtimes/win-x64/native/WebView2Loader.dll', 'LICENSE.txt', 'NOTICE.txt')) {
        $entry = $zip.GetEntry($file)
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $app $entry.Name))
    }
} finally { $zip.Dispose() }

$iconTool = Join-Path $stage 'IconTool.exe'
$icon = Join-Path $stage 'Kite.ico'
& $compiler /nologo /optimize+ /platform:x64 "/out:$iconTool" (Join-Path $PSScriptRoot 'MakeIcon.cs')
if ($LASTEXITCODE) { throw 'Icon compiler failed.' }
& $iconTool $icon
if ($LASTEXITCODE) { throw 'Icon generation failed.' }
$main = Join-Path $PSScriptRoot 'KiteStudio.cs'
$manifest = Join-Path $PSScriptRoot 'KiteStudio.manifest'
$options = @('/nologo', '/optimize+', '/platform:x64', "/win32icon:$icon", "/win32manifest:$manifest", "/reference:$core", "/reference:$forms")
& $compiler @options /target:winexe "/out:$app\Kite Studio.exe" $main
if ($LASTEXITCODE) { throw 'Kite Studio compilation failed.' }

$source = if ($TestOnly) { Join-Path $PSScriptRoot 'test' } else { Join-Path $root 'web' }
if (!(Test-Path -LiteralPath (Join-Path $source 'index.html'))) { throw "Missing $source\index.html" }
$static = (New-Item -ItemType Directory -Path (Join-Path $app 'web')).FullName
foreach ($file in Get-ChildItem -LiteralPath $source -File -Recurse) {
    if ($file.Name -ieq 'connection.json') { throw 'Private addresses must never be stored with source assets. Use -HomeClient for a personal client.' }
    if ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Links are not allowed in web assets.' }
    if ($file.Extension -notin '.html','.css','.js','.mjs','.webmanifest','.png','.webp','.jpg','.jpeg','.svg','.ico','.woff','.woff2','.ttf','.txt','.json') { continue }
    $dest = Join-Path $static $file.FullName.Substring($source.Length + 1)
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest))
    Copy-Item -LiteralPath $file.FullName -Destination $dest
}

if ($HomeClient -and !$TestOnly) {
    $location=Get-Content -LiteralPath (Join-Path $env:LOCALAPPDATA 'Kite Studio\Host\connection.json') -Raw | ConvertFrom-Json
    if ($location.origin -notmatch '^https://kite-[a-f0-9]{32}\.[a-z0-9.-]+$') { throw 'Invalid relay origin.' }
    @{origin=$location.origin} | ConvertTo-Json -Compress | Set-Content -LiteralPath (Join-Path $static 'connection.json') -Encoding utf8
}
if (!$TestOnly) {
    $dist = (New-Item -ItemType Directory -Path (Join-Path $root 'dist') -Force).FullName
    $output = Join-Path $dist 'Kite-Studio-Windows.zip'
    $archive = Join-Path $stage 'Kite-Studio-Windows.zip'
    [IO.Compression.ZipFile]::CreateFromDirectory($app, $archive, [IO.Compression.CompressionLevel]::Optimal, $true)
}
if ($TestOnly -or $Verify) {
    $testExe = Join-Path $app 'Smoke.exe'
    & $compiler @options /target:exe /main:Smoke "/out:$testExe" $main (Join-Path $PSScriptRoot 'Smoke.cs')
    if ($LASTEXITCODE) { throw 'Smoke test compilation failed.' }
    $testArgs = '"' + $app + '"'
    if (!$TestOnly) { $testArgs += ' ui' }
    $outLog = Join-Path $stage 'smoke.log'
    $errLog = Join-Path $stage 'smoke.err'
    if ($TestOnly) {
        $check = Start-Process -FilePath $testExe -ArgumentList $testArgs -WindowStyle Hidden -PassThru -Wait -RedirectStandardOutput $outLog -RedirectStandardError $errLog
        Get-Content -LiteralPath $outLog
        if ($check.ExitCode -ne 0) { throw (Get-Content -LiteralPath $errLog -Raw) }
    } else {
        Push-Location $root
        try {
            & node test/desktop.mjs $app
            if ($LASTEXITCODE) { throw 'Windows client verification failed.' }
        } finally { Pop-Location }
    }
}
if (!$TestOnly) {
    # The ZIP was created before the smoke test and contains neither test code nor a browser profile.
    $previous = Join-Path $dist 'Kite Studio\web\connection.json'
    if (!$HomeClient -and (Test-Path -LiteralPath $previous)) {
        throw 'This output folder contains a personalized client. Build public packages from a clean checkout.'
    }
    Copy-Item -LiteralPath $archive -Destination $output -Force
    $running = Get-Process -Name 'Kite Studio' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq (Join-Path $dist 'Kite Studio\Kite Studio.exe') }
    if ($running) {
        if ($HomeClient) {
            @{origin=$location.origin} | ConvertTo-Json -Compress | Set-Content -LiteralPath (Join-Path $static 'connection.json') -Encoding utf8
        }
        Copy-Item -Path (Join-Path $static '*') -Destination (Join-Path $dist 'Kite Studio\web') -Force
        Write-Output 'App in use. Only web assets and ZIP updated. Close it and rebuild to update the extracted exe.'
    } else { Expand-Archive -LiteralPath $archive -DestinationPath $dist -Force }
    Write-Output "Built $output"
}
if ((Split-Path -Parent (Resolve-Path -LiteralPath $stage).Path) -eq $cache -and (Split-Path -Leaf $stage) -match '^[0-9a-f]{32}$') {
    Remove-Item -LiteralPath $stage -Recurse -Force
}
