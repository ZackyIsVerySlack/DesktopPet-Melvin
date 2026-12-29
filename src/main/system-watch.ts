import { spawn, type ChildProcess } from 'node:child_process';

export interface SystemSignal {
  fullscreen: boolean;
  batteryPercent: number | null;
  charging: boolean;
}

export interface OpenedWindow {
  handle: number;
  rect: { x: number; y: number; width: number; height: number };
}

// 一个常驻 PowerShell 里同时轮「前台窗口是不是全屏」「电池还剩多少」「有没有新窗口冒出来」：
// 每 1.2 秒开一个新进程去问 Win32，光进程启动就比查询本身贵，只能挂在同一个壳里。
const WATCH_SCRIPT = `
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class MelvinFg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll", CharSet = CharSet.Auto)] public static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll", CharSet = CharSet.Auto)] public static extern int GetWindowTextLength(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hWnd, int attribute, out int value, int size);

  // 枚举放在 C# 里而不是脚本块：PowerShell 5.1 把 ScriptBlock 转委托很慢，128 个窗口要几百毫秒。
  // ownPid 直接排掉自己（桌宠/小屋/提醒窗都挂在主进程上），省得他敲自己的窗。
  public static string[] TopWindows(int ownPid, int minWidth, int minHeight) {
    List<string> found = new List<string>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      try {
        if (!IsWindowVisible(h)) return true;
        int cloaked = 0;
        DwmGetWindowAttribute(h, 14, out cloaked, 4);
        if (cloaked != 0) return true;
        if (GetWindowTextLength(h) <= 0) return true;
        uint pid = 0;
        GetWindowThreadProcessId(h, out pid);
        if ((int)pid == ownPid) return true;
        StringBuilder cls = new StringBuilder(256);
        GetClassName(h, cls, 256);
        string name = cls.ToString();
        if (name == "Progman" || name == "WorkerW" || name == "Shell_TrayWnd" || name == "Shell_SecondaryTrayWnd") return true;
        RECT r;
        if (!GetWindowRect(h, out r)) return true;
        int w = r.Right - r.Left;
        int hh = r.Bottom - r.Top;
        if (w < minWidth || hh < minHeight) return true;
        found.Add(h.ToInt64().ToString() + "|" + r.Left + "|" + r.Top + "|" + r.Right + "|" + r.Bottom);
      } catch { }
      return true;
    }, IntPtr.Zero);
    return found.ToArray();
  }
}
'@
$ownPid = __OWN_PID__
$ownPidValue = [int]$ownPid
$skipClasses = @('Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd')
$last = ''
$nextBattery = Get-Date
$seen = @{}
$firstPass = $true
while ($true) {
  try {
    $handle = [MelvinFg]::GetForegroundWindow()
    $builder = New-Object System.Text.StringBuilder 256
    [void][MelvinFg]::GetClassName($handle, $builder, 256)
    $class = $builder.ToString()
    $rect = New-Object MelvinFg+RECT
    [void][MelvinFg]::GetWindowRect($handle, [ref]$rect)
    $screen = [System.Windows.Forms.Screen]::FromHandle($handle).Bounds
    $full = 0
    if ($skipClasses -notcontains $class) {
      if ($rect.Left -le $screen.Left -and $rect.Top -le $screen.Top -and $rect.Right -ge $screen.Right -and $rect.Bottom -ge $screen.Bottom) { $full = 1 }
    }
    if (("FS $full") -ne $last) {
      $last = "FS $full"
      Write-Output $last
      [Console]::Out.Flush()
    }
  } catch { }
  try {
    $present = @{}
    foreach ($item in [MelvinFg]::TopWindows($ownPidValue, 240, 160)) {
      $parts = $item.Split('|')
      $present[$parts[0]] = 1
      # 第一遍只是给已经开着的窗口建档：把桌面当成「刚打开了 30 个窗口」会让他一次敲个不停。
      if (-not $firstPass -and -not $seen.ContainsKey($parts[0])) {
        Write-Output ("WIN " + $parts[0] + " " + $parts[1] + " " + $parts[2] + " " + $parts[3] + " " + $parts[4])
        [Console]::Out.Flush()
      }
    }
    # 用「当前在场集合」整体替换，顺手把关掉的 handle 丢掉，字典不会越滚越大。
    $seen = $present
    $firstPass = $false
  } catch { }
  if ((Get-Date) -ge $nextBattery) {
    try {
      $battery = Get-CimInstance Win32_Battery -ErrorAction Stop | Select-Object -First 1
      if ($battery) {
        $charging = 0
        if ($battery.BatteryStatus -ge 2) { $charging = 1 }
        Write-Output ("BAT " + $battery.EstimatedChargeRemaining + " " + $charging)
        [Console]::Out.Flush()
      }
    } catch { }
    $nextBattery = (Get-Date).AddSeconds(60)
  }
  Start-Sleep -Milliseconds 1200
}
`;

export function startSystemWatch(
  onSignal: (signal: SystemSignal) => void,
  onWindowOpen?: (window: OpenedWindow) => void,
): () => void {
  if (process.platform !== 'win32') return () => {};
  let disposed = false;
  let child: ChildProcess | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let attempts = 0;
  let buffer = '';
  const state: SystemSignal = { fullscreen: false, batteryPercent: null, charging: false };

  const emit = (patch: Partial<SystemSignal>): void => {
    Object.assign(state, patch);
    onSignal({ ...state });
  };

  const start = (): void => {
    if (disposed) return;
    const proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WATCH_SCRIPT.replace('__OWN_PID__', String(process.pid))], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    child = proc;
    // stdio 里 stdin 是 ignore，Node 的类型只会给到 ChildProcess，stdout 得自己收窄一次。
    const out = proc.stdout;
    if (!out) return;
    out.setEncoding('utf8');
    out.on('data', (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const fs = /^FS\s+([01])$/.exec(line);
        if (fs) {
          attempts = 0;
          emit({ fullscreen: fs[1] === '1' });
          continue;
        }
        const bat = /^BAT\s+(\d{1,3})\s+([01])$/.exec(line);
        // 台式机没有电池，这条永远不会来；来了才知道有没有。
        if (bat) emit({ batteryPercent: Number(bat[1]), charging: bat[2] === '1' });
        const win = /^WIN\s+(\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)$/.exec(line);
        if (win) {
          const left = Number(win[2]);
          const top = Number(win[3]);
          onWindowOpen?.({
            handle: Number(win[1]),
            rect: { x: left, y: top, width: Number(win[4]) - left, height: Number(win[5]) - top },
          });
        }
      }
    });
    proc.on('exit', () => {
      child = undefined;
      if (disposed) return;
      // 起床后第一次握手最容易失败（WMI 还在初始化），退避重试，别一直空转。
      attempts += 1;
      if (attempts > 3) return;
      retryTimer = setTimeout(start, 5000 * attempts);
    });
  };

  start();
  return () => {
    disposed = true;
    if (retryTimer) clearTimeout(retryTimer);
    child?.kill();
  };
}
