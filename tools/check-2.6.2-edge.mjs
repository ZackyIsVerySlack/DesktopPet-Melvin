// 2.6.2 验收：贴边隐藏要稳 —— 挪到边上就藏、鼠标停留才探头、离开就缩回去、戳它才会整只回来。
import { spawn, execSync } from 'node:child_process';
import WebSocket from 'ws';
import { readFileSync, writeFileSync } from 'node:fs';

const port = 9356;
const exe = `${process.env.LOCALAPPDATA}\\com_melvin_diary\\app-2.6.2\\MelvinHandbook.exe`;
const logPath = `${process.env.APPDATA}\\Melvin修炼手册\\logs\\app.jsonl`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function logCount(event) {
  try {
    return readFileSync(logPath, 'utf8').split('\n').filter((line) => line.includes(`"event":"${event}"`)).length;
  } catch { return 0; }
}

function setCursor(x, y) {
  execSync(`powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${x},${y})"`, { stdio: 'ignore' });
}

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
const shot = async (file) => {
  const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  writeFileSync(file, Buffer.from(r.data, 'base64'));
};

await sleep(3000);
const box = await ev('({ w: window.outerWidth, h: window.outerHeight, sw: screen.availWidth, sh: screen.availHeight, x: window.screenX, y: window.screenY })');
console.log('pet box =', JSON.stringify(box));

// 光标先放到屏幕中间，避免一挪窗口就被判成「鼠标在边上」。
setCursor(Math.round(box.sw / 2), 600);
const right = box.sw;
const dockBefore = logCount('edge-dock');
await ev(`window.moveTo(${right - box.w + 8}, 420)`);
await sleep(1600);
let afterMove = await ev('({ x: window.screenX, y: window.screenY })');
console.log('after drop near right edge x =', afterMove.x, '(tucked =', right - 16, ') dockEvents +', logCount('edge-dock') - dockBefore);
await shot('D:/CustomTools/MEL/work/pet-2.6.2-tucked.png');

const peekBefore = logCount('edge-peek');
setCursor(right - 4, 470);
await sleep(1200);
afterMove = await ev('({ x: window.screenX, y: window.screenY })');
console.log('after hover sliver x =', afterMove.x, '(peeked =', right - Math.round(box.w * 0.55), ') peekEvents +', logCount('edge-peek') - peekBefore);
await shot('D:/CustomTools/MEL/work/pet-2.6.2-peek.png');

const tuckBefore = logCount('edge-tuck');
setCursor(Math.round(box.sw / 2), 470);
await sleep(1300);
afterMove = await ev('({ x: window.screenX, y: window.screenY })');
console.log('after moving away x =', afterMove.x, 'tuckEvents +', logCount('edge-tuck') - tuckBefore);

// 只是路过屏幕边（扫一下就离开）不该让他探头。
const peekBefore2 = logCount('edge-peek');
setCursor(right - 4, 500);
await sleep(80);
setCursor(right - 300, 500);
await sleep(700);
console.log('brush past edge peekEvents +', logCount('edge-peek') - peekBefore2, '(expect 0)');

// 缩回去之后静置 6 秒，不该自己挪出来。
setCursor(Math.round(box.sw / 2), 300);
await sleep(1500);
const restX = (await ev('({ x: window.screenX })')).x;
await sleep(6000);
console.log('still tucked after 6s:', restX, '->', (await ev('({ x: window.screenX })')).x);

process.exit(0);
