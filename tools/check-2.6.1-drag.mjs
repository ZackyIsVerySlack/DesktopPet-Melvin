// 2.6.1 验收：拖桌宠时要出「被拖时求饶」的动画+配音，松手立刻回待机。
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { writeFileSync } from 'node:fs';

const port = 9354;
const exe = `${process.env.LOCALAPPDATA}\\com_melvin_diary\\app-2.6.1\\MelvinHandbook.exe`;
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
const shot = async (file) => {
  const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  writeFileSync(file, Buffer.from(r.data, 'base64'));
};

await sleep(3000);
const state = () => ev("document.getElementById('pet-container').dataset.state");
// 配音走的是模板里的 new Audio(...).play()，这里挂个计数，确认拖起来真的开口了。
await ev("window.__plays=0;const p=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){window.__plays++;return p.apply(this,arguments)};''");
console.log('state before drag =', await state());

const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, buttons: type === 'mouseReleased' ? 0 : 1, ...extra });
await mouse('mousePressed', 120, 150);
await sleep(80);
for (let i = 1; i <= 6; i++) {
  await mouse('mouseMoved', 120 + i * 12, 150 + i * 5);
  await sleep(60);
}
await sleep(500);
console.log('state during drag =', await state());
console.log('audio plays during drag =', await ev('window.__plays'));
await shot('D:/CustomTools/MEL/work/pet-2.6.1-drag.png');

await mouse('mouseReleased', 192, 180);
await sleep(600);
console.log('state after release =', await state());
await shot('D:/CustomTools/MEL/work/pet-2.6.1-after.png');
process.exit(0);
