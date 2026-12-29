// 每个新姿势只有一张母图，6 帧靠同一张图做 1% 级起伏 + 1px 移位：
// 缩放系数取站立母图那一个（636/1381），全状态共用同一个身体像素大小，避免再出现「一帧胖一帧瘦」。
import sharp from 'sharp';
import { writeFileSync, mkdirSync } from 'node:fs';

const ROOT = 'src/assets/pet';
const CANVAS = 768;
const FEET_Y = 724;
const TARGET_CX = CANVAS / 2;
// 站立母图在 1536 画布上是 1381px 高，按 636 落画布 => 这个系数固定下来给所有姿势共用。
const SCALE = 636 / 1381;

const isBg = (data, w, c, x, y) => {
  const i = (w * y + x) * c;
  return data[i + 3] < 25 || (data[i] > 244 && data[i + 1] > 244 && data[i + 2] > 244);
};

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
    data[key * c + 3] = 0;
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
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const raw = Buffer.alloc(bw * bh * 4);
  for (let y = minY; y <= maxY; y += 1) for (let x = minX; x <= maxX; x += 1) {
    const src = (w * y + x) * c;
    const dst = ((y - minY) * bw + (x - minX)) * 4;
    raw[dst] = data[src]; raw[dst + 1] = data[src + 1]; raw[dst + 2] = data[src + 2];
    raw[dst + 3] = data[src + 3];
  }
  return { raw, width: bw, height: bh };
}

async function place(sprite, { scaleY = 1, dx = 0 }) {
  const w = Math.round(sprite.width * SCALE);
  const h = Math.round(sprite.height * SCALE * scaleY);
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

// 慢呼吸：同一张母图只做纵向 1% 起伏 + 横移 1px，动作幅度小，但每句台词都有自己那张图。
const plan = [
  { scaleY: 1, dx: 0 },
  { scaleY: 1.006, dx: 1 },
  { scaleY: 1.012, dx: 1 },
  { scaleY: 1.012, dx: 0 },
  { scaleY: 1.006, dx: -1 },
  { scaleY: 1, dx: -1 },
];

const states = process.argv.slice(2);
if (!states.length) throw new Error('usage: node tools/make-action-frames.mjs happy2 happy3 ...');
for (const id of states) {
  const sprite = await loadSprite(`../work/pose/${id}.png`);
  mkdirSync(`${ROOT}/${id}`, { recursive: true });
  for (const [i, opts] of plan.entries()) {
    writeFileSync(`${ROOT}/${id}/${id}-0${i + 1}.png`, await place(sprite, opts));
  }
  console.log(id, 'bbox', sprite.width, 'x', sprite.height, '-> scaled', Math.round(sprite.width * SCALE), 'x', Math.round(sprite.height * SCALE));
}
