// 验收「敲窗口」：预览 knock 动画抓帧，顺便确认页面里 knock 台词池认到了 key。
import fs from 'node:fs';
import WebSocket from 'ws';

const list = await (await fetch('http://127.0.0.1:9360/json/list')).json();
const pet = list.find((t) => t.url.includes('pet_window'));
const dash = list.find((t) => t.url.includes('dashboard_window'));

const open = (target) =>
  new Promise((resolve) => {
    const ws = new WebSocket(target.webSocketDebuggerUrl, { maxPayload: 256 * 1024 * 1024 });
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

const dashConn = await open(dash);
const call = await dashConn.send('Runtime.evaluate', {
  expression: "window.petAPI.preview.play('knock').then(() => 'ok').catch(e => 'err:' + e.message)",
  awaitPromise: true,
  returnByValue: true,
});
console.log('preview call:', JSON.stringify(call.result?.result?.value ?? call.result));

const petConn = await open(pet);
const stateCall = await petConn.send('Runtime.evaluate', {
  expression: "document.querySelector('#pet-container').dataset.state",
  returnByValue: true,
});
console.log('state during knock:', stateCall.result?.result?.value);

for (const [delay, name] of [[300, 'a'], [500, 'b']]) {
  await new Promise((r) => setTimeout(r, delay));
  const shot = await petConn.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`D:/CustomTools/MEL/work/v277-knock-${name}.png`, Buffer.from(shot.result.data, 'base64'));
}
dashConn.ws.close();
petConn.ws.close();
