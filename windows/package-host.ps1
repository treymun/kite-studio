$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$version='24.24.0'
$cache=(New-Item -ItemType Directory -Path (Join-Path $PSScriptRoot '.cache') -Force).FullName
$name="node-v$version-win-x64"
$source=Join-Path $cache "$name.zip"
if (!(Test-Path -LiteralPath $source)) {
    Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/v$version/$name.zip" -OutFile $source
}
if ((Get-FileHash -Algorithm SHA256 -LiteralPath $source).Hash -ne '97CDE0E6F2BFC44422CDB37EA507CA06F257B8BD70852EE532D44684E46561FC') { throw 'Unexpected Node.js archive checksum.' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$dist=(New-Item -ItemType Directory -Path (Join-Path $root 'dist') -Force).FullName
$stage=(New-Item -ItemType Directory -Path (Join-Path $cache ([Guid]::NewGuid().ToString('N')))).FullName
$app=(New-Item -ItemType Directory -Path (Join-Path $stage 'Kite Host')).FullName
$runtime=(New-Item -ItemType Directory -Path (Join-Path $app 'runtime')).FullName
$zip=[IO.Compression.ZipFile]::OpenRead($source)
try {
    foreach ($file in @('node.exe','LICENSE')) {
        [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry("$name/$file"),(Join-Path $runtime $file))
    }
} finally { $zip.Dispose() }
foreach ($file in @('Kite Host.cmd','MANUAL-VM.md','MANUAL-START.txt')) {
    Copy-Item -LiteralPath (Join-Path $root $file) -Destination $app
}
foreach ($sub in @('host','web')) {
    $dest=(New-Item -ItemType Directory -Path (Join-Path $app $sub)).FullName
    foreach($file in (Get-ChildItem -LiteralPath (Join-Path $root $sub) -File)) {
        if($file.Extension -in '.mjs','.md','.html','.css','.js','.webmanifest','.svg','.png','.jpg' -or $file.Name -in 'three-license.txt','babylon-license.txt','rot-license.txt','phaser-license.txt','matter-license.txt','svg-license.txt','efforts.json') {
            Copy-Item -LiteralPath $file.FullName -Destination $dest
        }
    }
}
$out=Join-Path $stage 'Kite-Studio-Host.zip'
[IO.Compression.ZipFile]::CreateFromDirectory($app,$out,[IO.Compression.CompressionLevel]::Optimal,$true)
Copy-Item -LiteralPath $out -Destination $dist -Force
Expand-Archive -LiteralPath $out -DestinationPath $dist -Force
Write-Output "Built $dist\Kite-Studio-Host.zip"
if ((Split-Path -Parent (Resolve-Path -LiteralPath $stage).Path) -eq $cache -and (Split-Path -Leaf $stage) -match '^[0-9a-f]{32}$') {
    Remove-Item -LiteralPath $stage -Recurse -Force
}
