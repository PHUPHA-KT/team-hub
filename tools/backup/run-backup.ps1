# Daily backup of the team-hub database, run by Windows Task Scheduler:
#   1. `npm run backup` dumps every table into <BACKUP_REPO_DIR>\team-hub\ (and tells the app it succeeded)
#   2. commit + pull --rebase + push in the backup repo, best effort: if git fails the files are still on disk
# Credentials come from backup.env next to this file (gitignored, never pushed).
# Any failure is written to backup.log and shown as a Windows notification.
# 'Continue': Windows PowerShell 5.1 turns any native stderr line (git progress) into a
# terminating error under 'Stop'; failures are checked through $LASTEXITCODE instead.
$ErrorActionPreference = 'Continue'
# npm/node print UTF-8; without this Windows PowerShell 5.1 decodes their Thai output with the
# OEM code page and the log/notification show mojibake.
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$repo = Resolve-Path (Join-Path $here '..\..')
$log = Join-Path $here 'backup.log'

function Log($msg) {
  $line = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' ' + $msg
  Add-Content -Path $log -Value $line -Encoding UTF8
}
function Notify($msg) {
  try {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $n = New-Object System.Windows.Forms.NotifyIcon
    $n.Icon = [System.Drawing.SystemIcons]::Warning
    $n.Visible = $true
    $n.ShowBalloonTip(15000, 'team-hub backup', $msg, [System.Windows.Forms.ToolTipIcon]::Warning)
    Start-Sleep -Seconds 15
    $n.Dispose()
  } catch {}
}

# ---- 1) pull data -> files ----
try {
  $envFile = Join-Path $here 'backup.env'
  if (-not (Test-Path $envFile)) { throw 'backup.env not found' }
  foreach ($l in Get-Content $envFile -Encoding UTF8) {
    if ($l -match '^\s*([A-Z_]+)\s*=\s*(.*)$') {
      [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2].Trim(), 'Process')
    }
  }
  foreach ($k in 'SUPABASE_URL','SUPABASE_ANON_KEY','BACKUP_EMAIL','BACKUP_PASSWORD','BACKUP_REPO_DIR') {
    if (-not [Environment]::GetEnvironmentVariable($k, 'Process')) { throw "$k is empty in backup.env" }
  }
  $repoDir = [Environment]::GetEnvironmentVariable('BACKUP_REPO_DIR', 'Process')
  if (-not (Test-Path $repoDir)) { throw "BACKUP_REPO_DIR not found: $repoDir" }
  Set-Location $repo
  $out = & npm run --silent backup 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) { throw "backup failed: $out" }
} catch {
  Log ('FAIL ' + $_.Exception.Message)
  Notify ('Backup failed: ' + $_.Exception.Message)
  exit 1
}

# ---- 2) push to the private repo (files are already safe on disk) ----
$gitErr = $null
Set-Location $repoDir
& git add team-hub
& git diff --cached --quiet
if ($LASTEXITCODE -ne 0) {
  & git commit --quiet -m ("team-hub backup " + (Get-Date -Format 'yyyy-MM-dd'))
  $pull = & git pull --quiet --rebase --autostash 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) {
    & git rebase --abort 2>&1 | Out-Null
    $gitErr = "git pull failed: $pull"
  } else {
    $push = & git push --quiet 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) { $gitErr = "git push failed: $push" }
  }
}
$summary = ($out -replace '\s+', ' ').Trim()
if ($gitErr) {
  Log ('OK-LOCAL ' + $summary + ' | ' + ($gitErr -replace '\s+', ' ').Trim())
  Notify ('Backup saved on this PC but not pushed to GitHub: ' + $gitErr)
  exit 1
}
Log ('OK ' + $summary)
