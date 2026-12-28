// 走真实路径验证开关：小屋点 toggle → 主进程 → 桌宠 dataset.muted 生效，动作与配音都停。
import WebSocket from 'ws';
const port = 9339;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
async function attach(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((res) => ws.once('open', res));
  let id = 0; const pending = new Map();
  ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  const send = (method, params = {}) => { const mid = ++id; ws.send(JSON.stringify({ id: mid, method, params })); return new Promise((r) => pending.set(mid, (m) => r(m.result ?? m.error))); };
  const evaluate = async (expression) => {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res?.exceptionDetails) return 'ERR ' + String(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text).slice(0, 160);
    return res?.result?.value;
  };
  return { ws, send, evaluate };
}
const p = await attach(list.find((t) => t.url.includes('/pet_window/')));
const d = await attach(list.find((t) => t.url.includes('/dashboard_window/')));
await sleep(600);
console.log('muted before =', JSON.stringify(await p.evaluate('document.documentElement.dataset.muted')));

// 第 11 行是「嘲讽」，点它的开关关掉。
await d.evaluate(`document.querySelectorAll('.action-item')[10].querySelector('.toggle').click()`);
await sleep(1000);
console.log('settings now =', JSON.stringify((await d.evaluate('window.petAPI.settings.get()')).mutedActions));
console.log('muted after toggle =', JSON.stringify(await p.evaluate('document.documentElement.dataset.muted')));
await p.evaluate('window.__voice.length = 0');
const st0 = await p.evaluate(`document.getElementById('pet-container').dataset.state`);
await p.evaluate(`window.dispatchEvent(new CustomEvent('melvin:activity', { detail: { stateId: 'taunt', kind: 'preview' } }))`);
await sleep(1000);
console.log('muted dispatch → voices =', await p.evaluate('window.__voice.length'), '| state before/after =', st0, '/', await p.evaluate(`document.getElementById('pet-container').dataset.state`));

// 小屋的演示按钮也不能播。
await d.evaluate(`document.querySelectorAll('.action-item')[10].querySelector('.action-demo').click()`);
await sleep(1200);
console.log('muted demo → voices =', await p.evaluate('window.__voice.length'));

// 开回来：应当恢复。
await d.evaluate(`document.querySelectorAll('.action-item')[10].querySelector('.toggle').click()`);
await sleep(1000);
console.log('muted restored =', JSON.stringify(await p.evaluate('document.documentElement.dataset.muted')));
await p.evaluate('window.__voice.length = 0');
await d.evaluate(`document.querySelectorAll('.action-item')[10].querySelector('.action-demo').click()`);
await sleep(1400);
console.log('unmuted demo → voices =', await p.evaluate('window.__voice.length'), '| state =', await p.evaluate(`document.getElementById('pet-container').dataset.state`));
d.ws.close(); p.ws.close();
