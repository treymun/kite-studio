[CmdletBinding()]
param([switch]$Verify,[switch]$HomeClient)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

# Build the ordinary client ZIP first with windows/build.ps1.
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'dist'
$inputZip = Join-Path $dist 'Kite-Studio-Windows.zip'
if (!(Test-Path -LiteralPath $inputZip -PathType Leaf)) {
    throw 'Build the client first with windows/build.ps1.'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead($inputZip)
try {
    $count = @($archive.Entries | Where-Object { $_.Name -ieq 'connection.json' }).Count
    if ($count -ne [int]$HomeClient.IsPresent) {
        throw 'Wrong package for this target. Match the -HomeClient switch in both build and bundle, and keep personal packages private.'
    }
} finally { $archive.Dispose() }
$output = Join-Path $dist 'Kite-Studio.exe'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (!(Test-Path -LiteralPath $csc -PathType Leaf)) {
    throw 'The Windows .NET Framework 4.8 compiler could not be found.'
}
$cache = (New-Item -Path (Join-Path $PSScriptRoot '.cache') -ItemType Directory -Force).FullName
$stage = (New-Item -Path (Join-Path $cache ('bundle-' + [Guid]::NewGuid().ToString('N'))) -ItemType Directory).FullName
$iconTool = Join-Path $stage 'IconTool.exe'
$icon = Join-Path $stage 'Kite.ico'
$launcher = Join-Path $stage 'Kite-Studio.exe'
$stdout = Join-Path $stage 'check.out'
$stderr = Join-Path $stage 'check.err'
try {
    & $csc /nologo /optimize+ /platform:x64 "/out:$iconTool" (Join-Path $PSScriptRoot 'MakeIcon.cs')
    if ($LASTEXITCODE) { throw 'Could not compile the Kite icon generator.' }
    & $iconTool $icon
    if ($LASTEXITCODE) { throw 'Could not build the Kite icon.' }

    $manifest = Join-Path $PSScriptRoot 'KiteStudio.manifest'
    $options = @('/nologo','/target:winexe','/platform:x64','/optimize+','/reference:System.IO.Compression.dll',
        "/win32icon:$icon", "/win32manifest:$manifest", "/out:$launcher", "/resource:$inputZip,Kite.Client.zip")
    & $csc @options (Join-Path $PSScriptRoot 'Bundle.cs')
    if ($LASTEXITCODE) { throw 'Could not compile the Kite Studio launcher.' }

    if ($Verify) {
        # No app window opens in --verify mode. The launcher tests in a random temp directory.
        $test = Start-Process -FilePath $launcher -ArgumentList '--verify' -PassThru -Wait -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr
        if ($test.ExitCode -ne 0) { throw ('Bundle check failed. ' + (Get-Content -Raw -LiteralPath $stderr)) }
        Get-Content -LiteralPath $stdout
    }

    Copy-Item -LiteralPath $launcher -Destination $output -Force
    Write-Output "Built $output"
} finally {
    # Delete only files in this build's new private staging directory.
    if ((Split-Path -Parent $stage) -eq $cache -and (Split-Path -Leaf $stage) -match '^bundle-[a-f0-9]{32}$') {
        foreach ($path in @($iconTool, $icon, $launcher, $stdout, $stderr)) {
            if (Test-Path -LiteralPath $path -PathType Leaf) { Remove-Item -LiteralPath $path }
        }
        if (!(Get-ChildItem -LiteralPath $stage -Force)) { Remove-Item -LiteralPath $stage }
    }
}
