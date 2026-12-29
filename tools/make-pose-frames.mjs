// 躺姿/坐姿不能套「按外框高度缩放」那一套：姿势一横过来，按高度算就把人物缩成小人。
// 改用「黑背心的横向宽度」当体型基准——同一件衣服，站着躺着宽度都不变，这才是可比的尺度。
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

/** 黑背心的最大横向连通宽度：同一件衣服，不管什么姿势，这个值只随体型变。 */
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

const plan = [
  { scaleY: 1, dx: 0 },
  { scaleY: 1.006, dx: 1 },
  { scaleY: 1.012, dx: 1 },
  { scaleY: 1.012, dx: 0 },
  { scaleY: 1.006, dx: -1 },
  { scaleY: 1, dx: -1 },
];

const id = process.argv[2] ?? 'fell';
const source = process.argv[3] ?? `../work/pose/${id}.png`;
const standing = await loadSprite('D:/CustomTools/MEL/work/mother.png');
const sprite = await loadSprite(source);
const standingTorso = torsoWidth(standing) * STANDING_SCALE;
const torso = torsoWidth(sprite);
// 用「背心宽度」而不是外框高度对齐体型；0.98 让躺着的他比站着时略小一点，符合透视。
const scale = (standingTorso / torso) * 0.98;
mkdirSync(`${ROOT}/${id}`, { recursive: true });
for (const [i, opts] of plan.entries()) {
  writeFileSync(`${ROOT}/${id}/${id}-0${i + 1}.png`, await place(sprite, scale, opts));
}
console.log(id, 'torso', torso, 'standingTorso', Math.round(standingTorso), 'scale', scale.toFixed(4),
  'box', sprite.width, 'x', sprite.height, '->', Math.round(sprite.width * scale), 'x', Math.round(sprite.height * scale));

