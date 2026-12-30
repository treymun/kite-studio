#requires -Version 7.2
<#
.SYNOPSIS
Run the Windows integration checks repeatedly against a frozen local snapshot.
.EXAMPLE
pwsh -NoProfile -File test/windows-soak.ps1 -Once -NodeTests
.EXAMPLE
pwsh -NoProfile -File test/windows-soak.ps1 -Minutes 180 -IntervalSeconds 180 -HostIntervalSeconds 90 -NodeTests
.DESCRIPTION
Windows x64 only. Requires the cached WebView2 NuGet package, installed WebView2
runtime, .NET Framework compiler and Node. No dependencies are downloaded.
Checks run sequentially on independent schedules, with missed ticks skipped.
Minutes limits when a new check may start. The last check may run for up to
TimeoutSeconds longer. Each client pass alternates fake preset / no preset.
The command fails at the end if any check failed. Only JSONL remains in
windows/.cache. Run once before unattended use on a new source revision.
#>
[CmdletBinding()]
param(
    [ValidateRange(0.01,1440)][double]$Minutes=120,
    [ValidateRange(1,86400)][int]$IntervalSeconds=120,
    [ValidateRange(1,86400)][int]$ClientIntervalSeconds=$IntervalSeconds,
    [ValidateRange(1,86400)][int]$HostIntervalSeconds=$IntervalSeconds,
    [ValidateRange(1,86400)][int]$NodeIntervalSeconds=$IntervalSeconds,
    [ValidateRange(10,3600)][int]$TimeoutSeconds=360,
    [ValidateRange(0,65536)][int]$MinimumFreeMB=2048,
    [switch]$NodeTests,
    [switch]$PlayRounds,
    [switch]$Once,
    [switch]$StartNeutral
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
if(!$IsWindows -or ![Environment]::Is64BitProcess){throw 'Use 64-bit PowerShell 7 on Windows.'}
$root=Split-Path -Parent $PSScriptRoot
$cache=Join-Path $root 'windows\.cache'
$node=(Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$pwsh=Join-Path $PSHOME 'pwsh.exe'
$package='WebView2.1.0.4402.50.nupkg'
$expected='CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'
$fakeOrigin='https://kite-0123456789abcdef0123456789abcdef.example.invalid'
$runId='soak-'+[Guid]::NewGuid().ToString('N').Substring(0,12)
$sandbox=Join-Path $cache $runId
$seed=Join-Path $sandbox 'seed'
$checkRoot=Join-Path $sandbox 'work'
$journal=Join-Path $cache "$runId.jsonl"

function Assert-KiteRegularPath([string]$Path){
    $item=Get-Item -LiteralPath $Path -Force
    if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw "Refusing linked path $Path"}
}
function Write-KiteResult([hashtable]$Record){
    $Record.utc=[DateTime]::UtcNow.ToString('o')
    $line=ConvertTo-Json -InputObject $Record -Depth 5 -Compress
    [IO.File]::AppendAllText($journal,$line+[Environment]::NewLine)
    Write-Output $line
}
function Remove-KiteRunFolder([string]$Path){
    if(!(Test-Path -LiteralPath $Path)){return}
    # Only this invocation's newly created, random run folder and its fixed
    # work subdirectory are eligible. Never enumerate or purge other runs.
    Assert-KiteRegularPath $cache
    Assert-KiteRegularPath $sandbox
    Assert-KiteRegularPath $Path
    $full=(Resolve-Path -LiteralPath $Path).ProviderPath
    if(($full -ne $sandbox -and $full -ne $checkRoot) -or
       (Split-Path -Parent $sandbox) -ne $cache -or
       (Split-Path -Leaf $sandbox) -notmatch '^soak-[0-9a-f]{12}$'){
        throw 'Unexpected soak cleanup target.'
    }
    for($i=0;$i -lt 8;$i++){
        try{Remove-Item -LiteralPath $full -Recurse -Force;return}
        catch{
            if(!(Test-Path -LiteralPath $full)){return}
            if($i -eq 7){throw}
            Start-Sleep -Milliseconds 500
        }
    }
}
function Copy-KiteSnapshot {
    # A positive list keeps connection files, profiles, generated clients,
    # runtime binaries and personal build state out of the snapshot.
    $files=@{
        windows=@('build.ps1','KiteStudio.cs','KiteStudio.manifest','MakeIcon.cs','Smoke.cs')
        controller=@('Host.cs','build.ps1')
        web=@('app.js','app.webmanifest','aurora.png','covers.svg','dawn.png','dusk.png','index.html',
              'ink.html','kite.svg','orbit.html','vault.html','vault.jpg','skies.svg','starcatcher.html','studio.css','studio.js',
              'editor.js','editor.css','workbench.js','workbench.css','photos.js','photos.css','ideas.js','ideas.css','style.css','syntax.js','three-license.txt','three.min.js',
              'ridge.html','signal.html','ember.html','wreck.html','farm.html',
              'ridge.jpg','signal.jpg','sample.jpg','ink.jpg','orbit.jpg','ember.jpg','wreck.jpg','farm.jpg',
              'babylon.min.js','rot.min.js','phaser.min.js','matter.min.js','svg.min.js',
              'babylon-license.txt','rot-license.txt','phaser-license.txt','matter-license.txt','svg-license.txt')
        host=@('example.mjs','engines.mjs','studio.mjs','opencode.mjs','provider.mjs','art.mjs','remix.mjs','versions.mjs','efforts.json')
        test=@('desktop.mjs')
    }
    if($NodeTests){
        $files.test+=@(Get-ChildItem -LiteralPath $PSScriptRoot -File -Filter '*-player.mjs' | Sort-Object Name | Select-Object -ExpandProperty Name)
        $files.test+=@(Get-ChildItem -LiteralPath $PSScriptRoot -File -Filter '*.test.mjs' | Sort-Object Name | Select-Object -ExpandProperty Name)
        if($files.test.Count -lt 2){throw 'Missing Node test sources.'}
    }
    $manifest=[Collections.Generic.List[string]]::new()
    foreach($group in ($files.Keys | Sort-Object)){
        Assert-KiteRegularPath (Join-Path $root $group)
        $dest=Join-Path $seed $group
        [void][IO.Directory]::CreateDirectory($dest)
        foreach($file in $files[$group]){
            $source=Join-Path $root $group $file
            Assert-KiteRegularPath $source
            $copy=Join-Path $dest $file
            [IO.File]::Copy($source,$copy)
            $manifest.Add("$group/$file "+(Get-FileHash -LiteralPath $copy -Algorithm SHA256).Hash)
        }
    }
    $sdk=Join-Path $seed 'windows\.cache' $package
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $sdk))
    [IO.File]::Copy((Join-Path $cache $package),$sdk)
    if((Get-FileHash -LiteralPath $sdk -Algorithm SHA256).Hash -ne $expected){throw 'Wrong WebView2 package checksum.'}
    # In this disposable copy only, make the downloader unreachable and skip
    # inspection of running clients. Every build destination is brand new.
    $scriptFile=Join-Path $seed 'windows\build.ps1'
    $source=[IO.File]::ReadAllText($scriptFile)
    if(!$source.Contains($expected) -or !$source.Contains('1.0.4402.50')){throw 'Update the offline SDK pin to match windows/build.ps1.'}
    $source=$source -replace '(?m)^[ \t]*Invoke-WebRequest[^\r\n]*','    throw "Offline package missing."'
    $source=$source -replace '(?m)^[ \t]*\$running\s*=\s*Get-Process[^\r\n]*','    $$running = $$null'
    if($source -match 'Invoke-WebRequest|Get-Process' -or !$source.Contains('$running = $null')){throw 'Review client build isolation before running.'}
    [IO.File]::WriteAllText($scriptFile,$source)
    return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes(($manifest -join "|"))))
}

function Test-KiteClientArchive([bool]$Preset){
    $archive=[IO.Compression.ZipFile]::OpenRead((Join-Path $checkRoot 'dist\Kite-Studio-Windows.zip'))
    try{
        $names=@($archive.Entries | ForEach-Object {$_.FullName.Replace('\','/')})
        foreach($item in 'Kite Studio.exe','web/index.html','web/ink.html','web/orbit.html','web/vault.html','web/vault.jpg','web/starcatcher.html'){
            if($names -notcontains "Kite Studio/$item"){throw "Missing archive entry $item"}
        }
        if($names -match '(?i)/(profile/|Smoke\.exe$|settings.*\.dpapi$|devices\.json$)'){throw 'Unexpected private or test files in client ZIP.'}
        $settings=@($archive.Entries | Where-Object {$_.Name -eq 'connection.json'})
        if($settings.Count -ne [int]$Preset){throw 'Wrong preset count in client ZIP.'}
        if($Preset){
            $reader=[IO.StreamReader]::new($settings[0].Open())
            try{$origin=($reader.ReadToEnd() | ConvertFrom-Json).origin}finally{$reader.Dispose()}
            if($origin -cne $fakeOrigin){throw 'Unexpected preset in client ZIP.'}
        }
    }finally{$archive.Dispose()}
}

function Invoke-KiteCheck([string]$Name,[bool]$Preset){
    Copy-Item -LiteralPath $seed -Destination $checkRoot -Recurse -Force
    $start=[Diagnostics.ProcessStartInfo]::new()
    $start.FileName=$pwsh
    $start.WorkingDirectory=$checkRoot
    $start.UseShellExecute=$false
    $start.CreateNoWindow=$true
    $start.WindowStyle='Hidden'
    $start.RedirectStandardError=$true
    $start.RedirectStandardOutput=$true
    $start.Environment.Clear()
    foreach($key in 'SystemRoot','WINDIR','SYSTEMDRIVE','PATHEXT','ComSpec','ProgramFiles','ProgramFiles(x86)','ProgramW6432','ProgramData','NUMBER_OF_PROCESSORS','OS','PROCESSOR_ARCHITECTURE'){
        $value=[Environment]::GetEnvironmentVariable($key)
        if($null -ne $value){$start.Environment[$key]=$value}
    }
    $start.Environment['PATH']=($PSHOME,(Split-Path -Parent $node),"$env:WINDIR\System32",$env:WINDIR) -join ';'
    $start.Environment['POWERSHELL_TELEMETRY_OPTOUT']='1'
    $start.Environment['POWERSHELL_UPDATECHECK']='Off'
    if($PlayRounds){$start.Environment['KITE_EXTENDED_VERIFY']='1'}
    $start.Environment['WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS']='--disable-background-networking --disable-component-update --disable-sync --no-first-run --disable-domain-reliability'
    $profileRoot=Join-Path $checkRoot 'user'
    foreach($pair in @{HOME='home';USERPROFILE='home';LOCALAPPDATA='local';APPDATA='roaming';TEMP='tmp';TMP='tmp'}.GetEnumerator()){
        $start.Environment[$pair.Key]=[IO.Directory]::CreateDirectory((Join-Path $profileRoot $pair.Value)).FullName
    }
    if($Name -eq 'node'){
        $start.FileName=$node
        $arguments=@('--test','--test-concurrency=2')+@(Get-ChildItem -LiteralPath (Join-Path $checkRoot 'test') -File -Filter '*.test.mjs' | Sort-Object Name | Select-Object -ExpandProperty FullName)
    }else{
        $build=if($Name -eq 'client'){'windows\build.ps1'}else{'controller\build.ps1'}
        $arguments=@('-NoLogo','-NoProfile','-NonInteractive','-File',(Join-Path $checkRoot $build),'-Verify')
        if($Name -eq 'client' -and $Preset){
            $folder=Join-Path $start.Environment['LOCALAPPDATA'] 'Kite Studio\Host'
            [void][IO.Directory]::CreateDirectory($folder)
            [IO.File]::WriteAllText((Join-Path $folder 'connection.json'),(@{origin=$fakeOrigin}|ConvertTo-Json -Compress))
            $arguments+='-HomeClient'
        }
    }
    foreach($arg in $arguments){$start.ArgumentList.Add($arg)}
    $proc=[Diagnostics.Process]::new()
    $proc.StartInfo=$start
    $started=$false
    try{
        $started=$proc.Start()
        if(!$started){throw 'Could not start check.'}
        $stdout=$proc.StandardOutput.ReadToEndAsync()
        $stderr=$proc.StandardError.ReadToEndAsync()
        if(!$proc.WaitForExit($TimeoutSeconds*1000)){throw [TimeoutException]::new("Exceeded $TimeoutSeconds seconds.")}
        if(![Threading.Tasks.Task]::WaitAll([Threading.Tasks.Task[]]@($stdout,$stderr),5000)){throw 'Child kept the output stream open.'}
        if($proc.ExitCode -ne 0){throw "Exit code $($proc.ExitCode). $($stdout.Result) $($stderr.Result)"}
        if($Name -eq 'client'){Test-KiteClientArchive $Preset}
        if($Name -eq 'host' -and !(Test-Path -LiteralPath (Join-Path $checkRoot 'dist\Kite Home\Kite Host.exe') -PathType Leaf)){throw 'Missing verified host executable.'}
    }finally{
        if($started -and !$proc.HasExited){
            $proc.Kill($true)
            [void]$proc.WaitForExit(10000)
        }
        $proc.Dispose()
    }
}

Assert-KiteRegularPath (Join-Path $root 'windows')
Assert-KiteRegularPath $cache
Assert-KiteRegularPath (Join-Path $cache $package)
$jobs=@(
    @{name='client';seconds=$ClientIntervalSeconds;due=0;count=0;failed=0}
    @{name='host';seconds=$HostIntervalSeconds;due=0;count=0;failed=0}
)
if($NodeTests){$jobs+=@{name='node';seconds=$NodeIntervalSeconds;due=0;count=0;failed=0}}
[void](New-Item -ItemType Directory -Path $sandbox)
$errors=0
try{
    $digest=Copy-KiteSnapshot
    Write-KiteResult @{event='start';sourceSha256=$digest;sdkSha256=$expected;minutes=$Minutes;once=[bool]$Once;timeout=$TimeoutSeconds;log=(Split-Path -Leaf $journal);jobs=$jobs}
    $clock=[Diagnostics.Stopwatch]::StartNew()
    do{
        foreach($job in $jobs){
            $elapsed=$clock.Elapsed.TotalSeconds
            if(!$Once -and ($elapsed -lt $job.due -or $elapsed -ge $Minutes*60)){continue}
            if(!$Once -and $MinimumFreeMB -and (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory -lt ($MinimumFreeMB*1024)){
                $job.due=$elapsed+[Math]::Min(180,$job.seconds)
                Write-KiteResult @{event='deferred';check=$job.name;reason='low available memory'}
                continue
            }
            $preset=$job.name -eq 'client' -and (($job.count%2 -eq 0) -xor [bool]$StartNeutral)
            $job.count++
            $variant=if($job.name -ne 'client'){'fixture'}elseif($preset){'synthetic'}else{'neutral'}
            $record=@{event='begin';check=$job.name;iteration=$job.count;variant=$variant}
            Write-KiteResult $record
            try{
                Invoke-KiteCheck $job.name $preset
                $record.ok=$true
            }catch{
                $job.failed++
                $errors++
                $record.ok=$false
                $record.timeout=$_.Exception -is [TimeoutException]
                $detail=$_.Exception.Message.Replace($sandbox,'<run>').Replace($root,'<source>')
                $record.detail=$detail.Substring([Math]::Max(0,$detail.Length-3000))
            }finally{
                $record.event='end'
                $record.milliseconds=[Math]::Round(($clock.Elapsed.TotalSeconds-$elapsed)*1000)
                Write-KiteResult $record
                Remove-KiteRunFolder $checkRoot
            }
            do{$job.due+=$job.seconds}while($job.due -le $clock.Elapsed.TotalSeconds)
        }
        if($Once){break}
        $next=($jobs | ForEach-Object {$_.due} | Measure-Object -Minimum).Minimum
        $pause=[Math]::Min([double]$next,$Minutes*60)-$clock.Elapsed.TotalSeconds
        if($pause -gt 0){Start-Sleep -Milliseconds ([int][Math]::Ceiling($pause*1000))}
    }while($clock.Elapsed.TotalMinutes -lt $Minutes)
    Write-KiteResult @{event='summary';jobs=$jobs;failures=$errors;seconds=[Math]::Round($clock.Elapsed.TotalSeconds,2)}
}finally{
    Remove-KiteRunFolder $sandbox
}
if($errors){throw "$errors check(s) failed. See $journal"}
