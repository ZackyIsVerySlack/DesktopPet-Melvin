// 验收「连续两次动画不能一样」：连戳，逐次记录 data-state，相邻相同即判失败。
import WebSocket from 'ws';

const list = await (await fetch('http://127.0.0.1:9360/json/list')).json();
const pet = list.find((t) => t.url.includes('pet_window'));
if (!pet) throw new Error('pet window not found');

const conn = await new Promise((resolve) => {
  const ws = new WebSocket(pet.webSocketDebuggerUrl, { maxPayload: 256 * 1024 * 1024 });
  let id = 0;
  const pending = new Map();
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    const hit = pending.get(msg.id);
    if (hit) {
      pending.delete(msg.id);
      hit(msg);
    }
  });
  ws.on('open', () =>
    resolve({
      ws,
      send: (method, params = {}) =>
        new Promise((res) => {
          const mid = ++id;
          pending.set(mid, res);
          ws.send(JSON.stringify({ id: mid, method, params }));
        }),
    }),
  );
});

const geom = await conn.send('Runtime.evaluate', {
  expression: 'JSON.stringify({x: window.screenX, y: window.screenY, w: outerWidth, h: outerHeight})',
  returnByValue: true,
});
const box = JSON.parse(geom.result.result.value);
const cx = Math.round(box.x + box.w / 2);
const cy = Math.round(box.y + box.h * 0.62);

const state = async () => {
  const r = await conn.send('Runtime.evaluate', {
    expression: 'document.querySelector("#pet").dataset.state',
    returnByValue: true,
  });
  return r.result.result.value;
};

const seq = [];
for (let i = 0; i < 12; i += 1) {
  await conn.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx - box.x, y: cy - box.y, button: 'left', clickCount: 1 });
  await conn.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx - box.x, y: cy - box.y, button: 'left', clickCount: 1 });
  await new Promise((r) => setTimeout(r, 180));
  seq.push(await state());
  await new Promise((r) => setTimeout(r, 220));
}

const repeats = seq.filter((id, i) => i > 0 && id === seq[i - 1]);
console.log('sequence:', seq.join(' -> '));
console.log('consecutive repeats:', repeats.length === 0 ? 'none' : repeats.join(','));
conn.ws.close();
