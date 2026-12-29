import { clipboard } from 'electron';
import { spawn } from 'node:child_process';

// 划词朗读走 Windows 自带的两样东西：SendKeys 帮你按一下 Ctrl+C 把选中的字拿进剪贴板，
// System.Speech 再念出来。Melvin 那把克隆嗓子只有几十条录音，念不了任意文字。
const COPY_SCRIPT = `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^c')`;

const SPEAK_SCRIPT = `
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Speech
$text = $env:MELVIN_READ_TEXT
if (-not $text) { exit 0 }
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
  $zh = $synth.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -like 'zh*' } | Select-Object -First 1
  if ($zh) { $synth.SelectVoice($zh.VoiceInfo.Name) }
} catch { }
$synth.Rate = 1
$synth.Volume = 90
$synth.Speak($text)
`;

function run(command: string, args: string[], env?: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { windowsHide: true, stdio: 'ignore', env: env ?? process.env, detached: true });
    child.on('error', () => resolve());
    child.on('exit', () => resolve());
    child.unref();
  });
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 读当前选中的文字。返回 'speaking' 表示念出去了；'empty' 表示没有可念的内容，
 * 调用方据此决定要不要给反馈，别让用户按了快捷键以为坏了。
 */
export async function speakSelection(): Promise<'speaking' | 'empty'> {
  if (process.platform !== 'win32') return 'empty';
  const previous = clipboard.readText();
  await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', COPY_SCRIPT]);
  // 复制是异步落到剪贴板的，太早读还是旧内容。
  await sleep(260);
  let text = clipboard.readText();
  // 没选中任何东西时剪贴板不会变：退回原内容当「念剪贴板」，总比按了没反应强。
  if (!text.trim() || text === previous) text = previous;
  if (previous) clipboard.writeText(previous);
  const trimmed = text.trim();
  if (!trimmed) return 'empty';
  await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SPEAK_SCRIPT], {
    ...process.env,
    MELVIN_READ_TEXT: trimmed.slice(0, 1200),
  });
  return 'speaking';
}
