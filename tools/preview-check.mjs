// 验收「抱臂摇头」是否真的带着 motto 那句说教：从 CDP 触发预览并连抓桌宠截图。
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
  expression: "window.petAPI.preview.play('taunt4').then(() => 'ok').catch(e => 'err:' + e.message)",
  awaitPromise: true,
  returnByValue: true,
});
console.log('preview call:', JSON.stringify(call.result?.result?.value ?? call.result));

const petConn = await open(pet);
for (const [delay, name] of [[400, 'a'], [1600, 'b']]) {
  await new Promise((r) => setTimeout(r, delay));
  const shot = await petConn.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`D:/CustomTools/MEL/work/v272-motto-${name}.png`, Buffer.from(shot.result.data, 'base64'));
}
dashConn.ws.close();
petConn.ws.close();
