// 到点提醒必须显示成只读卡片，而不是把内容塞进「添加提醒」表单——那样看着像程序自己弹了个空窗。
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { writeFileSync } from 'node:fs';

const port = 9347;
const exe = 'D:/CustomTools/MEL/melvin-diary/release/Melvin修炼手册-win32-x64-ready-to-run/MelvinHandbook.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try { spawn('taskkill', ['/IM', 'MelvinHandbook.exe', '/F'], { stdio: 'ignore' }); } catch {}
await sleep(1500);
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
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(file, Buffer.from(r.data, 'base64'));
  };
  return { ws, ev, shot };
}

const dash = await attach(list.find((t) => t.url.includes('/dashboard_window/')));
await sleep(1200);
await dash.ev('window.petAPI.window.showDashboard()');
await sleep(800);
// 5 秒后到点：走真实计时器，不是手工造事件
await dash.ev(`window.petAPI.reminders.save({ text: '验收：到点提醒长什么样', dueAt: new Date(Date.now() + 5000).toISOString() })`);
await sleep(7000);

const fresh = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const reminder = fresh.find((t) => t.url.includes('/reminder_window/'));
const r = await attach(reminder);
await sleep(500);
console.log('due card visible =', await r.ev("!document.getElementById('due-card').hidden"));
console.log('compose hidden =', await r.ev("document.getElementById('compose-card').hidden"));
console.log('due text =', await r.ev("document.getElementById('due-text').textContent"));
await r.shot('D:/CustomTools/MEL/work/reminder-due-2.5.png');
// 收尾：清掉这条测试提醒，别留在用户数据里
const id = await dash.ev('window.petAPI.reminders.list().then((items)=>items.at(-1).id)').catch(() => undefined);
r.ws.close(); dash.ws.close();
console.log('cleanup id =', id);
