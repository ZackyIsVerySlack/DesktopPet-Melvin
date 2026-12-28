// 躺姿只有一版侧躺母图（一手托头、一手摊开、一腿弯一腿伸），6 帧全靠这张图做 1% 级起伏 + 1px 移位，
// 否则又会出现「一帧胖一帧瘦」那种身体不一致。
import sharp from 'sharp';
import { writeFileSync, mkdirSync } from 'node:fs';

const ROOT = 'src/assets/pet';
const STATE = 'bored';
const CANVAS = 768;
const TARGET_W = 720; // 横躺占满画布宽度，但两侧留一点，缩放时不至于被切
const FLOOR_Y = 724; // 和站立帧同一条脚底线：躺着也要贴在同一个地面高度
const TARGET_CX = CANVAS / 2;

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
  const scale = TARGET_W / sprite.width;
  const w = Math.round(sprite.width * scale);
  const h = Math.round(sprite.height * scale * scaleY);
  const body = await sharp(sprite.raw, { raw: { width: sprite.width, height: sprite.height, channels: 4 } })
    .resize(w, h, { fit: 'fill', kernel: 'lanczos3' })
    .png()
    .toBuffer();
  const left = Math.round(TARGET_CX - w / 2 + dx);
  const top = Math.round(FLOOR_Y - h);
  return sharp({ create: { width: CANVAS, height: CANVAS, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: body, left, top }])
    .png()
    .toBuffer();
}

const lying = await loadSprite('../work/lying-side.png');
console.log('lying bbox', lying.width, lying.height);

// 呼吸循环：胸腔微微起伏 → 回平。节奏 700ms/帧，8 秒一循环，够「躺着不想动」。
const plan = [
  { scaleY: 1, dx: 0 },
  { scaleY: 1.012, dx: 0 },
  { scaleY: 1.018, dx: 1 },
  { scaleY: 1.012, dx: 1 },
  { scaleY: 1.004, dx: 0 },
  { scaleY: 1, dx: -1 },
];

mkdirSync(`${ROOT}/${STATE}`, { recursive: true });
for (const [i, opts] of plan.entries()) {
  writeFileSync(`${ROOT}/${STATE}/bored-0${i + 1}.png`, await place(lying, opts));
}
console.log('wrote 6 bored frames, width', TARGET_W, 'floor y', FLOOR_Y);



