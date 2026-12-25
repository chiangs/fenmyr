# Removes Fenmyr. Your boards and settings stay unless you say otherwise. uninstall.cmd runs it, so start that one:
#   uninstall.cmd           remove the app, then ask about your boards and settings
#   uninstall.cmd -Purge    also delete your boards and settings, without asking
#                           (linked project folders, and the boards in them, stay where they are)
#   uninstall.cmd -Yes      remove the app, keep your boards and settings, no questions
# Windows PowerShell 5.1 runs it and reads it in the system's code page, so this file is ASCII only.
param([switch]$Purge, [switch]$Yes)
# Started from PowerShell 7, Windows PowerShell inherits its module folders and can't load its own commands from them
$env:PSModulePath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\Modules"
# Where Windows holds scripts back, only commands work: no .NET, so none of what follows
if ("$($ExecutionContext.SessionState.LanguageMode)" -ne 'FullLanguage') {
  Write-Host "  Windows doesn't let this script run in full on this computer, so nothing was removed. Smart App Control or a policy can cause that."
  Write-Host '    Fenmyr can still be run from this folder, with Node.js 22.18 or newer:'
  Write-Host '      npm ci'
  Write-Host '      node node_modules/electron/install.js'
  Write-Host '      npm start'
  exit 1
}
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
$App = Join-Path $env:LOCALAPPDATA 'Programs\Fenmyr'
$OwnNode = Join-Path $env:LOCALAPPDATA 'Programs\Fenmyr-node'
$Exe = Join-Path $App 'Fenmyr.exe'
$Data = if ($env:XDG_DATA_HOME) { Join-Path $env:XDG_DATA_HOME 'fenmyr' } else { Join-Path $env:LOCALAPPDATA 'Fenmyr' }
$Conf = Join-Path $env:APPDATA 'Fenmyr'   # Electron keeps the app's settings here (name, theme, the tour...)

# install.ps1 has the same check. The boards and settings count even with -Yes, which keeps them, so the answer is known
# before anything is removed.
# Windows ignores case, so a clone made in Programs is the very folder the app goes in. Links, short names and stand-in drives
# are followed to where they lead. When that can't be found out, the paths are compared as they are written.
$Follows = @'
using System; using System.IO; using System.Runtime.InteropServices; using System.Text; using Microsoft.Win32.SafeHandles;
public static class FenmyrPath {
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
  static extern SafeFileHandle CreateFileW(string path, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr like);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
  static extern uint GetFinalPathNameByHandleW(SafeFileHandle file, StringBuilder path, uint size, uint flags);
  public static string Real(string path) {
    using (SafeFileHandle file = CreateFileW(path, 0, 7, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero)) {
      StringBuilder real = new StringBuilder(32768);
      if (file.IsInvalid || GetFinalPathNameByHandleW(file, real, 32768, 0) == 0) throw new IOException(path);
      string full = real.ToString();
      return full.StartsWith(@"\\?\UNC\") ? @"\\" + full.Substring(8) : full.Substring(4);
    }
  }
}
'@
try { Add-Type -TypeDefinition $Follows } catch { }
# the folder as it is written and as it really is, each ending in \ so Fenmyr-old isn't taken as inside Fenmyr
function Get-Paths([string]$Folder) {
  $at = [IO.Path]::GetFullPath($Folder).TrimEnd('\')
  "$at\"
  # what isn't there yet is where its nearest folder leads
  for ($rest = '\'; $at; $at = [IO.Path]::GetDirectoryName($at)) {
    try { return [FenmyrPath]::Real($at.TrimEnd('\') + '\').TrimEnd('\') + $rest } catch { $rest = "\$([IO.Path]::GetFileName($at))$rest" }
  }
}
$Clone = Get-Paths $PSScriptRoot
$Replaced = @($App, $OwnNode | ForEach-Object { $_, "$_.new", "$_.old", "$_.zip", "$_.unzipped" })
foreach ($folder in $Replaced + $Data + $Conf) {
  foreach ($theirs in Get-Paths $folder) {
    foreach ($ours in $Clone) {
      if ($ours.StartsWith($theirs, 'OrdinalIgnoreCase') -or $theirs.StartsWith($ours, 'OrdinalIgnoreCase')) {
        Stop-Here "This clone is $PSScriptRoot, but $folder is Fenmyr's own, so nothing was removed. Move the clone somewhere else, such as $env:USERPROFILE\fenmyr, then run uninstall.cmd there."
      }
    }
  }
}
# nor is any other clone cleared, such as one left there when this refused it and Fenmyr was cloned again somewhere else
foreach ($folder in $Replaced) {
  if (Test-Path -LiteralPath (Join-Path $folder '.git')) {
    Stop-Here "There is a git clone in $folder, which is Fenmyr's own folder, so nothing was removed. Move that clone somewhere else, then run uninstall.cmd again."
  }
}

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
    $boards = @(Get-ChildItem -LiteralPath (Join-Path $Data 'boards') -Filter '*.json' -File -ErrorAction SilentlyContinue).Count
    Write-Host '  Linked project folders, and the boards in them, stay where they are.'
    Write-Host "  Also delete your $boards board(s) and settings? This can't be undone. [y/N]: " -NoNewline
    $answer = [Console]::In.ReadLine()
  }
  if ($answer -match '^\s*[Yy]') {
    $kept = $false
    foreach ($path in $Data, $Conf) {
      if (-not (Test-Path -LiteralPath $path)) { continue }
      if (Test-Path -LiteralPath (Join-Path $path '.git')) {
        Write-Host "  $path stays, since there is a git repository in it. Delete it yourself if nothing in it is needed."
        $kept = $true
      } else { Remove-Item -LiteralPath $path -Recurse -Force }
    }
    if (-not $kept) { Write-Host '  Boards and settings deleted. Linked project folders stay where they are.' }
  } else {
    Write-Host "  Your boards are still in $Data (reinstall any time and they'll be right there)."
  }
}
if (Test-Path -LiteralPath (Join-Path $env:LOCALAPPDATA 'Programs\Git')) { Write-Host '  (Git stays installed, since other apps may use it.)' }
Write-Host ''
exit 0
