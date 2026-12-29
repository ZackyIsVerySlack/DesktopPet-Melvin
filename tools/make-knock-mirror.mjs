// 站在窗口右边就得朝左敲：渲染层没有镜像能力，只能把同一套帧水平翻转成第二组状态。
import sharp from 'sharp';
import { writeFileSync, mkdirSync } from 'node:fs';

const ROOT = 'src/assets/pet';
for (const id of ['knock-left']) {
  const source = 'knock';
  mkdirSync(`${ROOT}/${id}`, { recursive: true });
  for (let i = 1; i <= 6; i += 1) {
    const pad = String(i).padStart(2, '0');
    writeFileSync(`${ROOT}/${id}/${id}-${pad}.png`,
      await sharp(`${ROOT}/${source}/${source}-${pad}.png`).flop().png().toBuffer());
  }
  console.log(id, '6 frames from', source);
}
