# Local update-chain E2E on a loopback test site, fully isolated under a scratch RUNE_DIRS_ROOT.
# The scratch install root is NOT registered, so win_install::refresh is a no-op and the apply
# writes zero registry entries (pinned rune semantics). Never touches dev2 or real user data.
# All paths derive from parameters/env — no personal path literals (private-strings guardrail).
#
# Channel constraint: the pinned rune-update parser (anomaly.rs parse_unified_body) hard-rejects
# any envelope whose channel differs from the runner's feed channel, and the debug runner always
# polls dev. Rehearsing a stable (my.N) payload therefore uses a dev practice tag (mbN) over the
# real stable payload bytes; a true stable->stable chain requires the real public site.
param(
  [Parameter(Mandatory)] [string]$Artifacts,   # dir with the real T12 payload artifacts (tar.zst/zip/setup.exe)
  [Parameter(Mandatory)] [string]$SignBin,     # rune-update-sign.exe (pinned checkout build)
  [Parameter(Mandatory)] [string]$Runner,      # debug opencode-desktop.exe (no version env: 0.0.1/local)
  [string]$Tag = "v2.6.5-mb1",
  [string]$PrevManifest = "",     # prior desktop feed envelope (UnifiedManifest) for sequence continuity
  [int]$Port = 47990,
  [switch]$Keep
)
$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "../../..")).Path
$scratch = Join-Path $env:TEMP ("mb-update-e2e-" + [guid]::NewGuid().ToString("N"))
$feed = Join-Path $scratch "feed"
$app = Join-Path $scratch "app"
$root = Join-Path $scratch "root"
New-Item -ItemType Directory -Force $feed, $app, $root | Out-Null
$version = $Tag.Substring(1)
$payloadVersion = (Get-ChildItem $Artifacts -Filter "myopenbuild-*-windows-x64.tar.zst" | Select-Object -First 1).Name -replace '^myopenbuild-(.+)-windows-x64\.tar\.zst$', '$1'
if (-not $payloadVersion) { throw "no windows-x64 tar.zst payload in $Artifacts" }

# 1. Fixture staging: hard-link the real payload bytes under the feed tag's artifact names.
#    Bytes untouched; the inner banner stays $payloadVersion (registered fixture reuse). The
#    release tool's version guard requires artifact names to carry the plan version.
$stage = Join-Path $scratch "payload"
New-Item -ItemType Directory -Force $stage | Out-Null
Get-ChildItem $Artifacts -Filter "myopenbuild-$payloadVersion-windows-x64*" | ForEach-Object {
  New-Item -ItemType HardLink -Path (Join-Path $stage ($_.Name -replace [regex]::Escape($payloadVersion), $version)) -Target $_.FullName | Out-Null
}

# 2. Signed feed via the real pipeline (sequence=1 first release, prev sequence+1 with -PrevManifest).
$env:MB_RUNE_UPDATE_SIGN = $SignBin
$env:MB_UPDATE_KEY_FILE = Join-Path $env:USERPROFILE ".myopenbuild\update-signing-seed.b64"
$prevArgs = if ($PrevManifest) { @("--prev-manifest", $PrevManifest) } else { @() }
bun (Join-Path $repo "script/mb/release.ts") feed --tag $Tag --out $feed --desktop $stage --binary-origin "http://127.0.0.1:$Port" @prevArgs
if ($LASTEXITCODE -ne 0) { throw "feed failed" }

# 3. Payload bytes into the feed tree (hard links, same volume; bytes untouched).
$rel = Join-Path $feed "releases\$version"
New-Item -ItemType Directory -Force $rel | Out-Null
Get-ChildItem $stage | ForEach-Object { New-Item -ItemType HardLink -Path (Join-Path $rel $_.Name) -Target $_.FullName | Out-Null }

# Steps 4-7 run under try/finally: a throw must never orphan the scratch runner or the test site
# (observed failure mode). finally kills only scratch processes; a failed run keeps the scratch
# tree as evidence even without -Keep.
$site = $null
$proc = $null
$ok = $false
try {
  # 4. Test site.
  $siteLog = Join-Path $scratch "site.log"
  $site = Start-Process bun -ArgumentList (Join-Path $repo "script/mb/e2e/serve.ts"), $feed, $Port -RedirectStandardOutput $siteLog -RedirectStandardError (Join-Path $scratch "site.err.log") -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 2

  # 5. Runner: copy the debug exe into the scratch install root UNDER THE PAYLOAD EXE NAME (pinned
  #    windows staging requires the archive to contain the running exe's file name; apply swaps
  #    THIS root, never cargo's). The debug single-file build still reads the debug feed env; the
  #    post-apply release thin exe+dll ignores it, so there is no update loop.
  Copy-Item $Runner (Join-Path $app "myopenbuild-desktop.exe")
  $i18n = Join-Path (Split-Path $Runner) "i18n"
  if (Test-Path $i18n) { Copy-Item $i18n (Join-Path $app "i18n") -Recurse }
  $env:RUNE_DIRS_ROOT = $root
  $env:OPENCODE_RUNE_UPDATE_FEED = "http://127.0.0.1:$Port/update"
  $env:OPENCODE_RUNE_AUTO_INSTALL_ON_READY = "1"
  $env:OPENCODE_RUNE_UPDATE_INITIAL_DELAY_MS = "2000"
  $env:OPENCODE_DESKTOP_ISOLATED_SERVER = "1"
  $errLog = Join-Path $scratch "runner.stderr.log"
  $outLog = Join-Path $scratch "runner.stdout.log"
  $proc = Start-Process (Join-Path $app "myopenbuild-desktop.exe") -RedirectStandardError $errLog -RedirectStandardOutput $outLog -PassThru
  Write-Host "runner pid=$($proc.Id) scratch=$scratch payload=$payloadVersion feed=$version"

  # 6. Wait for ready state, snapshot, then wait for the apply swap (old exits, new exe runs).
  #    State reads go through snapshot copies (the app holds an EXCLUSIVE sqlite lock until exit);
  #    torn copies fail and the next poll retries. Auto-apply may quit the app before a poll sees
  #    ready, so re-read once after exit (the helper's file swap takes seconds; ready persists).
  $sqlite = Join-Path $root "data\myopenbuild\opencode.sqlite"
  $deadline = (Get-Date).AddSeconds(180)
  $ready = $false
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 3
    if (Test-Path $sqlite) {
      $raw = bun (Join-Path $repo "script/mb/e2e/assert-state.ts") $sqlite 2>$null
      if ($LASTEXITCODE -eq 0 -and $raw) {
        $state = $raw | ConvertFrom-Json
        if ($state.ready -eq $version) { $ready = $true; break }
      }
    }
    if ($proc.HasExited) { break }
  }
  if (-not $ready -and (Test-Path $sqlite)) {
    $raw = bun (Join-Path $repo "script/mb/e2e/assert-state.ts") $sqlite 2>$null
    if ($LASTEXITCODE -eq 0 -and $raw) {
      $state = $raw | ConvertFrom-Json
      if ($state.ready -eq $version) { $ready = $true }
    }
  }
  if (-not $ready) { Get-Content $errLog -Tail 40; Get-Content $siteLog -Tail 20; throw "ready state never reached" }
  $state | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $scratch "state-ready.json")
  Write-Host "ready=$version sequence state captured"

  # If the old process lingers (no auto-quit), close it so the helper can publish.
  Start-Sleep -Seconds 20
  if (-not $proc.HasExited) { Stop-Process -Id $proc.Id -Force; Write-Host "closed lingering runner to let the helper publish" }
  # The runner already carries the payload exe name, so apply completion is the thin payload's
  # dll landing beside it (the debug single-file runner has no dll).
  $newExe = Join-Path $app "myopenbuild-desktop.exe"
  $dll = Join-Path $app "myopenbuild-desktop.dll"
  $deadline = (Get-Date).AddSeconds(120)
  while ((Get-Date) -lt $deadline -and -not (Test-Path $dll)) { Start-Sleep -Seconds 2 }
  if (-not (Test-Path $dll)) { Get-Content $errLog -Tail 40; throw "apply never published the payload dll" }
  Start-Sleep -Seconds 5
  Get-Process -Name "myopenbuild-desktop","opencode-desktop" -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$app*" } | ForEach-Object { Write-Host "post-apply process: $($_.Name) pid=$($_.Id)"; Stop-Process -Id $_.Id -Force }

  # 7. Assertions.
  $banner = (& $newExe --version | Out-String).Trim()
  # The banner channel is a payload build property (my.N -> latest, mbN -> dev), not the feed tag's.
  $suffix = if ($payloadVersion -match '-my\.\d+$') { "latest" } else { "dev" }
  $expected = "myopenbuild $payloadVersion ($suffix)"
  if ($banner -ne $expected) { throw "new exe banner '$banner' != '$expected'" }
  $siteText = Get-Content $siteLog -Raw
  # The debug runner always polls dev (stable payload rehearsals ride a dev practice tag).
  if ($siteText -notmatch "GET /update/api/dev/desktop/myopenbuild\?current=") { throw "no manifest GET with current= in site log" }
  if ($siteText -notmatch "GET /releases/$version/myopenbuild-$version-windows-x64\.tar\.zst") { throw "no tar.zst payload GET in site log" }
  $errText = Get-Content $errLog -Raw
  if ($errText -match "untrusted|verification failed|invalid signature|wrong channel") { throw "trust errors in runner stderr: $errText" }
  $final = bun (Join-Path $repo "script/mb/e2e/assert-state.ts") $sqlite | ConvertFrom-Json
  $final | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $scratch "state-final.json")
  Write-Host "E2E PASS: banner='$banner'; sequence state:"
  Write-Host ($final.'rune.lastSequence' | ConvertTo-Json -Compress)
  Write-Host "evidence: $scratch (site.log, runner.stderr.log, state-ready.json, state-final.json)"
  $ok = $true
} finally {
  if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
  if ($site) { Stop-Process -Id $site.Id -Force -ErrorAction SilentlyContinue }
  if ($ok -and -not $Keep) { Remove-Item -Recurse -Force $scratch -ErrorAction SilentlyContinue }
}
