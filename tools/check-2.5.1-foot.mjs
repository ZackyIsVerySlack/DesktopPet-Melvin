// 2.5.1 交付验收：截图证明小屋脚注心情值在戳桌宠后立即变化（同一窗口，不重开）。
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { writeFileSync } from 'node:fs';

const port = 9348;
const exe = `${process.env.LOCALAPPDATA}\\com_melvin_diary\\app-2.5.1\\MelvinHandbook.exe`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try { spawn('taskkill', ['/IM', 'MelvinHandbook.exe', '/F'], { stdio: 'ignore' }); } catch {}
await sleep(1800);
spawn(exe, [`--remote-debugging-port=${port}`], { detached: true, stdio: 'ignore' }).unref();

let list = [];
for (let i = 0; i < 60; i++) {
  try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (list.some((t) => t.url.includes('/dashboard_window/'))) break; } catch {}
  await sleep(500);
}

async function attach(target) {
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
  return { ev, shot };
}

const pet = await attach(list.find((t) => t.url.includes('/pet_window/')));
const dash = await attach(list.find((t) => t.url.includes('/dashboard_window/')));
await sleep(2000);

await pet.ev('window.petAPI.window.showDashboard()');
await sleep(1200);
await dash.ev("document.getElementById('foot-stats').scrollIntoView({block:'end'})");
await sleep(400);
const read = () => dash.ev("document.getElementById('foot-stats').textContent.trim()");
console.log('step1 foot =', await read());
await dash.shot('D:/CustomTools/MEL/work/foot-before.png');

await pet.ev("document.getElementById('pet-container').click()");
await sleep(900);
console.log('step2 foot =', await read(), '| float =', await pet.ev("(document.getElementById('mood-float')||{}).textContent"));
await dash.shot('D:/CustomTools/MEL/work/foot-after.png');
process.exit(0);
