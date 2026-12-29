import { spawn } from 'node:child_process';

// 敲一下别人的窗口：只平移几像素再回原位，不抢焦点、不改尺寸。
// 用常驻进程做不到——目标窗口随时可能被关掉，一次性进程最省事，几百毫秒就退了。
const SHAKE_SCRIPT = `
$ProgressPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class MelvinShake {
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int width, int height, uint flags);
  public static void Shake(long handle, int amplitude, int rounds, int interval) {
    IntPtr h = new IntPtr(handle);
    if (!IsWindow(h)) return;
    RECT r;
    if (!GetWindowRect(h, out r)) return;
    int x = r.Left; int y = r.Top; int w = r.Right - r.Left; int hh = r.Bottom - r.Top;
    // NOACTIVATE 是关键：把用户正在用的窗口用键盘敲到前台来，比不抖更烦。
    uint flags = 0x0001 | 0x0004 | 0x0010;
    for (int i = 0; i < rounds; i++) {
      int dx = (i % 2 == 0) ? amplitude : -amplitude;
      SetWindowPos(h, IntPtr.Zero, x + dx, y, w, hh, flags);
      System.Threading.Thread.Sleep(interval);
    }
    SetWindowPos(h, IntPtr.Zero, x, y, w, hh, flags);
  }
}
'@
[MelvinShake]::Shake(__HANDLE__, __AMPLITUDE__, __ROUNDS__, __INTERVAL__)
`;

/** 让目标窗口左右抖，持续时间与桌宠敲击动画一致，动画停下窗也停下。权限不够或窗口已关闭时脚本静默退出。 */
export function shakeWindow(handle: number, durationMs: number, amplitude = 7): void {
  if (process.platform !== 'win32') return;
  const interval = 130;
  const rounds = Math.max(2, Math.round(durationMs / interval));
  const script = SHAKE_SCRIPT
    .replace('__HANDLE__', String(Math.trunc(handle)))
    .replace('__ROUNDS__', String(rounds))
    .replace('__AMPLITUDE__', String(amplitude))
    .replace('__INTERVAL__', String(interval));
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
    windowsHide: true,
    stdio: 'ignore',
  });
  child.unref();
}
