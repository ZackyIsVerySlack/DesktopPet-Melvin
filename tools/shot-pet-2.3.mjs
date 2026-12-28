// 验收 2.3.0：小屋台词清单+演示按钮、开关是否双向生效、连戳音画是否还错位。
import { execSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import WebSocket from 'ws';

const port = 9339;
const outDir = 'D:/CustomTools/MEL/work/pet-2.3-shots';
const exe = `${process.env.LOCALAPPDATA}\\com_melvin_diary\\app-2.3.0\\MelvinHandbook.exe`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(outDir, { recursive: true });
try { execSync('taskkill /IM MelvinHandbook.exe /F', { stdio: 'ignore' }); } catch {}
await sleep(1200);
spawn(exe, [`--remote-debugging-port=${port}`], { detached: true, stdio: 'ignore' }).unref();

let list = [];
for (let i = 0; i < 80; i += 1) {
  try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (list.some((t) => t.url.includes('/pet_window/'))) break; } catch {}
  await sleep(500);
}

async function attach(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  let id = 0;
  const pending = new Map();
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  });
  const send = (method, params = {}) => {
    const mid = ++id;
    ws.send(JSON.stringify({ id: mid, method, params }));
    return new Promise((res) => pending.set(mid, (msg) => res(msg.result ?? msg.error)));
  };
  const evaluate = async (expression) => {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res?.exceptionDetails) return 'ERR ' + String(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text).slice(0, 200);
    return res?.result?.value;
  };
  return { ws, send, evaluate };
}

const petTarget = list.find((t) => t.url.includes('/pet_window/'));
const p = await attach(petTarget);
await sleep(2600);
await p.send('Emulation.setDeviceMetricsOverride', { width: 460, height: 460, deviceScaleFactor: 2, mobile: false });

// 记录每一次出声，并记下当时桌宠在做什么动作。
await p.evaluate(`(() => {
  window.__voice = [];
  const OA = window.Audio;
  window.Audio = function (src) {
    const audio = new OA(src);
    const play = audio.play.bind(audio);
    audio.play = () => { window.__voice.push({ at: Date.now(), state: document.getElementById('pet-container').dataset.state }); return play(); };
    return audio;
  };
  window.__states = [];
  new MutationObserver(() => window.__states.push({ at: Date.now(), state: document.getElementById('pet-container').dataset.state }))
    .observe(document.getElementById('pet-container'), { attributes: true, attributeFilter: ['data-state'] });
  return true;
})()`);

async function shot(name) {
  const res = await p.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${outDir}/${name}.png`, Buffer.from(res.data, 'base64'));
}

await p.evaluate(`window.petAPI.settings.update({ mutedActions: [] })`);
await sleep(400);
await p.evaluate(`window.__voice.length = 0`);

// 连戳：12 下、每下 90ms，动画被冷却挡掉时不该还冒一句台词。
for (let i = 0; i < 12; i += 1) {
  p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 230, y: 300, button: 'left', clickCount: 1 });
  p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 230, y: 300, button: 'left', clickCount: 1 });
  await sleep(90);
}
await sleep(1500);
const voiceLog = await p.evaluate('window.__voice');
const stateLog = await p.evaluate('window.__states');
console.log('taps=12 | voices=', voiceLog.length, '| state switches=', stateLog.length);
console.log('voice-times-actions =', JSON.stringify(voiceLog.map((v) => v.state)));

// 关掉「嘲讽」：不该再有动作也不该出声。
await p.evaluate(`window.petAPI.settings.update({ mutedActions: ['taunt'] })`);
await sleep(700);
await p.evaluate(`window.__voice.length = 0`);
await p.evaluate(`window.dispatchEvent(new CustomEvent('melvin:activity', { detail: { stateId: 'taunt', kind: 'preview' } }))`);
await sleep(800);
console.log('muted attr =', JSON.stringify(await p.evaluate('document.documentElement.dataset.muted')), '| voices muted =', await p.evaluate('window.__voice.length'), '| state =', await p.evaluate(`document.getElementById('pet-container').dataset.state`));

// 开回来再派一次：应当有声。
await p.evaluate(`window.petAPI.settings.update({ mutedActions: [] })`);
await sleep(600);
await p.evaluate(`window.__voice.length = 0`);
await p.evaluate(`window.dispatchEvent(new CustomEvent('melvin:activity', { detail: { stateId: 'taunt', kind: 'preview' } }))`);
await sleep(900);
console.log('voices after unmute =', await p.evaluate('window.__voice.length'), '| state =', await p.evaluate(`document.getElementById('pet-container').dataset.state`));

await shot('demo-taunt');

// 小屋：台词清单与演示按钮。
await p.evaluate('window.petAPI.window.showDashboard()');
await sleep(2600);
let dashTarget = null;
for (let i = 0; i < 20 && !dashTarget; i += 1) {
  const all = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  dashTarget = all.find((t) => t.url.includes('/dashboard_window/'));
  if (!dashTarget) await sleep(500);
}
const d = await attach(dashTarget);
await d.send('Emulation.setDeviceMetricsOverride', { width: 460, height: 1000, deviceScaleFactor: 2, mobile: false });
await sleep(1400);
const summary = await d.evaluate(`(() => {
  const rows = [...document.querySelectorAll('.action-item')];
  return {
    rows: rows.length,
    firstRow: rows[0]?.querySelector('b')?.textContent,
    firstLine: rows[0]?.querySelector('.action-lines li')?.textContent,
    lineCounts: rows.map((r) => r.querySelectorAll('.action-lines li').length).join(','),
    demoButtons: document.querySelectorAll('.action-demo').length,
    emptyLines: [...document.querySelectorAll('.action-lines li')].filter((li) => !li.textContent.trim()).length,
  };
})()`);
console.log('dashboard =', JSON.stringify(summary));

// 点第 11 行（嘲讽）的演示：桌宠要动起来并出声，小屋自己不出声。
await d.evaluate(`(() => { window.__dashVoice = 0; })()`);
const beforeDemo = await p.evaluate('window.__voice.length');
await d.evaluate(`document.querySelectorAll('.action-item')[10].querySelector('.action-demo').click()`);
await sleep(1500);
const afterDemo = await p.evaluate('window.__voice.length');
console.log('pet voices by demo =', afterDemo - beforeDemo, '| pet state =', await p.evaluate(`document.getElementById('pet-container').dataset.state`));
const res = await d.send('Page.captureScreenshot', { format: 'png' });
writeFileSync(`${outDir}/dashboard-actions.png`, Buffer.from(res.data, 'base64'));
await shot('pet-after-demo');

// 贴边探头的两条：演示一下 pop-in 动画 + 台词。
await d.evaluate(`document.querySelectorAll('.action-item')[15].querySelector('.action-demo').click()`);
await sleep(500);
await shot('edge-peek-demo');

d.ws.close();
p.ws.close();
