# Windows 开发验收辅助（只读）：列出 meimei-cat 进程的顶层窗口、扩展样式，并截取窗口所在区域。
# 用法：powershell -ExecutionPolicy Bypass -File tools/dev/inspect-window.ps1 [-OutDir <目录>]
param([string]$OutDir = "$PSScriptRoot\..\..\art\work")

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class W {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
}
"@

# 物理像素坐标（否则在缩放屏上 GetWindowRect 会被虚拟化）
[void][W]::SetProcessDPIAware()

$pids = @(Get-Process meimei-cat -ErrorAction SilentlyContinue | ForEach-Object Id)
if (-not $pids) { Write-Output "meimei-cat 未运行"; exit 1 }

$flags = [ordered]@{ TOPMOST = 0x8; TRANSPARENT = 0x20; TOOLWINDOW = 0x80; APPWINDOW = 0x40000; LAYERED = 0x80000; NOREDIRECTIONBITMAP = 0x200000; NOACTIVATE = 0x8000000 }
$found = New-Object System.Collections.ArrayList
[W]::EnumWindows({ param($h, $l)
    $wp = 0; [void][W]::GetWindowThreadProcessId($h, [ref]$wp)
    if ($pids -contains $wp -and [W]::IsWindowVisible($h)) { [void]$found.Add($h) }
    $true }, [IntPtr]::Zero) | Out-Null

$fg = [W]::GetForegroundWindow()
$i = 0
foreach ($h in $found) {
  $i++
  $sb = New-Object System.Text.StringBuilder 256; [void][W]::GetWindowText($h, $sb, 256)
  $ex = [W]::GetWindowLongPtr($h, -20).ToInt64()
  $r = New-Object W+RECT; [void][W]::GetWindowRect($h, [ref]$r)
  $on = ($flags.Keys | Where-Object { ($ex -band $flags[$_]) -ne 0 }) -join ', '
  Write-Output ("窗口 '{0}' 位置=({1},{2}) 尺寸={3}x{4} 前台={5}" -f $sb, $r.L, $r.T, ($r.R - $r.L), ($r.B - $r.T), ($h -eq $fg))
  Write-Output ("  扩展样式 0x{0:X}: {1}" -f $ex, $on)
  $w = $r.R - $r.L; $hgt = $r.B - $r.T
  if ($w -ge 64 -and $hgt -ge 64) {
    New-Item -ItemType Directory -Force $OutDir | Out-Null
    $bmp = New-Object System.Drawing.Bitmap $w, $hgt
    $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($r.L, $r.T, 0, 0, $bmp.Size); $g.Dispose()
    $path = Join-Path $OutDir "spike-window-$i.png"; $bmp.Save($path); $bmp.Dispose()
    Write-Output "  截图：$path"
  }
}
