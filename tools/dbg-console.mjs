// 挂上 CDP 日志后重载桌宠页，抓模板脚本的真实报错。
import { execSync, spawn } from 'node:child_process';
import WebSocket from 'ws';
const port = 9338;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exe = `${process.env.LOCALAPPDATA}\\com_melvin_diary\\app-2.3.0\\MelvinHandbook.exe`;
try { execSync('taskkill /IM MelvinHandbook.exe /F', { stdio: 'ignore' }); } catch {}
await sleep(1200);
spawn(exe, [`--remote-debugging-port=${port}`], { detached: true, stdio: 'ignore' }).unref();
let list = [];
for (let i = 0; i < 60; i += 1) {
  try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (list.some((t) => t.url.includes('/pet_window/'))) break; } catch {}
  await sleep(500);
}
const pet = list.find((t) => t.url.includes('/pet_window/'));
const ws = new WebSocket(pet.webSocketDebuggerUrl, { perMessageDeflate: false });
await new Promise((r) => ws.once('open', r));
let id = 0; const pending = new Map();
ws.on('message', (raw) => {
  const m = JSON.parse(raw);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') console.log('EXC:', JSON.stringify(m.params.exceptionDetails).slice(0, 500));
  if (m.method === 'Runtime.consoleAPICalled') console.log('CONSOLE:', m.params.type, JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 300));
  if (m.method === 'Log.entryAdded') console.log('LOG:', m.params.entry.level, String(m.params.entry.text).slice(0, 300));
});
const send = (method, params = {}) => { const mid = ++id; ws.send(JSON.stringify({ id: mid, method, params })); return new Promise((r) => pending.set(mid, (m) => r(m.result ?? m.error))); };
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }))?.result?.value;
await send('Runtime.enable'); await send('Log.enable');
await send('Page.enable');
await send('Page.reload');
await sleep(4000);
console.log('typeof Audio =', await ev('typeof Audio'), '| html size flag =', await ev('document.documentElement.innerHTML.length'));
console.log('inline VOICE visible? =', await ev('typeof window.VOICE'));
ws.close();
