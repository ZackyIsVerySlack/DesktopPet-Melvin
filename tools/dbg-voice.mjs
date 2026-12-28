// 调试：直接派活动看模板到底有没有出声，以及 Audio 补丁是否挂上。
import WebSocket from 'ws';
const port = 9337;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const pet = list.find((t) => t.url.includes('/pet_window/'));
const ws = new WebSocket(pet.webSocketDebuggerUrl, { perMessageDeflate: false });
await new Promise((res) => ws.once('open', res));
let id = 0;
const pending = new Map();
ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => { const mid = ++id; ws.send(JSON.stringify({ id: mid, method, params })); return new Promise((r) => pending.set(mid, (m) => r(m.result ?? m.error))); };
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }))?.result?.value;

console.log('audio patched =', await ev('String(window.Audio).slice(0, 40)'));
console.log('voices before =', await ev('window.__voiceLog && window.__voiceLog.length'));
await ev(`window.dispatchEvent(new CustomEvent('melvin:activity', { detail: { stateId: 'happy', kind: 'ambient' } }))`);
await sleep(700);
console.log('voices after ambient happy =', await ev('window.__voiceLog && window.__voiceLog.length'), await ev('JSON.stringify(window.__voiceLog?.slice(-1))'));
console.log('muted attr =', JSON.stringify(await ev('document.documentElement.dataset.muted')));
console.log('state =', await ev(`document.getElementById('pet-container').dataset.state`));
// 动画组件自己点：用真实 DOM click 看状态与配音
await ev(`document.getElementById('pet-container').dispatchEvent(new PointerEvent('pointerdown', { clientX: 230, clientY: 300, bubbles: true }))`);
await ev(`document.getElementById('pet-container').dispatchEvent(new PointerEvent('pointerup', { clientX: 230, clientY: 300, bubbles: true }))`);
await ev(`document.getElementById('pet-container').dispatchEvent(new MouseEvent('click', { clientX: 230, clientY: 300, bubbles: true }))`);
await sleep(900);
console.log('after dom tap state =', await ev(`document.getElementById('pet-container').dataset.state`), 'voices =', await ev('window.__voiceLog && window.__voiceLog.length'));
ws.close();
