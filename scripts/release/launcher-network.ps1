# What a published launcher does with a slow titan.tf, a lost connection and
# files it has already (#1459): the same steps for two releases show what a
# change is worth. Changes this machine: for a throwaway runner only.
#
# Three parts that need nothing from each other, so each gets its own runner:
# home (pictures, size of answers, changing pages), pack (an install, a lost
# connection) and outage (GitHub and titan.tf don't answer).
#
#   pwsh scripts/release/launcher-network.ps1 -Setup <setup.exe> -Version <x.y.z> -Part home -Out <folder>
param(
	[Parameter(Mandatory)] [string] $Setup,
	[Parameter(Mandatory)] [string] $Version,
	[Parameter(Mandatory)] [ValidateSet('home', 'pack', 'outage')] [string] $Part,
	[string] $Out = 'out'
)
$ErrorActionPreference = 'Stop'
$Port = 9222
$SitePort = 4600
$Site = "http://localhost:$SitePort"
$Exe = "$env:LOCALAPPDATA\Titan Launcher\titan-desktop.exe"
$Notes = [System.Collections.Generic.List[string]]::new()
New-Item -ItemType Directory -Force $Out | Out-Null

function Add-Note([string] $Text) {
	$Notes.Add($Text)
	Write-Host $Text
}

function Invoke-Page([string] $Expression, [int] $Wait = 0) {
	$said = node "$PSScriptRoot/launcher-page.mjs" $Port $Expression $Wait
	if ($LASTEXITCODE) { throw "the page refused: $Expression" }
	$said | ConvertFrom-Json
}

# One of the launcher's own commands: its answer or error, and the seconds.
function Invoke-Launcher([string] $Command, [string] $Arguments = '{}', [string] $Answer = '0') {
	Invoke-Page "(()=>{const t=performance.now();const s=()=>Math.round((performance.now()-t)/100)/10;return window.__TAURI_INTERNALS__.invoke('$Command',$Arguments).then(a=>({ok:true,seconds:s(),answer:$Answer}),e=>({ok:false,seconds:s(),answer:e.message??String(e)}))})()"
}

function Start-Launcher([int] $Settle = 5) {
	Start-Process $Exe
	$null = Invoke-Page 'new Promise(done=>{const look=()=>document.documentElement?.dataset.appReady===undefined?setTimeout(look,50):done(1);look()})' 90
	Start-Sleep -Seconds $Settle
}

function Stop-Launcher {
	Get-Process titan-desktop -ErrorAction SilentlyContinue | Stop-Process -Force
	Start-Sleep -Seconds 5
}

function Open-Row([string] $Name) {
	$null = Invoke-Page "[...document.querySelectorAll('nav button')].find(row=>row.textContent.trim()==='$Name').click()"
	Start-Sleep -Seconds 3
}

function Get-Seen([string] $Step = 'look') { Invoke-RestMethod "$Site/check/$Step" }

function Save-Picture([string] $Name) {
	Add-Type -AssemblyName System.Windows.Forms, System.Drawing
	$area = [Windows.Forms.Screen]::PrimaryScreen.Bounds
	$picture = [Drawing.Bitmap]::new($area.Width, $area.Height)
	$canvas = [Drawing.Graphics]::FromImage($picture)
	$canvas.CopyFromScreen($area.Location, [Drawing.Point]::Empty, $area.Size)
	$picture.Save((Join-Path (Resolve-Path $Out) "$Name.png"))
	$canvas.Dispose(); $picture.Dispose()
}

# A step that can't be measured says so and leaves the others alone.
function Step([string] $Of, [string] $Name, [scriptblock] $Do) {
	if ($Of -ne $Part) { return }
	try { & $Do } catch { Add-Note "${Name}: not measured, $($_.Exception.Message)" }
}

$install = Start-Process $Setup -ArgumentList '/S' -PassThru
$null = $install.Handle
if (-not $install.WaitForExit(240000) -or $install.ExitCode) { throw 'the setup failed' }
$open = "--remote-debugging-port=$Port --remote-allow-origins=*"
$key = 'HKLM:\Software\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments'
New-Item -Force $key | Out-Null
Set-ItemProperty $key '*' $open
Set-ItemProperty $key 'titan-desktop.exe' $open
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = $open
$game = Join-Path $env:RUNNER_TEMP 'tf2'
New-Item -ItemType Directory -Force "$game\tf\custom" | Out-Null
Set-Content "$game\tf\gameinfo.txt" "`"GameInfo`"`n{`n`tgame `"Team Fortress 2`"`n}"

Start-Launcher ($Part -eq 'home' ? 15 : 5)
$null = Invoke-Launcher 'update_settings' "{patch:{tf2Path:'$($game.Replace('\', '/'))',autoUpdateContent:false}}"
Step home 'pictures on Home' {
	$all = @(Invoke-Page "[...new Set(performance.getEntriesByType('resource').filter(r=>r.initiatorType==='img'||r.initiatorType==='css').map(r=>r.name).filter(n=>n.startsWith('https://')))]")
	$sizes = $all | ForEach-Object -ThrottleLimit 8 -Parallel { (Invoke-WebRequest $_ -UseBasicParsing).RawContentLength }
	$bytes = ($sizes | Measure-Object -Sum).Sum
	$all | Set-Content "$Out/pictures.txt"
	Add-Note "pictures on Home: $($all.Count) from the web, $([math]::Round($bytes / 1KB)) KB"
}

Step home 'picture of Downloads' {
	Save-Picture 'home'
	Open-Row 'Downloads'
	$null = Invoke-Page "[...document.querySelectorAll('main *')].find(one=>!one.children.length&&one.textContent.trim()==='Freak Fortress')?.scrollIntoView({block:'center'})"
	Start-Sleep -Seconds 3
	Save-Picture 'downloads'
}

# From here on the launcher talks to launcher-site.mjs.
Stop-Launcher
$file = "$env:APPDATA\tf.titan.desktop\settings.json"
$settings = Get-Content $file -Raw | ConvertFrom-Json
$settings | Add-Member -Force siteUrl $Site
$settings | ConvertTo-Json -Depth 20 | Set-Content $file
$proxy = Start-Process node -ArgumentList "`"$PSScriptRoot/launcher-site.mjs`"", $SitePort -PassThru -NoNewWindow
Start-Sleep -Seconds 2
Start-Launcher

Step home 'answers of titan.tf' {
	$seen = (Get-Seen).seen
	foreach ($path in '/api/servers', '/api/content/packs') {
		$one = $seen.$path
		Add-Note "${path}: $([math]::Round($one.bytes / $one.requests / 1KB, 1)) KB an answer, compression: $($one.encoding)"
	}
}

Step home 'changing pages' {
	Open-Row 'Home'
	$null = Get-Seen 'clear'
	foreach ($round in 1..4) { Open-Row 'Downloads'; Open-Row 'Installations'; Open-Row 'Home' }
	Add-Note "12 changes of page: the pack list was asked for $([int](Get-Seen).seen.'/api/content/packs'.requests) times"
}

Step pack 'pack' {
	$ran = Invoke-Launcher 'install_content_pack' "{key:'core'}" '({mb:Math.round(a.downloadedBytes/1e5)/10,files:a.downloadedFiles,reused:a.reusedFiles})'
	Add-Note "Titan Core: $($ran.seconds) s, $($ran.answer | ConvertTo-Json -Compress)"
	$files = Get-ChildItem "$game\tf\custom" -Recurse -File
	$same = $files | Get-FileHash | Group-Object Hash
	Add-Note "Titan Core on disk: $($files.Count) files, $(@($same).Count) different ones"
}

Step pack 'lost connection' {
	$null = Invoke-Launcher 'uninstall_content_pack' "{key:'core'}"
	Set-NetFirewallProfile -All -Enabled True
	$log = Join-Path (Resolve-Path $Out) 'lost.log'
	$run = Start-Process node -ArgumentList "`"$PSScriptRoot/launcher-page.mjs`"", $Port, "`"window.__TAURI_INTERNALS__.invoke('install_content_pack',{key:'core'}).then(a=>'installed, '+a.downloadedFiles+' files',e=>'failed: '+(e.message??e))`"" -PassThru -NoNewWindow -RedirectStandardOutput $log -RedirectStandardError "$log.err"
	$null = $run.Handle
	$clock = [Diagnostics.Stopwatch]::StartNew()
	Start-Sleep -Seconds 4
	if ($run.HasExited) { throw "the install ended before the cut: $(Get-Content $log -Raw)" }
	New-NetFirewallRule -DisplayName 'launcher offline' -Program $Exe -Direction Outbound -Action Block | Out-Null
	$early = $run.WaitForExit(100000)
	Remove-NetFirewallRule -DisplayName 'launcher offline'
	if (-not $run.WaitForExit(300000)) { throw 'the install never ended' }
	Add-Note "no connection for $($early ? 'up to ' : '')100 s during an install: $((Get-Content $log -Raw).Trim()) after $([math]::Round($clock.Elapsed.TotalSeconds)) s"
}

Step outage 'GitHub' {
	Stop-Launcher
	# An address nobody answers on, for api.github.com only.
	Add-Content "$env:SystemRoot\System32\drivers\etc\hosts" "`n10.255.255.1 api.github.com"
	Clear-DnsClientCache
	Start-Process $Exe
	$null = Invoke-Page '1' 90
	$ran = Invoke-Launcher 'list_content_packs'
	Add-Note "GitHub doesn't answer: the list of Downloads after $($ran.seconds) s"
}

Step outage 'sign out' {
	$null = Invoke-Launcher 'start_sign_in'
	$end = (Get-Date).AddSeconds(60)
	while (-not ($state = (Get-Seen).signIn)) {
		if ((Get-Date) -gt $end) { throw 'no browser came' }
		Start-Sleep -Seconds 1
	}
	Start-Process $Exe "titan-desktop://auth?state=$state&code=$('c' * 32)"
	Start-Sleep -Seconds 10
	$who = Invoke-Launcher 'get_account' '{}' '(a?.user.name??null)'
	if ($who.answer -ne 'Check') { throw "not signed in: $($who | ConvertTo-Json -Compress)" }
	$null = Get-Seen 'slow?on=1'
	$ran = Invoke-Launcher 'sign_out'
	$who = Invoke-Launcher 'get_account' '{}' '(a?.user.name??null)'
	Add-Note "titan.tf doesn't answer: signed out after $($ran.seconds) s, still an account here: $($null -ne $who.answer)"
}

Step outage 'slow titan.tf' {
	$null = Get-Seen 'slow?on=1'
	$ran = Invoke-Launcher 'list_servers' '{}' 'a.length'
	Add-Note "titan.tf doesn't answer: the server list after $($ran.seconds) s, $($ran.ok ? "$($ran.answer) saved servers" : $ran.answer)"
}

Stop-Launcher
Stop-Process $proxy -Force
$Notes | Set-Content "$Out/notes.txt"
if ($env:GITHUB_STEP_SUMMARY) {
	@("### Titan Launcher $Version, network: $Part", '') + ($Notes | ForEach-Object { "- $_" }) + @('') | Add-Content $env:GITHUB_STEP_SUMMARY
}
$got = (Get-Item $Exe).VersionInfo.ProductVersion
if ($got -ne $Version) { throw "measured $got, not $Version" }
