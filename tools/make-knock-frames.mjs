// 敲门是「拳收回胸前 ↔ 拳敲出去」两姿态交替，单张母图靠位移造不出这个动作，只能用两张母图。
// 两张母图必须共用同一体型基准：都按「黑背心横向宽度」归一到站立体型，否则换帧时人会忽大忽小。
import sharp from 'sharp';
import { writeFileSync, mkdirSync } from 'node:fs';

const ROOT = 'src/assets/pet';
const CANVAS = 768;
const FEET_Y = 724;
const CX = CANVAS / 2;
const STANDING_SCALE = 636 / 1381;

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
    if (seen[key] || !white(x, y)) continue;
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
    raw[dst] = data[src]; raw[dst + 1] = data[src + 1]; raw[dst + 2] = data[src + 2]; raw[dst + 3] = data[src + 3];
  }
  return { raw, width: bw, height: bh };
}

function torsoWidth({ raw, width, height }) {
  let best = 0;
  for (let y = 0; y < height; y += 1) {
    let run = 0;
    let longest = 0;
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const dark = raw[i + 3] > 160 && raw[i] < 70 && raw[i + 1] < 70 && raw[i + 2] < 75;
      run = dark ? run + 1 : 0;
      if (run > longest) longest = run;
    }
    if (longest > best) best = longest;
  }
  return best;
}

async function place(sprite, scale, { scaleY = 1, dx = 0 }) {
  const w = Math.round(sprite.width * scale);
  const h = Math.round(sprite.height * scale * scaleY);
  const body = await sharp(sprite.raw, { raw: { width: sprite.width, height: sprite.height, channels: 4 } })
    .resize(w, h, { fit: 'fill', kernel: 'lanczos3' })
    .png()
    .toBuffer();
  const left = Math.round(CX - w / 2 + dx);
  const top = FEET_Y - h;
  return sharp({ create: { width: CANVAS, height: CANVAS, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: body, left, top }])
    .png()
    .toBuffer();
}

const id = process.argv[2] ?? 'knock';
const dir = 'D:/CustomTools/MEL/work/pose';
const standing = await loadSprite('D:/CustomTools/MEL/work/mother.png');
const a = await loadSprite(`${dir}/knock-a.png`);
const b = await loadSprite(`${dir}/knock-b.png`);
const standingTorso = torsoWidth(standing) * STANDING_SCALE;
const scaleA = standingTorso / torsoWidth(a);
const scaleB = standingTorso / torsoWidth(b);

// 收拳三帧、出拳三帧交替：只给位移和小幅纵向挤压，读起来才是连续敲门。
const plan = [
  { sprite: a, scaleY: 1, dx: 0 },
  { sprite: b, scaleY: 1.004, dx: 3 },
  { sprite: a, scaleY: 1.006, dx: 1 },
  { sprite: b, scaleY: 1.008, dx: 4 },
  { sprite: a, scaleY: 1.004, dx: 0 },
  { sprite: b, scaleY: 1, dx: 2 },
];

mkdirSync(`${ROOT}/${id}`, { recursive: true });
for (const [i, item] of plan.entries()) {
  const scale = item.sprite === a ? scaleA : scaleB;
  writeFileSync(`${ROOT}/${id}/${id}-0${i + 1}.png`, await place(item.sprite, scale, item));
}
console.log(id, 'scaleA', scaleA.toFixed(4), 'scaleB', scaleB.toFixed(4),
  'boxA', a.width, 'x', a.height, 'boxB', b.width, 'x', b.height);
