import { spawn, type ChildProcess } from 'node:child_process';

export interface SystemSignal {
  fullscreen: boolean;
  batteryPercent: number | null;
  charging: boolean;
}

// 一个常驻 PowerShell 里同时轮「前台窗口是不是全屏」和「电池还剩多少」：
// 每 1.2 秒开一个新进程去问 Win32，光进程启动就比查询本身贵，只能挂在同一个壳里。
const WATCH_SCRIPT = `
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public class MelvinFg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll", CharSet = CharSet.Auto)] public static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
}
'@
$skipClasses = @('Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd')
$last = ''
$nextBattery = Get-Date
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

export function startSystemWatch(onSignal: (signal: SystemSignal) => void): () => void {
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
    const proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WATCH_SCRIPT], {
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
