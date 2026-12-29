// 贴边探针：贴着屏幕右边放桌宠，然后依次验证 藏住 / 停留才探头 / 离开回缩 / 划过去不探头 / 戳它整只回来。
// 用法：node tools/edge-probe.mjs --port=9360 [--tag=suffix]
import { execSync } from 'node:child_process';
import WebSocket from 'ws';
import { readFileSync, writeFileSync } from 'node:fs';

const portArg = process.argv.find((arg) => arg.startsWith('--port='));
const tagArg = process.argv.find((arg) => arg.startsWith('--tag='));
const port = portArg ? Number(portArg.split('=')[1]) : 9360;
const tag = tagArg ? tagArg.split('=')[1] : 'dev';
const logPath = `${process.env.APPDATA}\\Melvin修炼手册\\logs\\app.jsonl`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function count(event) {
  try { return readFileSync(logPath, 'utf8').split('\n').filter((line) => line.includes(`"event":"${event}"`)).length; } catch { return 0; }
}

function cursor(x, y) {
  execSync(`powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${x},${y})"`, { stdio: 'ignore' });
}

const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const target = list.find((t) => t.url.includes('/pet_window/'));
if (!target) throw new Error('pet window not found');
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

await sleep(2500);
const box = await ev('({ w: window.outerWidth, h: window.outerHeight, sw: screen.availWidth, x: window.screenX })');
const right = box.sw;
const tucked = right - 16;
const peeked = right - Math.round(box.w * 0.55);
const full = right - box.w;
console.log(`[${tag}] box`, JSON.stringify(box));

cursor(600, 600);
const dockEvents = count('edge-dock');
await ev(`window.moveTo(${right - box.w + 8}, 420)`);
await sleep(1600);
console.log(`[${tag}] drop@edge -> x=${(await ev('window.screenX'))} (expect ${tucked}) dock+${count('edge-dock') - dockEvents}`);
await shot(`D:/CustomTools/MEL/work/edge-${tag}-tucked.png`);

const peekEvents = count('edge-peek');
cursor(right - 4, 470);
await sleep(1200);
console.log(`[${tag}] hover sliver -> x=${(await ev('window.screenX'))} (expect ${peeked}) peek+${count('edge-peek') - peekEvents}`);
await shot(`D:/CustomTools/MEL/work/edge-${tag}-peek.png`);

const tuckEvents = count('edge-tuck');
cursor(600, 470);
await sleep(1300);
console.log(`[${tag}] leave -> x=${(await ev('window.screenX'))} (expect ${tucked}) tuck+${count('edge-tuck') - tuckEvents}`);

// 划过去：同一进程里连续改坐标，110ms 的停留不该让他探头。
const peekBefore = count('edge-peek');
execSync(`powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${right - 4},510); Start-Sleep -Milliseconds 110; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(700,510)"`, { stdio: 'ignore' });
await sleep(1200);
console.log(`[${tag}] brush 110ms -> peek+${count('edge-peek') - peekBefore} (expect 0)`);

// 静置：藏住之后不该自己挪出来。
const restX = await ev('window.screenX');
await sleep(5000);
console.log(`[${tag}] idle 5s x=${restX} -> ${await ev('window.screenX')} (expect no change)`);

// 戳一下露出的那一条：他应该整只回来，而不是在屏幕外演动画。
cursor(right - 6, 480);
await sleep(400);
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 10, y: 60, button: 'left', buttons: 1, clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 10, y: 60, button: 'left', buttons: 0, clickCount: 1 });
await sleep(900);
console.log(`[${tag}] click sliver -> x=${(await ev('window.screenX'))} (expect ${full}) state=${await ev("document.getElementById('pet-container').dataset.state")}`);
await shot(`D:/CustomTools/MEL/work/edge-${tag}-recalled.png`);
process.exit(0);
