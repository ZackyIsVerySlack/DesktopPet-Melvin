// 贴边之后不该被自由活动拉出来：先贴到右边藏好，然后盯 12 分钟，位置有任何变化都记下来。
import { spawn, execSync } from 'node:child_process';
import WebSocket from 'ws';
import { writeFileSync, appendFileSync } from 'node:fs';

const port = 9364;
const exe = `${process.env.LOCALAPPDATA}\\com_melvin_diary\\app-2.6.2\\MelvinHandbook.exe`;
const out = 'D:/CustomTools/MEL/work/edge-stay.log';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try { spawn('taskkill', ['/IM', 'MelvinHandbook.exe', '/F'], { stdio: 'ignore' }); } catch { }
await sleep(1500);
spawn(exe, [`--remote-debugging-port=${port}`], { detached: true, stdio: 'ignore' }).unref();

let list = [];
for (let i = 0; i < 60; i++) {
  try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (list.some((t) => t.url.includes('/pet_window/'))) break; } catch { }
  await sleep(500);
}
const target = list.find((t) => t.url.includes('/pet_window/'));
const ws = new WebSocket(target.webSocketDebuggerUrl, { perMessageDeflate: false });
await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
let id = 0;
const pend = new Map();
ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => { const mid = ++id; ws.send(JSON.stringify({ id: mid, method, params })); return new Promise((r) => pend.set(mid, (m) => r(m.result ?? m.error))); };
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return r?.exceptionDetails ? `ERR ${(r.exceptionDetails.exception?.description ?? '').slice(0, 160)}` : r?.result?.value;
};

await sleep(3000);
const box = await ev('({ w: window.outerWidth, sw: screen.availWidth })');
writeFileSync(out, '');
// 先把真实光标挪到屏幕中间，否则它一贴边就正对鼠标，会直接探头，测的就不是「静置会不会自己跑出来」。
execSync('powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(640,620)"', { stdio: 'ignore' });
await sleep(400);
await ev(`window.moveTo(${box.sw - box.w + 6}, 460)`);
await sleep(2000);
const start = await ev('({ x: window.screenX, y: window.screenY })');
appendFileSync(out, `t0 x=${start.x} y=${start.y} expect x=${box.sw - 16}\n`);

let last = start.x;
for (let i = 0; i < 26; i++) {
  await sleep(30_000);
  const now = await ev('({ x: window.screenX, y: window.screenY })');
  appendFileSync(out, `t+${(i + 1) * 30}s x=${now.x} y=${now.y} state=${await ev("document.getElementById('pet-container').dataset.state")}${now.x !== last ? '  <== moved' : ''}\n`);
  last = now.x;
}
appendFileSync(out, 'done\n');
process.exit(0);
