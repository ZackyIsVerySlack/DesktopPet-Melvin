// 被人拎着领口悬空：体型仍按「黑背心横向宽度」对齐，但整只人物要离地一段，
// 否则脚踩在地面线上看着还是站着，只有脚底留出空隙才读得出「被提起来」。
// 另外加轻微左右摆动和上下浮动，6 帧循环才不像一张静止图。
import sharp from 'sharp';
import { writeFileSync, mkdirSync } from 'node:fs';

const ROOT = 'src/assets/pet';
const CANVAS = 768;
const GROUND_Y = 724;
const LIFT_PX = 74;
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
  // 两腿之间这种被身体围住的空白，从边缘泛洪进不去，只能单独认出来再抠：
  // 按「近乎纯白」找连通块，只清掉面积大的（裤裆缝），头发上的小白点留着不动。
  const pale = (x, y) => {
    const i = (w * y + x) * c;
    return data[i + 3] > 200 && data[i] >= 242 && data[i + 1] >= 242 && data[i + 2] >= 242;
  };
  const mark = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    if (mark[y * w + x] || !pale(x, y)) continue;
    const stack = [[x, y]];
    const members = [];
    mark[y * w + x] = 1;
    while (stack.length) {
      const [cx, cy] = stack.pop();
      members.push(cy * w + cx);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const key = ny * w + nx;
        if (mark[key] || !pale(nx, ny)) continue;
        mark[key] = 1;
        stack.push([nx, ny]);
      }
    }
    if (members.length > 1500) for (const key of members) data[key * c + 3] = 0;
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

// 摆动以「被拎住的领口」为轴心：轴心取头顶往下 8%，绕这一点转，脚才晃得出来。
// 六帧互不相同才有「晃」的感觉：两帧完全一样会被素材门禁判成假动画。
const plan = [
  { rotate: 0.2, bob: 0 },
  { rotate: -1.2, bob: 4 },
  { rotate: -2.2, bob: 7 },
  { rotate: -0.4, bob: 2 },
  { rotate: 1.2, bob: 4 },
  { rotate: 2.2, bob: 7 },
];

const id = process.argv[2] ?? 'held';
const source = process.argv[3] ?? `../work/pose/${id}.png`;
const standing = await loadSprite('D:/CustomTools/MEL/work/mother.png');
const sprite = await loadSprite(source);
const standingTorso = torsoWidth(standing) * STANDING_SCALE;
const torso = torsoWidth(sprite);
// 悬空时他离镜头略远一点，缩 0.98 免得对比待机时显得头偏大。
const scale = (standingTorso / torso) * 0.98;
const w = Math.round(sprite.width * scale);
const h = Math.round(sprite.height * scale);
const body = await sharp(sprite.raw, { raw: { width: sprite.width, height: sprite.height, channels: 4 } })
  .resize(w, h, { fit: 'fill', kernel: 'lanczos3' })
  .png()
  .toBuffer();

mkdirSync(`${ROOT}/${id}`, { recursive: true });
for (const [i, opts] of plan.entries()) {
  const rotated = await sharp(body)
    .rotate(opts.rotate, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer({ resolveWithObject: true });
  // 先按算式摆一次，再按「实际不透明范围」对齐：旋转会改变外框，
  // 只按外框高度摆会让脚底的落点每帧飘几像素，素材门禁的 anchor 检查就会判漂移。
  const compose = async (left, top) => sharp({
    create: { width: CANVAS, height: CANVAS, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: rotated.data, left, top }])
    .png()
    .toBuffer();
  let left = Math.round(CX - rotated.info.width / 2);
  let top = GROUND_Y - LIFT_PX - rotated.info.height + opts.bob;
  const probe = await sharp(await compose(left, top)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let minX = CANVAS, maxX = -1, maxY = -1;
  for (let y = 0; y < CANVAS; y += 1) for (let x = 0; x < CANVAS; x += 1) {
    if (probe.data[(y * CANVAS + x) * 4 + 3] < 25) continue;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  left += Math.round(CX - (minX + maxX) / 2);
  top += GROUND_Y - LIFT_PX - maxY;
  writeFileSync(`${ROOT}/${id}/${id}-0${i + 1}.png`, await compose(left, top));
}
console.log(id, 'torso', torso, 'standingTorso', Math.round(standingTorso), 'scale', scale.toFixed(4),
  'sprite', sprite.width, 'x', sprite.height, '->', w, 'x', h, 'lift', LIFT_PX);
