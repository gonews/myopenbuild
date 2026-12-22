# Engine-mirror E2E on a loopback test site: office headless (--office-check) + browser pane
# (UIA Ctrl+Alt+B). Debug env overrides point the engine sources at the test site; the upstream
# publisher pin stays, so real Authenticode verification runs against the mirrored bytes.
param(
  [Parameter(Mandatory)] [string]$Runner,     # debug opencode-desktop.exe
  [int]$Port = 47991,
  [string]$Channel = "dev",
  [string]$Platforms = "windows-x64",
  [switch]$Keep
)
$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "../../..")).Path
$scratch = Join-Path $env:TEMP ("mb-engine-e2e-" + [guid]::NewGuid().ToString("N"))
$feed = Join-Path $scratch "feed"
$root = Join-Path $scratch "root"
New-Item -ItemType Directory -Force $feed, $root | Out-Null
$publisher = "publisher:Anomaly Innovations, Inc https://anoma.ly/"

# 1. Mirror the upstream engines (real download + sha256 verify) into the feed tree.
bun (Join-Path $repo "script/mb/release.ts") engine-mirror --out $feed --channel $Channel --platforms $Platforms --binary-origin "http://127.0.0.1:$Port"
if ($LASTEXITCODE -ne 0) { throw "engine-mirror failed" }
$siteLog = Join-Path $scratch "site.log"
$site = Start-Process bun -ArgumentList (Join-Path $repo "script/mb/e2e/serve.ts"), $feed, $Port -RedirectStandardOutput $siteLog -RedirectStandardError (Join-Path $scratch "site.err.log") -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 2

# 2. Minimal OOXML docx fixture (reproducible; no repo fixture exists).
$docx = Join-Path $scratch "fixture.docx"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($docx, "Create")
function Add-Entry($zip, $name, $text) {
  $entry = $zip.CreateEntry($name)
  $writer = New-Object System.IO.StreamWriter($entry.Open())
  $writer.Write($text)
  $writer.Dispose()
}
Add-Entry $zip "[Content_Types].xml" '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
Add-Entry $zip "_rels/.rels" '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
Add-Entry $zip "word/document.xml" '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>myopenbuild engine e2e</w:t></w:r></w:p></w:body></w:document>'
$zip.Dispose()

# 3. Office headless: download -> sha256 -> Authenticode -> render -> exit 0.
$env:RUNE_DIRS_ROOT = $root
$env:OPENCODE_DESKTOP_ISOLATED_SERVER = "1"
$env:OPENCODE_OFFICE_ENGINE_SOURCE = "http://127.0.0.1:$Port/update/api/$Channel/office-engine/opencode"
$env:OPENCODE_OFFICE_ENGINE_TRUST = $publisher
$officeOut = Join-Path $scratch "office.stdout.log"
$office = Start-Process $Runner -ArgumentList "--office-check", $docx -RedirectStandardOutput $officeOut -RedirectStandardError (Join-Path $scratch "office.stderr.log") -PassThru -WindowStyle Hidden
if (-not $office.WaitForExit(300000)) { Stop-Process -Id $office.Id -Force; throw "office-check timed out" }
$officeText = Get-Content $officeOut -Raw
Write-Host $officeText
if ($office.ExitCode -ne 0 -or $officeText -notmatch "opened:") { Get-Content (Join-Path $scratch "office.stderr.log") -Tail 30; throw "office-check failed (exit $($office.ExitCode))" }
Write-Host "OFFICE E2E PASS"

# 4. Browser pane via UIA: Ctrl+Alt+B opens the pane, triggering the engine install.
$env:OPENCODE_BROWSER_ENGINE_SOURCE = "http://127.0.0.1:$Port/update/api/$Channel/browser-engine/opencode"
$env:OPENCODE_BROWSER_ENGINE_TRUST = $publisher
$browserErr = Join-Path $scratch "browser.stderr.log"
$browser = Start-Process $Runner -RedirectStandardError $browserErr -RedirectStandardOutput (Join-Path $scratch "browser.stdout.log") -PassThru
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName WindowsBase
$deadline = (Get-Date).AddSeconds(60)
$window = $null
while ((Get-Date) -lt $deadline -and -not $window) {
  Start-Sleep -Seconds 2
  $rootEl = [System.Windows.Automation.AutomationElement]::RootElement
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, $browser.Id)
  # FindAll + largest area: the process also owns tiny IME status windows (e.g. SoPY_Status)
  # that FindFirst returns first; the real app window is by far the largest.
  $candidates = $rootEl.FindAll([System.Windows.Automation.TreeScope]::Children, $cond)
  $best = $null; $bestArea = 0
  foreach ($c in $candidates) {
    $r = $c.Current.BoundingRectangle
    $area = $r.Width * $r.Height
    if ($area -gt $bestArea) { $bestArea = $area; $best = $c }
  }
  if ($best -and $bestArea -gt 100000) { $window = $best }
}
if (-not $window) { Stop-Process -Id $browser.Id -Force; throw "browser window never appeared" }
# SetFocus can fail on Rune windows; fall back to Win32 SetForegroundWindow.
try { $window.SetFocus() } catch {
  Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Fg {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
  [Fg]::SetForegroundWindow([IntPtr]$window.Current.NativeWindowHandle) | Out-Null
}
Start-Sleep -Seconds 2
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.SendKeys]::SendWait("^%b")   # Ctrl+Alt+B
# Engine install budget: ~200MB loopback download + per-file Authenticode.
$engineDeadline = (Get-Date).AddSeconds(300)
$installed = $false
while ((Get-Date) -lt $engineDeadline) {
  Start-Sleep -Seconds 5
  $engineDirs = Get-ChildItem $root -Recurse -Directory -Filter "browser-engine" -ErrorAction SilentlyContinue
  foreach ($dir in $engineDirs) {
    if (Get-ChildItem $dir.FullName -Recurse -Filter "*.exe" -ErrorAction SilentlyContinue) { $installed = $true; break }
  }
  if ($installed) { break }
  $err = Get-Content $browserErr -Raw -ErrorAction SilentlyContinue
  if ($err -match "distrust|untrusted") { break }
}
$errText = Get-Content $browserErr -Raw -ErrorAction SilentlyContinue
if ($errText -match "distrust|untrusted") {
  Write-Host "publisher distrust detected; CEF sha256 contingency applies (see plan T9)"
  Write-Host $errText
}
# Screenshot evidence before kill.
Add-Type -AssemblyName System.Drawing
$bounds = $window.Current.BoundingRectangle
$bmp = New-Object System.Drawing.Bitmap ([int]$bounds.Width), ([int]$bounds.Height)
$gfx = [System.Drawing.Graphics]::FromImage($bmp)
$gfx.CopyFromScreen([int]$bounds.X, [int]$bounds.Y, 0, 0, $bmp.Size)
$bmp.Save((Join-Path $scratch "browser-pane.png"))
$gfx.Dispose(); $bmp.Dispose()
Stop-Process -Id $browser.Id -Force
Get-Process -Name "opencode-desktop","myopenbuild-desktop","*browser-engine*" -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$root*" -or $_.Name -like "*browser-engine*" } | Stop-Process -Force -ErrorAction SilentlyContinue
if (-not $installed) { throw "browser engine never installed (see browser.stderr.log; UIA fallback rule in plan)" }
Write-Host "BROWSER E2E PASS (engine installed + pane screenshot)"
Write-Host "evidence: $scratch"

# 5. Cleanup.
$site | Stop-Process -Force -ErrorAction SilentlyContinue
if (-not $Keep) { Remove-Item -Recurse -Force $scratch -ErrorAction SilentlyContinue }
