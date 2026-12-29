// 2.6.0 实机验收：连续戳桌宠，看它是不是真的在多个专属动画之间轮换，并截几张图确认体型。
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { writeFileSync } from 'node:fs';

const port = 9352;
const exe = `${process.env.LOCALAPPDATA}\\com_melvin_diary\\app-2.6.0\\MelvinHandbook.exe`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try { spawn('taskkill', ['/IM', 'MelvinHandbook.exe', '/F'], { stdio: 'ignore' }); } catch { }
await sleep(1500);
spawn(exe, [`--remote-debugging-port=${port}`], { detached: true, stdio: 'ignore' }).unref();

let list = [];
for (let i = 0; i < 60; i++) {
  try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (list.some((t) => t.url.includes('/pet_window/'))) break; } catch { }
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
await sleep(2500);

const seen = new Map();
for (let i = 0; i < 18; i++) {
  await pet.ev("document.getElementById('pet-container').click()");
  await sleep(900);
  const state = await pet.ev("document.getElementById('pet-container').dataset.state");
  const muted = await pet.ev("document.documentElement.dataset.muted");
  if (!seen.has(state)) {
    seen.set(state, i);
    console.log(`tap ${i}: state=${state} muted=[${muted}]`);
    if (['happy2', 'happy3', 'dance2', 'taunt2', 'taunt3', 'taunt4', 'lift2', 'showoff2'].includes(state)) {
      await sleep(400);
      await pet.shot(`D:/CustomTools/MEL/work/pet-2.6-${state}.png`);
    }
  }
}
console.log('distinct tap states:', [...seen.keys()].join(', '));
console.log('count:', seen.size);
