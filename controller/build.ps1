[CmdletBinding()]
param([switch]$Verify,[switch]$Snapshots,[switch]$Isolated)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root=Split-Path -Parent $PSScriptRoot
$compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$temp=(New-Item -ItemType Directory -Path (Join-Path $PSScriptRoot '.build') -Force).FullName
$output=if($Isolated){$temp}else{(New-Item -ItemType Directory -Path (Join-Path $root 'dist\Kite Home') -Force).FullName}
$icon=Join-Path $temp 'Kite.ico'
$generator=Join-Path $temp 'MakeIcon.exe'
& $compiler /nologo /target:exe /platform:x64 "/out:$generator" (Join-Path $root 'windows\MakeIcon.cs')
if($LASTEXITCODE){throw 'Icon compiler failed.'}
& $generator $icon
if($LASTEXITCODE){throw 'Cannot generate the Kite icon.'}
$target=Join-Path $output 'Kite Host.exe'
$web=(New-Item -ItemType Directory -Path (Join-Path $output 'web') -Force).FullName
foreach($name in 'dusk.png','aurora.png','dawn.png'){
  $art=Join-Path $root "web\$name"
  if(Test-Path -LiteralPath $art -PathType Leaf){
    Copy-Item -LiteralPath $art -Destination (Join-Path $web $name) -Force
  }
}
$manifest=Join-Path $root 'windows\KiteStudio.manifest'
& $compiler /nologo /target:winexe /platform:x64 /optimize+ /utf8output /codepage:65001 "/resource:$root\host\efforts.json,Kite.efforts.json" /reference:System.Security.dll /reference:System.Web.Extensions.dll "/out:$target" "/win32manifest:$manifest" "/win32icon:$icon" (Join-Path $PSScriptRoot 'Host.cs')
if($LASTEXITCODE){throw 'Kite Host compilation failed.'}
if($Verify -or $Snapshots){
  $arguments='--verify'
  if($Snapshots){
    $failure=Join-Path $temp 'failure.log'
    if(Test-Path -LiteralPath $failure -PathType Leaf){Remove-Item -LiteralPath $failure}
    $arguments+=' "'+$temp+'"'
  }
  $check=Start-Process -FilePath $target -ArgumentList $arguments -PassThru -WindowStyle Hidden -Wait
  if($check.ExitCode -ne 0){
    if($Snapshots -and (Test-Path -LiteralPath $failure -PathType Leaf)){Write-Warning (Get-Content -LiteralPath $failure -Raw)}
    throw "Kite Host verification failed with code $($check.ExitCode)."
  }
  Write-Output 'Kite Host controller checks passed.'
  if($Snapshots){Write-Output "Synthetic host previews saved in $temp"}
}
Write-Output "Built $target"
