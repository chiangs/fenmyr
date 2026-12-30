# Fenmyr installer for Windows. install.cmd runs it, so start that one:
#   install.cmd               build Fenmyr on this computer, add it to the Start Menu and open it
#   install.cmd -Update       get the newest version from GitHub first
#   install.cmd -To v1.1.0    move to that release instead (what Update now does on Stable and Beta)
#   install.cmd -Yes          no questions: installs what's missing
#   install.cmd -NoOpen       install without opening it
# It needs no administrator: the app goes in %LOCALAPPDATA%\Programs\Fenmyr. Your boards live in %LOCALAPPDATA%\Fenmyr
# and are never touched. To remove Fenmyr: uninstall.cmd
# Windows PowerShell 5.1 runs it and reads it in the system's code page, so this file is ASCII only.
param([switch]$Update, [string]$To, [switch]$Yes, [switch]$NoOpen)
# Started from PowerShell 7, Windows PowerShell inherits its module folders and can't load its own commands from them
$env:PSModulePath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\Modules"
# Where Windows holds scripts back, only commands work: no .NET, so none of what follows
if ("$($ExecutionContext.SessionState.LanguageMode)" -ne 'FullLanguage') {
  Write-Host "  Windows doesn't let this script run in full on this computer, so nothing was changed. Smart App Control or a policy can cause that."
  # Update now shows the last line that is two spaces in, which has to be the reason
  Write-Host '    Fenmyr can be run from this folder instead, with Node.js 22.18 or newer:'
  Write-Host '      npm ci'
  Write-Host '      node node_modules/electron/install.js'
  Write-Host '      npm start'
  exit 1
}
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # the progress bar makes a download many times slower

# --- what it says ---
# Update now shows the last line that starts two spaces in with a letter, so each step says one. Sent to a file or a pipe,
# PowerShell would write in the console's old code page, so those get UTF-8 written straight to them.
$Piped = if ([Console]::IsOutputRedirected) { [Console]::OpenStandardOutput() } else { $null }
function Say([string]$Words, [switch]$SameLine) {
  if (-not $Piped) { Write-Host $Words -NoNewline:$SameLine; return }
  $bytes = [Text.Encoding]::UTF8.GetBytes($Words + $(if ($SameLine) { '' } else { "`n" }))
  $Piped.Write($bytes, 0, $bytes.Length)
  $Piped.Flush()
}
$Dots = [string][char]0x2026
$Log = Join-Path $PSScriptRoot 'build\install-windows.log'
# Fenmyr as it now is, with the PATH the installer was started with
function Open-Fenmyr {
  $env:PATH = $PathBefore
  Start-Process -FilePath $Exe -WorkingDirectory $env:USERPROFILE
}
# Nobody is left with nothing open and no reason why, so a run that closed Fenmyr and then failed opens the copy in place
$Closed = $false
function Open-Again {
  if (-not $Closed -or $NoOpen -or (Get-Running).Count) { return }
  try { Open-Fenmyr } catch { Write-Log "Fenmyr didn't open again: $_" }
}
function Stop-Here([string]$Words) { Open-Again; Say "  $Words"; exit 1 }
function Stop-WithLog([string]$Words) {
  Open-Again
  Say "  $Words The details are in ${Log}:"
  Get-Content -LiteralPath $Log -Tail 15 -Encoding UTF8 | ForEach-Object { Say "    $_" }
  exit 1
}
function Write-Log([string]$Words) { Add-Content -LiteralPath $Log -Value $Words -Encoding UTF8 }
trap {
  Open-Again
  Say "  The installer stopped: $($_.Exception.Message)"
  Say "    $($_.InvocationInfo.PositionMessage -replace '\r?\n', "`n    ")"
  exit 1
}

# --- running programs ---
# PowerShell doesn't stop when a program fails, and under 'Stop' it does when one only writes to stderr
function Invoke-Logged([string]$Program, [string[]]$Arguments) {
  $ErrorActionPreference = 'Continue'
  $global:LASTEXITCODE = -1
  Write-Log "> $Program $Arguments"
  & $Program @Arguments 2>&1 | ForEach-Object { Write-Log "$_" }
  return $LASTEXITCODE -eq 0
}
# what a program printed, or nothing when it failed
function Read-Program([string]$Program, [string[]]$Arguments) {
  $ErrorActionPreference = 'Continue'
  $global:LASTEXITCODE = -1
  try { $said = & $Program @Arguments 2>$null } catch { return '' }
  if ($LASTEXITCODE -ne 0) { return '' }
  return "$said".Trim()
}
function Find-Program([string]$Name, [string[]]$Folders) {
  $found = Get-Command $Name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($found) { return $found.Source }
  foreach ($folder in $Folders) {
    $file = Join-Path $folder $Name
    if (Test-Path -LiteralPath $file) { return $file }
  }
  return ''
}

# --- folders ---
# Renaming is refused while a virus scanner still reads what was just written, so it is tried for 5 s
function Move-Folder([string]$From, [string]$Destination) {
  for ($try = 1; ; $try++) {
    try { [IO.Directory]::Move($From, $Destination); return }
    catch { if ($try -ge 10) { throw }; Start-Sleep -Milliseconds 500 }
  }
}
function Remove-Folder([string]$Folder) {
  if (Test-Path -LiteralPath $Folder) { Remove-Item -LiteralPath $Folder -Recurse -Force }
}
# Puts "<folder>.new" in the folder's place, and the old one back when that fails
function Switch-ToNew([string]$Folder) {
  $old = "$Folder.old"
  Remove-Folder $old
  $had = Test-Path -LiteralPath $Folder
  if ($had) { Move-Folder $Folder $old }
  try { Move-Folder "$Folder.new" $Folder }
  catch { if ($had) { Move-Folder $old $Folder }; throw }
  # what is left of it is cleared by the next install
  try { Remove-Folder $old } catch { Write-Log "Left ${old}: $_" }
}

# --- the options ---
if ($args.Count) { Stop-Here "`"$($args[0])`" isn't an option, so nothing was changed. The options are -Update, -To, -Yes and -NoOpen." }
if ($PSBoundParameters.ContainsKey('To') -and $To -cnotmatch '\Av[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?\z') {
  Stop-Here "`"$To`" isn't a release, so nothing was changed. Releases look like v1.1.0 or v1.1.0-beta.2."
}
# every folder below is built on one of these, so none is ever made in or deleted from an empty or a relative one
foreach ($name in 'LOCALAPPDATA', 'APPDATA') {
  if ([Environment]::GetEnvironmentVariable($name) -notmatch '^([A-Za-z]:\\|\\\\)[^\\]') {
    Stop-Here "Windows doesn't say where your apps go ($name isn't a folder), so nothing was changed."
  }
}
if ($env:XDG_DATA_HOME -and $env:XDG_DATA_HOME -notmatch '^([A-Za-z]:[\\/]|\\\\)[^\\/]') {
  Stop-Here "XDG_DATA_HOME isn't a full path, so nothing was changed."
}
$App = Join-Path $env:LOCALAPPDATA 'Programs\Fenmyr'
$OwnNode = Join-Path $env:LOCALAPPDATA 'Programs\Fenmyr-node'
$Exe = Join-Path $App 'Fenmyr.exe'
$Data = if ($env:XDG_DATA_HOME) { Join-Path $env:XDG_DATA_HOME 'fenmyr' } else { Join-Path $env:LOCALAPPDATA 'Fenmyr' }
$Conf = Join-Path $env:APPDATA 'Fenmyr'   # Electron keeps the app's settings here (name, theme, the tour...)
$PowerShell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'

# --- where this clone is ---
# uninstall.ps1 has the same check. The boards and settings count here too, or Fenmyr would go in and not come out.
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
        Stop-Here "This clone is $PSScriptRoot, but $folder is Fenmyr's own, so nothing was changed. Move the clone somewhere else, such as $env:USERPROFILE\fenmyr, then run install.cmd there."
      }
    }
  }
}
# nor is any other clone cleared, such as one left there when this refused it and Fenmyr was cloned again somewhere else
foreach ($folder in $Replaced) {
  if (Test-Path -LiteralPath (Join-Path $folder '.git')) {
    Stop-Here "There is a git clone in $folder, which is Fenmyr's own folder, so nothing was changed. Move that clone somewhere else, then run install.cmd again."
  }
}

# Fenmyr is opened with the PATH the installer was started with, not the one it builds with
$PathBefore = $env:PATH
Set-Location -LiteralPath $PSScriptRoot
New-Item -ItemType Directory -Force (Split-Path $Log) | Out-Null
Set-Content -LiteralPath $Log -Value "install.ps1 $(Get-Date -Format s)" -Encoding UTF8
# a run that stopped between its two renames left only the old one
foreach ($folder in $App, $OwnNode) {
  if ((Test-Path -LiteralPath "$folder.old") -and -not (Test-Path -LiteralPath $folder)) { Move-Folder "$folder.old" $folder }
}

$GitFolders = @((Join-Path $env:LOCALAPPDATA 'Programs\Git\cmd'), "$env:ProgramFiles\Git\cmd")
function Find-Git {
  $git = Find-Program 'git.exe' $GitFolders
  # the build asks git which commit it is
  if ($git) { $env:PATH = "$(Split-Path $git);$env:PATH" }
  return $git
}
$Git = Find-Git

# --- 1. the code ---
if ($To -or $Update) {
  if (-not $Git) { Stop-Here "Updating needs git, so nothing was changed. Get it from git-scm.com/download/win, then try again." }
  if ($To) {
    Say "  Getting Fenmyr $($To.Substring(1))$Dots"
    if (-not (Invoke-Logged $Git @('fetch', '--tags', 'origin'))) { Stop-WithLog "Getting the releases didn't work." }
    if (-not (Invoke-Logged $Git @('rev-parse', '--verify', '--quiet', "refs/tags/$To"))) { Stop-Here "There is no release $To, so nothing was changed." }
    if (-not (Invoke-Logged $Git @('cat-file', '-e', "refs/tags/${To}:install.ps1"))) {
      Stop-Here "Fenmyr $($To.Substring(1)) doesn't run on Windows yet, so nothing was changed. Choose a newer release."
    }
    if (-not (Invoke-Logged $Git @('checkout', '--quiet', '--detach', "refs/tags/$To"))) { Stop-WithLog "Moving to that release didn't work." }
  } else {
    Say "  Getting the newest Fenmyr$Dots"
    # a clone left at a release goes back to following main
    if (-not (Read-Program $Git @('symbolic-ref', '--quiet', 'HEAD'))) {
      if (-not (Invoke-Logged $Git @('checkout', '--quiet', 'main'))) { Stop-WithLog "Going back to main didn't work." }
    }
    if (-not (Invoke-Logged $Git @('pull', '--ff-only'))) { Stop-WithLog "Getting the newest version didn't work." }
  }
  # the script that was just fetched does the rest, so an update runs the newest installer
  $rest = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath)
  if ($Yes) { $rest += '-Yes' }
  if ($NoOpen) { $rest += '-NoOpen' }
  $env:PATH = $PathBefore
  & $PowerShell @rest
  exit $LASTEXITCODE
}

# Update now's note of this update holds the PowerShell that Windows ends with Fenmyr, so the one that goes on names itself.
# In brackets it is an aside, which Update now never shows as a step.
if ($Piped) { Say "  (Installer $PID)" }
Say ''
Say "  Installing Fenmyr$Dots"

# --- 2. what it's built with ---
$Arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } else { 'x64' }
# one that starts, runs TypeScript as it is (22.18 or newer) and has its npm beside it
function Test-Node([string]$Node) {
  if (-not (Test-Path -LiteralPath $Node) -or -not (Test-Path -LiteralPath (Join-Path (Split-Path $Node) 'npm.cmd'))) { return $false }
  $said = Read-Program $Node @('-p', "process.version + ' ' + !!process.features.typescript")
  if ($said -notmatch '^v(\d+)\.(\d+)\.\S+ true$') { return $false }
  return [int]$Matches[1] -gt 22 -or ([int]$Matches[1] -eq 22 -and [int]$Matches[2] -ge 18)
}
function Find-Node {
  $onPath = @(Get-Command 'node.exe' -All -CommandType Application -ErrorAction SilentlyContinue | ForEach-Object { $_.Source })
  foreach ($node in $onPath + (Join-Path $OwnNode 'node.exe')) { if (Test-Node $node) { return $node } }
  return ''
}
function Get-OwnNode {
  Say "  Getting Node.js (about 40 MB, once)$Dots"
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $new = "$OwnNode.new"
  $zip = "$OwnNode.zip"
  $unzipped = "$OwnNode.unzipped"
  try {
    foreach ($left in $new, $unzipped) { Remove-Folder $left }
    New-Item -ItemType Directory -Force (Split-Path $OwnNode) | Out-Null
    $sums = (Invoke-WebRequest -UseBasicParsing 'https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt').Content
    if ($sums -isnot [string]) { $sums = [Text.Encoding]::ASCII.GetString($sums) }
    if ($sums -notmatch "(?m)^([0-9a-f]{64})  (node-(v24\.\d+\.\d+)-win-$Arch)\.zip\r?$") { throw "nodejs.org's list of files names no Node.js for this computer ($Arch)." }
    $sum, $name, $version = $Matches[1], $Matches[2], $Matches[3]
    Write-Log "$name.zip should be $sum"
    Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$version/$name.zip" -OutFile $zip
    $got = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
    Write-Log "$name.zip is $got"
    if ($got -ne $sum) { throw "What was downloaded isn't the file nodejs.org lists, so it wasn't used." }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, $unzipped)
    Move-Folder (Join-Path $unzipped $name) $new
    if (-not (Test-Node (Join-Path $new 'node.exe'))) { throw "The Node.js from nodejs.org doesn't start on this computer." }
    Switch-ToNew $OwnNode
  } catch {
    Write-Log "$_"
    Stop-WithLog "Getting Node.js didn't work."
  } finally {
    foreach ($left in $zip, $unzipped, $new) { Remove-Item -LiteralPath $left -Recurse -Force -ErrorAction SilentlyContinue }
  }
}
function Find-Claude { Find-Program 'claude.exe' @((Join-Path $env:USERPROFILE '.local\bin')) }

$Node = Find-Node
$needed = @()
if (-not $Git) { $needed += 'git' }
if (-not $Node) { $needed += 'Node.js' }
$missing = @()
if (-not $Git) { $missing += 'git, which gets Fenmyr and its updates' }
if (-not $Node) { $missing += 'Node.js 22.18 or newer, which builds Fenmyr (it gets a copy of its own)' }
$wantsClaude = -not (Find-Claude)
if ($wantsClaude) { $missing += 'Claude Code, which Myra thinks with' }
if ($missing.Count) {
  Say "  Missing on this computer:"
  foreach ($thing in $missing) { Say "    - $thing" }
  if (-not $Yes) {
    Say '  Install what is missing? [Y/n]: ' -SameLine
    $answer = [Console]::In.ReadLine()
    if ($null -eq $answer) {
      # Update now has nobody to ask, so it gets only what the build needs
      Say ''
      $wantsClaude = $false
    } elseif ($answer -notmatch '^\s*([Yy]|$)') {
      if ($needed.Count) { Stop-Here "Fenmyr needs $($needed -join ' and '). Install what it needs yourself (git-scm.com, nodejs.org), then run install.cmd again." }
      $wantsClaude = $false
    }
  }
}
if (-not $Git) {
  $winget = Find-Program 'winget.exe' @()
  if (-not $winget) { Stop-Here "Fenmyr needs git, and winget isn't here to install it. Get it from git-scm.com/download/win, then run install.cmd again." }
  Say "  Getting git$Dots"
  $asked = @('install', '--id', 'Git.Git', '-e', '--scope', 'user', '--source', 'winget', '--accept-source-agreements', '--accept-package-agreements')
  [void](Invoke-Logged $winget $asked)
  $Git = Find-Git
  if (-not $Git) { Stop-WithLog "Installing git didn't work. Get it from git-scm.com/download/win, then run install.cmd again." }
}
if (-not $Node) { Get-OwnNode; $Node = Join-Path $OwnNode 'node.exe' }
if ($wantsClaude) {
  Say "  Getting Claude Code$Dots"
  $asked = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', 'irm https://claude.ai/install.ps1 | iex')
  [void](Invoke-Logged $PowerShell $asked)
  if (-not (Find-Claude)) { Say "  Claude Code didn't install, so Myra can't think yet. Everything else in Fenmyr works without it." }
}

# --- 3. build it ---
$NodeFolder = Split-Path $Node
$env:PATH = "$NodeFolder;$env:PATH"
Write-Log "Node.js: $Node"
$done = Get-Item -LiteralPath (Join-Path $PSScriptRoot 'node_modules\.package-lock.json') -Force -ErrorAction SilentlyContinue
if (-not $done -or (Get-Item -LiteralPath (Join-Path $PSScriptRoot 'package-lock.json')).LastWriteTime -gt $done.LastWriteTime) {
  Say "  Getting what Fenmyr is built with (a few minutes the first time)$Dots"
  if (-not (Invoke-Logged (Join-Path $NodeFolder 'npm.cmd') @('ci', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=error'))) {
    Stop-WithLog "Getting the build tools didn't work."
  }
}
Say "  Building Fenmyr for this computer ($Arch)$Dots"
Get-Item 'build\release\win*' -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force
if (-not (Invoke-Logged (Join-Path $NodeFolder 'npm.cmd') @('run', 'build', '--silent'))) { Stop-WithLog "The build didn't work." }
# signAndEditExecutable: false still lets the packager write the sum of the app's archive into the exe. Without that it is
# Electron's own file to the byte, which Windows is likelier to know. Electron reads that sum only when a fuse is set.
$package = @('electron-builder', '--win', 'dir', "--$Arch", '--publish', 'never', '--config.disableAsarIntegrity=true')
if (-not (Invoke-Logged (Join-Path $NodeFolder 'npx.cmd') $package)) {
  Stop-WithLog "The build didn't work."
}
$Built = Get-Item 'build\release\win*' | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'Fenmyr.exe') } | Select-Object -First 1
if (-not $Built) { Stop-WithLog "The build made no app." }

# --- 4. the app itself ---
Say "  Putting Fenmyr in place$Dots"
# copied beside the old one first: the clone can be on another drive, and Fenmyr is then only away for two renames
Remove-Folder "$App.new"
New-Item -ItemType Directory -Force (Split-Path $App) | Out-Null
Copy-Item -LiteralPath $Built.FullName -Destination "$App.new" -Recurse
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'assets\icon.ico') -Destination (Join-Path "$App.new" 'icon.ico')
# where this copy came from and which commit it is, so Settings -> Update now can pull, rebuild and tell what's new
$from = [ordered]@{ repo = $PSScriptRoot; commit = (Read-Program $Git @('rev-parse', 'HEAD')) } | ConvertTo-Json -Compress
[IO.File]::WriteAllText((Join-Path "$App.new" 'resources\install.json'), "$from`n", (New-Object Text.UTF8Encoding $false))

# Only the installed copy, by its path. Never its whole tree: Update now starts this script from Fenmyr.
function Get-Running { @(Get-Process -Name 'Fenmyr' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $Exe }) }
function Wait-Closed([int]$Seconds) {
  for ($i = 0; $i -lt $Seconds * 5 -and (Get-Running).Count; $i++) { Start-Sleep -Milliseconds 200 }
  return -not (Get-Running).Count
}
function Close-Fenmyr {
  $running = Get-Running
  if (-not $running.Count) { return }
  $script:Closed = $true
  Say "  Closing the open Fenmyr$Dots"
  foreach ($process in $running) { if ($process.MainWindowHandle -ne [IntPtr]::Zero) { [void]$process.CloseMainWindow() } }
  if (Wait-Closed 10) { Write-Log 'Fenmyr closed by itself.'; return }
  Write-Log "Fenmyr didn't close in 10 s, so it is ended."
  Get-Running | Stop-Process -Force -ErrorAction SilentlyContinue
  if (-not (Wait-Closed 10)) { Stop-Here "Fenmyr is still open, so it wasn't replaced. Close it, then run install.cmd again." }
}
Close-Fenmyr
try { Switch-ToNew $App }
catch {
  Write-Log "$_"
  try { Remove-Folder "$App.new" } catch { Write-Log "Left $App.new: $_" }
  Stop-WithLog "Replacing the installed Fenmyr didn't work. Close what uses $App, then try again."
}

# --- 5. the Start Menu ---
# Made with what Windows' own compiler for .NET builds, for two things WScript.Shell can't do: a path with letters outside the
# system's code page, and the id the app gives itself, so its windows and its Start Menu entry share one taskbar button.
$MakesLink = @'
using System; using System.Runtime.InteropServices; using System.Runtime.InteropServices.ComTypes;
[StructLayout(LayoutKind.Sequential, Pack = 4)] public struct FenmyrKey { public Guid Set; public uint Id; }
[StructLayout(LayoutKind.Sequential)] public struct FenmyrValue { public ushort Type, A, B, C; public IntPtr Text, Rest; }
[ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IFenmyrStore {
  void GetCount(out uint count); void GetAt(uint i, out FenmyrKey key); void GetValue(ref FenmyrKey key, out FenmyrValue value);
  void SetValue(ref FenmyrKey key, ref FenmyrValue value); void Commit();
}
// in the order Windows has them: the ones that are never called only hold their places
[ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IFenmyrLink {
  void GetPath(); void GetIDList(); void SetIDList(); void GetDescription();
  void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string words); void GetWorkingDirectory();
  void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string folder); void GetArguments(); void SetArguments();
  void GetHotkey(); void SetHotkey(); void GetShowCmd(); void SetShowCmd(); void GetIconLocation();
  void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string file, int index); void SetRelativePath(); void Resolve();
  void SetPath([MarshalAs(UnmanagedType.LPWStr)] string file);
}
public static class FenmyrShortcut {
  public static void Make(string file, string opens, string icon, string folder, string words, string id) {
    object link = Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("00021401-0000-0000-C000-000000000046")));
    IFenmyrLink parts = (IFenmyrLink)link;
    parts.SetPath(opens); parts.SetIconLocation(icon, 0); parts.SetWorkingDirectory(folder); parts.SetDescription(words);
    FenmyrKey key = new FenmyrKey { Set = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), Id = 5 };
    FenmyrValue value = new FenmyrValue { Type = 31, Text = Marshal.StringToCoTaskMemUni(id) };
    IFenmyrStore store = (IFenmyrStore)link;
    store.SetValue(ref key, ref value); store.Commit();
    ((IPersistFile)link).Save(file, true);
    Marshal.FreeCoTaskMem(value.Text);
  }
}
'@
$Icon = Join-Path $App 'icon.ico'
$About = 'A canvas where ideas thrive'
$inMenu = $true
try {
  $Shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'Fenmyr.lnk'
  New-Item -ItemType Directory -Force (Split-Path $Shortcut) | Out-Null
  try {
    Add-Type -TypeDefinition $MakesLink
    [FenmyrShortcut]::Make($Shortcut, $Exe, $Icon, $env:USERPROFILE, $About, 'io.github.chiangs.fenmyr')
  } catch {
    Write-Log "The shortcut is made by WScript.Shell, with no app id: $_"
    $link = (New-Object -ComObject WScript.Shell).CreateShortcut($Shortcut)
    $link.TargetPath = $Exe
    $link.WorkingDirectory = $env:USERPROFILE
    $link.IconLocation = "$Icon,0"
    $link.Description = $About
    $link.Save()
  }
} catch { Write-Log "There is no shortcut: $_"; $inMenu = $false }

if ($inMenu) { Say '  Fenmyr is installed. Open it from the Start Menu.' }
else { Say "  Fenmyr is installed, but it couldn't be added to the Start Menu. Open it with $Exe." }
if (-not (Find-Claude)) { Say '  (Myra thinks with Claude Code. Install it from claude.com/claude-code so she can help on your boards.)' }

# --- 6. open it ---
if (-not $NoOpen) {
  Say "  Opening Fenmyr$Dots"
  Open-Fenmyr
}
Say ''
exit 0
