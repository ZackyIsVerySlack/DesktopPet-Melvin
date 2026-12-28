// 2.5.0 实机验收：小屋没有舞台、自由活动开关在线、桌宠落右下角、心情浮字与躺地帧真能出现。
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';

const port = 9345;
const exe = `${process.env.LOCALAPPDATA}\\com_melvin_diary\\app-2.5.0\\MelvinHandbook.exe`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try { spawn('taskkill', ['/IM', 'MelvinHandbook.exe', '/F'], { stdio: 'ignore' }); } catch {}
await sleep(1800);
spawn(exe, [`--remote-debugging-port=${port}`], { detached: true, stdio: 'ignore' }).unref();

let list = [];
for (let i = 0; i < 60; i++) {
  try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (list.some((t) => t.url.includes('/pet_window/'))) break; } catch {}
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
    const meta = await send('Page.getLayoutMetrics');
    writeFileSync(file, Buffer.from(r.data, 'base64'));
    return meta;
  };
  return { ws, ev, send, shot };
}

const pet = await attach(list.find((t) => t.url.includes('/pet_window/')));
await sleep(1500);
console.log('pet state =', await pet.ev("document.getElementById('pet-container').dataset.state"));
console.log('mood-float exists =', await pet.ev("!!document.getElementById('mood-float')"));

// 戳一下：走真实点击路径，验证心情浮字与配音门禁
await pet.ev("document.getElementById('pet-container').click()");
await sleep(500);
console.log('after tap: float text =', await pet.ev("(document.getElementById('mood-float')||{}).textContent"), '| show =', await pet.ev("(document.getElementById('mood-float')||{classList:{}}).classList.contains('show')"));
const petShot = await pet.shot('D:/CustomTools/MEL/work/pet-2.5-tap.png');
console.log('pet shot =', petShot?.cssLayoutViewport?.clientWidth, petShot?.cssLayoutViewport?.clientHeight);
console.log('window bounds =', await pet.ev('JSON.stringify(window.screen ? {x: window.screenX, y: window.screenY, w: innerWidth, h: innerHeight, sw: screen.availWidth, sh: screen.availHeight} : {})'));

await pet.ev('window.petAPI.window.showDashboard()');
let dash;
for (let i = 0; i < 25 && !dash; i++) {
  await sleep(600);
  const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  dash = l.find((t) => t.url.includes('/dashboard_window/'));
}
const d = await attach(dash);
await sleep(1800);
console.log('stage gone =', await d.ev("!document.getElementById('stage')"));
console.log('panels =', await d.ev("[...document.querySelectorAll('.panel h2')].map((e)=>e.textContent.trim()).join('|')"));
console.log('freeRoam toggle =', await d.ev("document.getElementById('toggle-free-roam').className"), '| aria =', await d.ev("document.getElementById('toggle-free-roam').getAttribute('aria-checked')"), '| setting =', await d.ev('window.petAPI.settings.get().then((s)=>s.freeRoam)'));
console.log('foot stats =', await d.ev("document.getElementById('foot-stats').textContent.trim()"));
console.log('action list height/scroll =', await d.ev("(()=>{const e=document.getElementById('action-list');return e.clientHeight+'/'+e.scrollHeight})()"));
console.log('voice list height/scroll =', await d.ev("(()=>{const e=document.getElementById('voice-list');return e.clientHeight+'/'+e.scrollHeight})()"));
console.log('voice items =', await d.ev("document.querySelectorAll('#voice-list .voice-item').length"), '| bored listed =', await d.ev("document.getElementById('voice-list').textContent.includes('好显')"));
await d.shot('D:/CustomTools/MEL/work/dashboard-2.5.png');

// 等戳出来的动作演完再预览躺地，否则优先级压不住，看到的还是上一个动作
await d.ev("window.petAPI.settings.update({mutedActions: []})");
await sleep(7000);
await d.ev("window.petAPI.preview.play('bored')");
await sleep(1200);
console.log('bored render: state =', await pet.ev("document.getElementById('pet-container').dataset.state"), '| sprite =', await pet.ev("document.querySelector('#pet-sprite').src.slice(-24)"));
await pet.shot('D:/CustomTools/MEL/work/pet-2.5-bored.png');

// 帧体检：同一具身体（宽度、脚底线一致）
const frames = ['01', '03', '05'].map((n) => `D:/CustomTools/MEL/melvin-diary/src/assets/pet/bored/bored-${n}.png`);
for (const f of frames) {
  const { data, info } = await sharp(f).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let minX = info.width, maxX = -1, minY = info.height, maxY = -1;
  for (let y = 0; y < info.height; y += 1) for (let x = 0; x < info.width; x += 1) {
    if (data[(y * info.width + x) * 4 + 3] > 25) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  console.log('bored frame', f.slice(-6), 'bbox w/h', maxX - minX + 1, maxY - minY + 1, 'bottom', maxY + 1);
}

d.ws.close();
pet.ws.close();
console.log('done');




