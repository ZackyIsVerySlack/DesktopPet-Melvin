// 验收 2.7.4 两件事：连戳不出现相邻同一状态；按住两秒才进 held，短按仍是戳。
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

const geom = JSON.parse(
  (
    await conn.send('Runtime.evaluate', {
      expression: 'JSON.stringify({x: window.screenX, y: window.screenY, w: outerWidth, h: outerHeight})',
      returnByValue: true,
    })
  ).result.result.value,
);
const px = Math.round(geom.w / 2);
const py = Math.round(geom.h * 0.62);

const state = async () =>
  (
    await conn.send('Runtime.evaluate', {
      expression: 'document.querySelector("#pet-container").dataset.state',
      returnByValue: true,
    })
  ).result.result.value;

const press = (type) =>
  conn.send('Input.dispatchMouseEvent', { type, x: px, y: py, button: 'left', clickCount: 1 });

// 1) 连戳 12 次，相邻不能同一个状态。
const seq = [];
for (let i = 0; i < 12; i += 1) {
  await press('mousePressed');
  await press('mouseReleased');
  await new Promise((r) => setTimeout(r, 180));
  seq.push(await state());
  await new Promise((r) => setTimeout(r, 220));
}
const repeats = seq.filter((id, i) => i > 0 && id === seq[i - 1]);
console.log('tap sequence:', seq.join(' -> '));
console.log('consecutive repeats:', repeats.length === 0 ? 'none' : repeats.join(','));

// 2) 短按（0.4s）不该演 held；按住 2.4s 必须演 held。
await new Promise((r) => setTimeout(r, 8000));
await press('mousePressed');
await new Promise((r) => setTimeout(r, 400));
const shortPress = await state();
await press('mouseReleased');
await new Promise((r) => setTimeout(r, 400));

await new Promise((r) => setTimeout(r, 8000));
await press('mousePressed');
await new Promise((r) => setTimeout(r, 1000));
const at1s = await state();
await new Promise((r) => setTimeout(r, 1400));
const at2s4 = await state();
await press('mouseReleased');
await new Promise((r) => setTimeout(r, 700));
const afterRelease = await state();

console.log('hold 0.4s state:', shortPress);
console.log('hold 1.0s state:', at1s);
console.log('hold 2.4s state:', at2s4);
console.log('after release state:', afterRelease);
conn.ws.close();
