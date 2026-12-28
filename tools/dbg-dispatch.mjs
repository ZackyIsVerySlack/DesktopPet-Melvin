import WebSocket from 'ws';
const port = 9338;
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const pet = list.find((t) => t.url.includes('/pet_window/'));
const ws = new WebSocket(pet.webSocketDebuggerUrl, { perMessageDeflate: false });
await new Promise((r) => ws.once('open', r));
let id = 0;
const pending = new Map();
ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => { const mid = ++id; ws.send(JSON.stringify({ id: mid, method, params })); return new Promise((r) => pending.set(mid, (m) => r(m.result ?? m.error))); };
const ev = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (res?.exceptionDetails) return 'ERR ' + res.exceptionDetails.text + ' ' + String(res.exceptionDetails.exception?.description ?? '').slice(0, 300);
  return res?.result?.value;
};

console.log('patch =', await ev(`(() => {
  window.__p = [];
  const OA = window.Audio;
  window.Audio = function (src) { const a = new OA(src); const play = a.play.bind(a); a.play = () => { window.__p.push('play'); return play(); }; return a; };
  return true;
})()`));
console.log('dispatch =', await ev(`window.dispatchEvent(new CustomEvent('melvin:activity', { detail: { stateId: 'happy', kind: 'ambient' } }))`));
await new Promise((r) => setTimeout(r, 900));
console.log('plays =', await ev('window.__p.length'));
console.log('svg test =', await ev(`(() => { const a = new Audio(); return a.canPlayType('audio/wav') || 'no-wav'; })()`));
ws.close();
