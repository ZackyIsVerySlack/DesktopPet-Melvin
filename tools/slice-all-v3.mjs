// 一次性把新帧条落地并切片：下载 → anim-slice（逐帧归一）→ 输出 src/assets/pet。
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const STATES = [
  ['idle', 'https://aka.doubaocdn.com/s/9gHZMTx47B', 6],
  ['blink', 'https://aka.doubaocdn.com/s/PSVMRtaUcN', 4],
  ['run-right', 'https://aka.doubaocdn.com/s/VH4cms7DiE', 6],
  ['happy', 'https://aka.doubaocdn.com/s/BqQhRA7wDD', 6],
  ['waving', 'https://aka.doubaocdn.com/s/ji0O8fhQWM', 6],
  ['jumping', 'https://aka.doubaocdn.com/s/b9ErSShqmb', 6],
  ['failed', 'https://aka.doubaocdn.com/s/RSVG9yGjlU', 6],
  ['levelup', 'https://aka.doubaocdn.com/s/UcfwEr3Qsh', 6],
  ['notify', 'https://aka.doubaocdn.com/s/4CpdwMmXtc', 6],
  ['peek', 'https://aka.doubaocdn.com/s/UPebuWMGZk', 6],
  ['eat', 'https://aka.doubaocdn.com/s/Tx5ZYkK4DS', 6],
  ['lift', 'https://aka.doubaocdn.com/s/wvEvXNkSth', 6],
  ['dance', 'https://aka.doubaocdn.com/s/cVurFaCEcO', 6],
  ['taunt', 'https://aka.doubaocdn.com/s/XVNF26fEWn', 6],
  ['show-off', 'https://aka.doubaocdn.com/s/y6ClYxC5yj', 6],
  ['jail', 'https://aka.doubaocdn.com/s/h06WexXrdH', 6],
  ['beg', 'https://aka.doubaocdn.com/s/drPO6VItx4', 6],
];

mkdirSync('D:/CustomTools/MEL/work/anim-raw', { recursive: true });
for (const [state, url, count] of STATES) {
  const file = `D:/CustomTools/MEL/work/anim-raw/${state}-v3.png`;
  const res = await fetch(url);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  const out = execFileSync(
    'node',
    ['tools/anim-slice.mjs', '--strip', file, '--state', state, '--count', String(count), '--out', 'src/assets/pet'],
    { cwd: 'D:/CustomTools/MEL/melvin-diary', encoding: 'utf8' },
  );
  console.log(out.trim());
}
// 左跑由右跑整条翻转，保证「姿势和位移方向」永远一致。
execFileSync(
  'node',
  ['tools/anim-slice.mjs', '--strip', 'D:/CustomTools/MEL/work/anim-raw/run-right-v3.png', '--state', 'run-left', '--count', '6', '--flip', '--out', 'src/assets/pet'],
  { cwd: 'D:/CustomTools/MEL/melvin-diary', encoding: 'utf8' },
);
console.log('run-left: flipped');
