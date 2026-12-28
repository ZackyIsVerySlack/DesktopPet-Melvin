// 把生成器给的「横排 8 姿态」帧条切成干净单帧：抠白底 → 连通域找每个角色 → 统一高度、脚底对齐到画布。
// 为什么不用等分：模型排布不均，等分会把邻居的胳膊切进来。
import sharp from 'sharp';
import { mkdirSync, readdirSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = { canvas: 768, fillHeight: 636, baselinePad: 44, count: 8 };
let mode = 'render'; let metricsIn; let metricsOut; let flip = false;
let strip; let state; let outRoot = 'D:/CustomTools/MEL/melvin-diary/src/assets/pet';
for (let i = 0; i < args.length; i += 1) {
  const key = args[i].replace(/^--/, '');
  if (key === 'flip') { flip = true; continue; }
  const value = args[i + 1]; i += 1;
  if (key === 'strip') strip = value;
  else if (key === 'state') state = value;
  else if (key === 'out') outRoot = value;
  else if (key === 'mode') mode = value;
  else if (key === 'metricsIn') metricsIn = value;
  else if (key === 'metricsOut') metricsOut = value;
  else if (key in opt) opt[key] = Number(value);
}
if (!strip || !state) throw new Error('need --strip and --state');

// 反方向不重新出图：整条横排翻转相当于逐帧镜像，左右跑才不会出现「姿势和位移对不上」。
const prepared = flip ? sharp(strip).flop().png().toBuffer({ resolveWithObject: false }) : strip;
const { data, info } = await sharp(await prepared).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: w, height: h } = info;
const idx = (x, y) => (y * w + x) * 4;
const [br, bg_, bb] = [data[idx(2, 2)], data[idx(2, 2) + 1], data[idx(2, 2) + 2]];

const ink = new Uint8Array(w * h);
const inkAt = (x, y) => ink[y * w + x];
for (let y = 0; y < h; y += 1) {
  for (let x = 0; x < w; x += 1) {
    const o = idx(x, y);
    const d = Math.abs(data[o] - br) + Math.abs(data[o + 1] - bg_) + Math.abs(data[o + 2] - bb);
    const maxCh = Math.max(data[o], data[o + 1], data[o + 2]);
    const minCh = Math.min(data[o], data[o + 1], data[o + 2]);
    const neutral = maxCh - minCh < 14;
    // 模型爱在脚底补一层浅灰投影：颜色中性又亮，按卡通线稿不该算角色，留着会变成一条灰带。
    const shadow = neutral && (data[o] + data[o + 1] + data[o + 2]) / 3 > 175;
    ink[y * w + x] = !shadow && d > 88 ? 1 : 0;
  }
}

// 边框漫水：与边缘连通的浅色才算背景，眼睛里的高光不会被挖空。
const bgMask = new Uint8Array(w * h);
const stack = [];
for (let x = 0; x < w; x += 1) { stack.push(x, (h - 1) * w + x); }
for (let y = 0; y < h; y += 1) { stack.push(y * w, y * w + w - 1); }
while (stack.length) {
  const i = stack.pop();
  if (bgMask[i] || ink[i]) continue;
  bgMask[i] = 1;
  const x = i % w; const y = (i - x) / w;
  if (x > 0) stack.push(i - 1);
  if (x < w - 1) stack.push(i + 1);
  if (y > 0) stack.push(i - w);
  if (y < h - 1) stack.push(i + w);
}

const label = new Int32Array(w * h);
const blobs = [];
let id = 0;
const queue = [];
for (let i = 0; i < w * h; i += 1) {
  if (bgMask[i] || label[i]) continue;
  id += 1;
  let minX = w; let maxX = -1; let minY = h; let maxY = -1;
  queue.push(i); label[i] = id;
  while (queue.length) {
    const j = queue.pop();
    const x = j % w; const y = (j - x) / w;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const nx = x + dx; const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const k = ny * w + nx;
        if (bgMask[k] || label[k]) continue;
        label[k] = id; queue.push(k);
      }
    }
  }
  // 模型偶尔会在旁边画弧线、竖线之类的墙/挥动痕迹，细长的小块直接当背景清掉，
  // 否则它们会被算进包围盒，把角色缩得忽大忽小。
  if ((maxX - minX) < 10 || (maxX - minX) * (maxY - minY) < 900) {
    for (let y = minY; y <= maxY; y += 1) for (let x = minX; x <= maxX; x += 1) if (label[y * w + x] === id) bgMask[y * w + x] = 1;
    continue;
  }
  if (maxX - minX > 24 && maxY - minY > 40) blobs.push({ minX, minY, maxX, maxY, id });
}
// 姿态挨太近时连通域会粘成一整块，这时退回「找空白最少的竖线切」，比等分不容易切到胳膊。
if (blobs.length !== opt.count) {
  const cuts = [0];
  for (let k = 1; k < opt.count; k += 1) {
    const ideal = Math.round((k * w) / opt.count);
    const span = Math.round(w / opt.count / 6);
    let best = ideal; let bestInk = Infinity;
    for (let x = Math.max(cuts[cuts.length - 1] + 8, ideal - span); x <= Math.min(w - 8, ideal + span); x += 1) {
      let ink = 0;
      for (let y = 0; y < h; y += 1) ink += inkAt(x, y);
      if (ink < bestInk) { bestInk = ink; best = x; }
    }
    cuts.push(best);
  }
  cuts.push(w);
  blobs.length = 0;
  for (let k = 0; k < opt.count; k += 1) {
    let minX = w; let maxX = -1; let minY = h; let maxY = -1;
    for (let y = 0; y < h; y += 1) {
      for (let x = cuts[k]; x < cuts[k + 1]; x += 1) {
        if (!bgMask[y * w + x]) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX > minX) blobs.push({ minX, minY, maxX, maxY, id: -1, x0: cuts[k], x1: cuts[k + 1] });
  }
}
blobs.sort((a, b) => a.minX - b.minX);

if (mode === 'measure') {
  writeFileSync(metricsOut, JSON.stringify({ state, frames: blobs.map((b) => ({ cw: b.maxX - b.minX + 1, ch: b.maxY - b.minY + 1 })) }));
  console.log(`${state}: ${blobs.length} 帧已量尺`);
  process.exit(0);
}

const outDir = join(outRoot, state);
mkdirSync(outDir, { recursive: true });
if (existsSync(outDir)) for (const f of readdirSync(outDir)) if (f.endsWith('.png')) rmSync(join(outDir, f));

const canvas = opt.canvas;
// 同一条帧条里模型每帧画的角色大小会差 5-10%，只按全局比例缩放会表现为「一帧胖一帧瘦」
// 以及跑步时人物一跳一跳。改成逐帧按自身高度归一，再按各自脚底在帧条里的高低保留垂直位移，
// 站立和跑步才稳，跳跃的腾空高度也还在。
const bottoms = blobs.map((b) => b.maxY).sort((a, b) => a - b);
const medianBottom = bottoms[Math.floor(bottoms.length / 2)] ?? 0;
let index = 0;
for (const blob of blobs) {
  const cw = blob.maxX - blob.minX + 1;
  const ch = blob.maxY - blob.minY + 1;
  const cell = Buffer.alloc(cw * ch * 4);
  for (let y = 0; y < ch; y += 1) {
    for (let x = 0; x < cw; x += 1) {
      const si = (blob.minY + y) * w + (blob.minX + x);
      if (blob.id === -1 && ((blob.minX + x) < blob.x0 || (blob.minX + x) >= blob.x1)) continue;
      if (blob.id === -1 ? bgMask[si] : label[si] !== blob.id) continue;
      const so = si * 4;
      const co = (y * cw + x) * 4;
      cell[co] = data[so]; cell[co + 1] = data[so + 1]; cell[co + 2] = data[so + 2]; cell[co + 3] = 255;
    }
  }
  const scale = Math.min(opt.fillHeight / ch, (canvas * 0.94) / cw);
  const dw = Math.round(cw * scale);
  const dh = Math.round(ch * scale);
  // 垂直位移要夹住：脚本来就在基线附近的帧不能被推到画布外沿，否则脚趾被切掉。
  const lift = Math.min(
    Math.max(Math.round((medianBottom - blob.maxY) * scale), 2 - opt.baselinePad),
    opt.baselinePad,
  );
  const resized = await sharp(cell, { raw: { width: cw, height: ch, channels: 4 } })
    .resize(dw, dh, { kernel: 'lanczos3' })
    .png().toBuffer();
  index += 1;
  await sharp({ create: { width: canvas, height: canvas, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: resized, left: Math.round((canvas - dw) / 2), top: canvas - opt.baselinePad - dh - lift }])
    .png({ compressionLevel: 9 })
    .toFile(join(outDir, `${state}-${String(index).padStart(2, '0')}.png`));
}
console.log(`${state}: ${index} 帧 -> ${outDir}`);



