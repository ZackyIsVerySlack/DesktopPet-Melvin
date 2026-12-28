// 新帧条是 6 帧（眨眼 4 帧），把 pet-spec 的 frames 与 frameDurationMs 对齐到磁盘实际帧，避免引到不存在的图。
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const SPEC = 'D:/CustomTools/MEL/melvin-diary/pet-spec.json';
const spec = JSON.parse(readFileSync(SPEC, 'utf8'));

// 每状态一圈播多久：跑步要快、吃东西要慢，按动作节奏给。
const CYCLE_MS = {
  idle: 4200, blink: 360, 'run-right': 600, 'run-left': 600, happy: 720, waving: 840,
  jumping: 600, failed: 780, levelup: 660, notify: 720, peek: 780, eat: 1800,
  lift: 1800, dance: 1500, taunt: 1800, 'show-off': 1200, jail: 1500, beg: 1500,
};

for (const state of spec.states) {
  const dir = `D:/CustomTools/MEL/melvin-diary/src/assets/pet/${state.id}`;
  const files = readdirSync(dir).filter((f) => f.endsWith('.png')).sort();
  state.frames = files.map((f) => `${state.id}/${f}`);
  const cycle = CYCLE_MS[state.id] ?? state.frames.length * 150;
  state.frameDurationMs = Math.round(cycle / files.length);
}
spec.version = '2.2.0';
writeFileSync(SPEC, `${JSON.stringify(spec, null, 2)}\n`);
console.log(spec.states.map((s) => `${s.id}:${s.frames.length}x${s.frameDurationMs}`).join(' '));
