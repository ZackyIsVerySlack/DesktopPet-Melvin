// 站立/眨眼统一到同一具身体：母图与它的两版闭眼图都是同一条 bbox，按同尺度落到 768 画布上，
// 只用 1% 级的纵向呼吸 + 1px 横向微移制造活动感，避免再出现「一帧胖一帧瘦」。
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';

const ROOT = 'src/assets/pet';
const IDLE_TARGET_H = 636;
const CANVAS = 768;
const FEET_Y = 724;
const TARGET_CX = CANVAS / 2;

const isBg = (data, w, c, x, y) => {
  const i = (w * y + x) * c;
  return data[i + 3] < 25 || (data[i] > 244 && data[i + 1] > 244 && data[i + 2] > 244);
};

// 白底只从画布边缘灌进去清掉：直接从内部判白会把眼白、反光一起挖空。
function keyOutBackdrop(data, w, h, c) {
  const white = (x, y) => {
    const i = (w * y + x) * c;
    return data[i + 3] > 200 && data[i] >= 247 && data[i + 1] >= 247 && data[i + 2] >= 247;
  };
  const seen = new Uint8Array(w * h);
  const queue = [];
  for (let x = 0; x < w; x += 1) { queue.push([x, 0], [x, h - 1]); }
  for (let y = 0; y < h; y += 1) { queue.push([0, y], [w - 1, y]); }
  while (queue.length) {
    const [x, y] = queue.pop();
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const key = y * w + x;
    if (seen[key]) continue;
    if (!white(x, y)) continue;
    seen[key] = 1;
    // 半透明化而不是硬切：边缘留一档羽化，缩放后才不会有白边。
    const i = key * c;
    data[i + 3] = 0;
    queue.push([x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]);
  }
  return data;
}

async function loadSprite(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;
  keyOutBackdrop(data, w, h, c);
  let minX = w, maxX = -1, minY = h, maxY = -1;
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    if (!isBg(data, w, c, x, y)) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  // 白底转透明并裁到人物 bbox，之后所有帧都用同一套锚点摆放。
  const raw = Buffer.alloc((maxX - minX + 1) * (maxY - minY + 1) * 4);
  for (let y = minY; y <= maxY; y += 1) for (let x = minX; x <= maxX; x += 1) {
    const src = (w * y + x) * c;
    const dst = (((y - minY) * (maxX - minX + 1)) + (x - minX)) * 4;
    const alpha = data[src + 3];
    raw[dst] = data[src]; raw[dst + 1] = data[src + 1]; raw[dst + 2] = data[src + 2];
    raw[dst + 3] = alpha;
  }
  return { raw, width: maxX - minX + 1, height: maxY - minY + 1 };
}

async function place(sprite, { scaleY = 1, dx = 0 }) {
  const scale = IDLE_TARGET_H / sprite.height;
  const w = Math.round(sprite.width * scale);
  const h = Math.round(sprite.height * scale * scaleY);
  const body = await sharp(sprite.raw, { raw: { width: sprite.width, height: sprite.height, channels: 4 } })
    .resize(w, h, { fit: 'fill', kernel: 'lanczos3' })
    .png()
    .toBuffer();
  const left = Math.round(TARGET_CX - w / 2 + dx);
  const top = FEET_Y - h;
  return sharp({ create: { width: CANVAS, height: CANVAS, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: body, left, top }])
    .png()
    .toBuffer();
}

const open = await loadSprite('../work/mother.png');
const closedA = await loadSprite('../work/closedA.png');
const closedB = await loadSprite('../work/closedB.png');
console.log('open', open.width, open.height, '| closedA', closedA.width, closedA.height, '| closedB', closedB.width, closedB.height);

const idlePlan = [
  [open, { scaleY: 1, dx: 0 }],
  [open, { scaleY: 1.004, dx: 1 }],
  [open, { scaleY: 1.008, dx: 1 }],
  [open, { scaleY: 1.008, dx: 0 }],
  [open, { scaleY: 1.004, dx: -1 }],
  [open, { scaleY: 1, dx: -1 }],
];
const blinkPlan = [
  [closedA, { scaleY: 1.008, dx: 1 }],
  [closedB, { scaleY: 1.008, dx: 0 }],
  [closedA, { scaleY: 1.004, dx: -1 }],
  [closedB, { scaleY: 1, dx: 0 }],
];

for (const [i, [sprite, opts]] of idlePlan.entries()) {
  writeFileSync(`${ROOT}/idle/idle-0${i + 1}.png`, await place(sprite, opts));
}
for (const [i, [sprite, opts]] of blinkPlan.entries()) {
  writeFileSync(`${ROOT}/blink/blink-0${i + 1}.png`, await place(sprite, opts));
}
console.log('wrote 6 idle + 4 blink frames at', CANVAS, 'canvas, bbox height', IDLE_TARGET_H);
