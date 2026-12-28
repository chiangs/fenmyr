# What Windows makes of Fenmyr's frameless window, for .github/workflows/windows.yml: whether its edges answer as ones to
# drag, whether its top drags it with the board's name left to click, and whether Win+Left snaps it. Fails when no window opens or an edge doesn't answer as one.
#   powershell -File tools/windows/window.ps1 <path of the exe> [arguments for it]
param([string]$Exe, [string]$AppArgs = '')
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Win {
  public struct Rect { public int L, T, R, B; }
  public struct Point { public int X, Y; }
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref Point p);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Rect r);
  [DllImport("user32.dll", EntryPoint="GetWindowLongPtrW")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
[void][Win]::SetProcessDPIAware()
$start = @{ FilePath = $Exe; PassThru = $true }
if ($AppArgs) { $start.ArgumentList = $AppArgs }
$p = Start-Process @start
$h = [IntPtr]::Zero
for ($i = 0; $i -lt 60 -and $h -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 500; $p.Refresh(); $h = $p.MainWindowHandle }
if ($h -eq [IntPtr]::Zero) { Write-Output 'no window opened in 30 s'; exit 1 }
Start-Sleep -Seconds 2
function Box { $r = New-Object Win+Rect; [void][Win]::GetWindowRect($h, [ref]$r); $r }
$r = Box
$style = [Win]::GetWindowLongPtr($h, -16).ToInt64()
Write-Output ("window {0},{1} to {2},{3}; WS_THICKFRAME {4}; WS_MAXIMIZEBOX {5}" -f $r.L, $r.T, $r.R, $r.B, (($style -band 0x40000) -ne 0), (($style -band 0x10000) -ne 0))
$midX = [int](($r.L + $r.R) / 2); $midY = [int](($r.T + $r.B) / 2)
# where the page starts: Windows can give the window a border nobody sees, 8 px wide on the runner
$page = New-Object Win+Point; [void][Win]::ClientToScreen($h, [ref]$page)
Write-Output ("page from {0},{1}" -f $page.X, $page.Y)
# WM_NCHITTEST answers 10 left, 11 right, 12 top, 15 bottom, 17 bottom right for an edge to drag, 2 for a title bar, 1 for the page
$wrong = 0
foreach ($at in @(@('left', ($r.L + 1), $midY, 10), @('right', ($r.R - 2), $midY, 11), @('top', $midX, ($r.T + 1), 12), @('bottom', $midX, ($r.B - 2), 15), @('corner', ($r.R - 2), ($r.B - 2), 17), @('top left', ($page.X + 120), ($page.Y + 18), 2), @('top middle', $midX, ($page.Y + 18), 2), @('top right', ($r.R - 120), ($page.Y + 18), 2), @("the board's name", ($page.X + 300), ($page.Y + 38), 1), @('close dot', ($page.X + 28), ($page.Y + 27), 1), @('middle', $midX, $midY, 1))) {
  $point = [IntPtr]((($at[2] -band 0xffff) -shl 16) -bor ($at[1] -band 0xffff))
  $code = [Win]::SendMessage($h, 0x84, [IntPtr]::Zero, $point).ToInt64()
  Write-Output ("{0}: {1}, wanted {2}" -f $at[0], $code, $at[3])
  if ($code -ne $at[3]) { $wrong++ }
}
[void][Win]::SetForegroundWindow($h)
Start-Sleep -Milliseconds 500
foreach ($key in @(@(0x5B, 0), @(0x25, 0), @(0x25, 2), @(0x5B, 2))) { [Win]::keybd_event($key[0], 0, ($key[1] -bor 1), [UIntPtr]::Zero) }
Start-Sleep -Seconds 2
$s = Box
Write-Output ("after Win+Left {0},{1} to {2},{3}" -f $s.L, $s.T, $s.R, $s.B)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.SystemInformation]::VirtualScreen
$shot = New-Object System.Drawing.Bitmap $b.Width, $b.Height
[System.Drawing.Graphics]::FromImage($shot).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$shot.Save((Join-Path (Get-Location) 'window.png'))
taskkill /PID $p.Id /T /F | Out-Null
exit $wrong
