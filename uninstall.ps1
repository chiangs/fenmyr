# Removes Fenmyr. Your boards and settings stay unless you say otherwise. uninstall.cmd runs it, so start that one:
#   uninstall.cmd           remove the app, then ask about your boards and settings
#   uninstall.cmd -Purge    also delete your boards and settings, without asking
#                           (linked project folders, and the boards in them, stay where they are)
#   uninstall.cmd -Yes      remove the app, keep your boards and settings, no questions
# Windows PowerShell 5.1 runs it and reads it in the system's code page, so this file is ASCII only.
param([switch]$Purge, [switch]$Yes)
$ErrorActionPreference = 'Stop'
function Stop-Here([string]$Words) { Write-Host "  $Words"; exit 1 }
trap { Stop-Here "The uninstaller stopped: $($_.Exception.Message)" }

if ($args.Count) { Stop-Here "`"$($args[0])`" isn't an option, so nothing was removed. The options are -Purge and -Yes." }
# every folder below is built on one of these, so none is ever deleted from an empty or a relative one
foreach ($name in 'LOCALAPPDATA', 'APPDATA') {
  if ([Environment]::GetEnvironmentVariable($name) -notmatch '^([A-Za-z]:\\|\\\\)[^\\]') {
    Stop-Here "Windows doesn't say where your apps are ($name isn't a folder), so nothing was removed."
  }
}
if ($env:XDG_DATA_HOME -and $env:XDG_DATA_HOME -notmatch '^([A-Za-z]:[\\/]|\\\\)[^\\/]') {
  Stop-Here "XDG_DATA_HOME isn't a full path, so nothing was removed."
}
# Started from PowerShell 7, Windows PowerShell inherits its module folders and can't load its own commands from them
$env:PSModulePath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\Modules'
$App = Join-Path $env:LOCALAPPDATA 'Programs\Fenmyr'
$OwnNode = Join-Path $env:LOCALAPPDATA 'Programs\Fenmyr-node'
$Exe = Join-Path $App 'Fenmyr.exe'
$Data = if ($env:XDG_DATA_HOME) { Join-Path $env:XDG_DATA_HOME 'fenmyr' } else { Join-Path $env:LOCALAPPDATA 'Fenmyr' }
$Conf = Join-Path $env:APPDATA 'Fenmyr'   # Electron keeps the app's settings here (name, theme, the tour...)

Write-Host ''
Write-Host "  Removing Fenmyr$([char]0x2026)"
# only the installed copy, by its path
function Get-Running { @(Get-Process -Name 'Fenmyr' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $Exe }) }
function Wait-Closed([int]$Seconds) {
  for ($i = 0; $i -lt $Seconds * 5 -and (Get-Running).Count; $i++) { Start-Sleep -Milliseconds 200 }
  return -not (Get-Running).Count
}
foreach ($process in Get-Running) { if ($process.MainWindowHandle -ne [IntPtr]::Zero) { [void]$process.CloseMainWindow() } }
if (-not (Wait-Closed 10)) {
  Get-Running | Stop-Process -Force -ErrorAction SilentlyContinue
  if (-not (Wait-Closed 10)) { Stop-Here 'Fenmyr is still open, so nothing was removed. Close it, then run uninstall.cmd again.' }
}
# the .new, .old, .zip and .unzipped ones are what an install that was stopped halfway leaves
foreach ($folder in $App, $OwnNode) {
  foreach ($path in $folder, "$folder.new", "$folder.old", "$folder.zip", "$folder.unzipped") {
    if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Recurse -Force }
  }
}
$Shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'Fenmyr.lnk'
if (Test-Path -LiteralPath $Shortcut) { Remove-Item -LiteralPath $Shortcut -Force }
Write-Host '  The app is gone.'

if ((Test-Path -LiteralPath $Data) -or (Test-Path -LiteralPath $Conf)) {
  $answer = 'n'
  if ($Purge) { $answer = 'y' }
  elseif (-not $Yes) {
    $boards = @(Get-ChildItem -Path (Join-Path $Data 'boards') -Filter '*.json' -File -ErrorAction SilentlyContinue).Count
    Write-Host '  Linked project folders, and the boards in them, stay where they are.'
    Write-Host "  Also delete your $boards board(s) and settings? This can't be undone. [y/N]: " -NoNewline
    $answer = [Console]::In.ReadLine()
  }
  if ($answer -match '^\s*[Yy]') {
    foreach ($path in $Data, $Conf) { if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Recurse -Force } }
    Write-Host '  Boards and settings deleted. Linked project folders stay where they are.'
  } else {
    Write-Host "  Your boards are still in $Data (reinstall any time and they'll be right there)."
  }
}
if (Test-Path -LiteralPath (Join-Path $env:LOCALAPPDATA 'Programs\Git')) { Write-Host '  (Git stays installed, since other apps may use it.)' }
Write-Host ''
exit 0
