[CmdletBinding()]
param([switch]$Verify)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

# Official Windows-host LLVM-MinGW release. The pinned digest is published at
# https://api.github.com/repos/mstorsjo/llvm-mingw/releases/tags/20261215
$release = '20261215'
$name = "llvm-mingw-$release-ucrt-x86_64"
$digest = '3A8A99A53BA23F48E8F9C41214E3170A97AEB1B0B7D9DD2EB4E2C514669A2797'
$url = "https://github.com/mstorsjo/llvm-mingw/releases/download/$release/$name.zip"
$root = Split-Path -Parent $PSScriptRoot
$dest = (New-Item -ItemType Directory -Path (Join-Path $root 'dist\Kite Home\compiler') -Force).FullName
if ((Get-Item -LiteralPath $dest).Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw 'Expected a local compiler directory.'
}
$zipPath = Join-Path $dest "$name.zip"
if (!(Test-Path -LiteralPath $zipPath -PathType Leaf)) {
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $zipPath -TimeoutSec 240
}
if ((Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash -ne $digest) {
    throw "The compiler ZIP did not match the pinned release checksum. Please check $zipPath."
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression
$zip = [IO.Compression.ZipFile]::OpenRead($zipPath)
$prefix = "$name/"
$seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
[void]$seen.Add($dest)
try {
    foreach ($item in $zip.Entries) {
        if (!$item.FullName.StartsWith($prefix, [StringComparison]::Ordinal)) {
            throw 'Unexpected path in compiler archive.'
        }
        $suffix = $item.FullName.Substring($prefix.Length)
        if (!$suffix) { continue }
        $target = [IO.Path]::GetFullPath([IO.Path]::Combine($dest, $suffix)).TrimEnd('\')
        if (!$target.StartsWith($dest + '\', [StringComparison]::OrdinalIgnoreCase) -or $suffix.Contains(':')) {
            throw "Unexpected compiler path $suffix"
        }
        $parent = [IO.Path]::GetDirectoryName($target)
        if (!$seen.Contains($parent)) { throw "Unverified parent directory for $suffix" }
        if ($suffix.EndsWith('/')) {
            $folder = [IO.Directory]::CreateDirectory($target)
            if ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Unexpected link at $target" }
            [void]$seen.Add($target)
        } elseif ([IO.File]::Exists($target)) {
            $existing = [IO.FileInfo]::new($target)
            if (($existing.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $existing.Length -ne $item.Length) {
                throw "Unexpected existing file at $target"
            }
            $sha = [Security.Cryptography.SHA256]::Create()
            $old = $existing.OpenRead()
            $expected = $item.Open()
            try {
                if ([BitConverter]::ToString($sha.ComputeHash($old)) -ne [BitConverter]::ToString($sha.ComputeHash($expected))) {
                    throw "Existing file differs from the verified release at $target"
                }
            } finally {
                $old.Dispose()
                $expected.Dispose()
                $sha.Dispose()
            }
        } else {
            [IO.Compression.ZipFileExtensions]::ExtractToFile($item, $target, $false)
        }
    }
} finally { $zip.Dispose() }

$compiler = Join-Path $dest 'bin\clang++.exe'
& $compiler --version
if ($LASTEXITCODE) { throw 'LLVM-MinGW could not start.' }
if ($Verify) {
    $testDir = (New-Item -ItemType Directory -Path (Join-Path $dest ('check-' + [Guid]::NewGuid().ToString('N')))).FullName
    $source = Join-Path $testDir 'check.cpp'
    $program = Join-Path $testDir 'check.exe'
    @'
#include <windows.h>
#include <iostream>
#include <vector>
int main() {
    const std::vector<int> values{16, 26};
    std::cout << "Kite C++ " << values[0]+values[1] << std::endl;
    return GetCurrentProcessId() != 0 ? 0 : 1;
}
'@ | Set-Content -LiteralPath $source -Encoding Ascii
    & $compiler -std=c++17 -O2 -static $source -o $program
    if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $program -PathType Leaf)) { throw 'C++ smoke test compilation failed.' }
    $message = & $program
    if ($LASTEXITCODE -ne 0 -or $message -ne 'Kite C++ 42') { throw 'The compiler output did not run successfully.' }
    Write-Output "Verified a standalone C++ program with Windows headers: $message"
}
