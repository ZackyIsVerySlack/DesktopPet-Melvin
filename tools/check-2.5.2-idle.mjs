// 2.5.2 静默观察：不点不打字，等满 10 分钟看自主动作（吃/举铁）和朝鼠标跑有没有真的发生。
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { writeFileSync } from 'node:fs';

const port = 9350;
const exe = `${process.env.LOCALAPPDATA}\\com_melvin_diary\\app-2.5.2\\MelvinHandbook.exe`;
const minutes = Number(process.argv[2] ?? 12);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try { spawn('taskkill', ['/IM', 'MelvinHandbook.exe', '/F'], { stdio: 'ignore' }); } catch {}
await sleep(1800);
spawn(exe, [`--remote-debugging-port=${port}`], { detached: true, stdio: 'ignore' }).unref();

let list = [];
for (let i = 0; i < 60; i++) {
  try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (list.some((t) => t.url.includes('/pet_window/'))) break; } catch {}
  await sleep(500);
}

const ws = new WebSocket(list.find((t) => t.url.includes('/pet_window/')).webSocketDebuggerUrl, { perMessageDeflate: false });
await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
let id = 0;
const pend = new Map();
ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const ev = async (expression) => {
  const mid = ++id;
  ws.send(JSON.stringify({ id: mid, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
  const m = await new Promise((r) => pend.set(mid, r));
  return m.result?.result?.value;
};

const log = [];
const seen = new Set();
const startedAt = Date.now();
for (let i = 0; i < minutes * 6; i++) {
  const state = await ev("document.getElementById('pet-container').dataset.state");
  const pos = await ev('JSON.stringify({x: window.screenX, y: window.screenY})');
  const line = `${new Date().toISOString()} t+${Math.round((Date.now() - startedAt) / 1000)}s state=${state} pos=${pos}`;
  if (!seen.has(`${state}|${pos}`)) { console.log(line); seen.add(`${state}|${pos}`); }
  log.push(line);
  await sleep(10_000);
}
writeFileSync('D:/CustomTools/MEL/work/idle-2.5.2.log', log.join('\n'));
const states = new Set(log.map((l) => l.match(/state=(\S+)/)[1]));
console.log('distinct states =', [...states].join(','));
process.exit(0);
