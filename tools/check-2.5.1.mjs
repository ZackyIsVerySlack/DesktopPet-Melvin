// 2.5.1 实机验收：戳桌宠后小屋脚注的心情值要跟着变，不再永久停在开机那一刻。
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { writeFileSync } from 'node:fs';

const port = 9346;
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
  return { ev, send, shot };
}

const pet = await attach(list.find((t) => t.url.includes('/pet_window/')));
const dash = await attach(list.find((t) => t.url.includes('/dashboard_window/')));
await sleep(2500);

console.log('dashboard preloaded =', await dash.ev('!document.hidden ? "visible" : "hidden"'));
const before = await dash.ev("document.getElementById('foot-stats').textContent.trim()");
console.log('foot before tap =', before);

for (let i = 0; i < 2; i++) {
  await pet.ev("document.getElementById('pet-container').click()");
  await sleep(600);
}
const floatText = await pet.ev("(document.getElementById('mood-float')||{}).textContent");
console.log('pet float =', floatText, '| show =', await pet.ev("(document.getElementById('mood-float')||{classList:{}}).classList.contains('show')"));
console.log('foot after tap (dashboard still hidden) =', await dash.ev("document.getElementById('foot-stats').textContent.trim()"));

await pet.ev('window.petAPI.window.showDashboard()');
await sleep(1200);
console.log('foot after showing dashboard =', await dash.ev("document.getElementById('foot-stats').textContent.trim()"));
await dash.shot('D:/CustomTools/MEL/work/dashboard-2.5.1.png');
