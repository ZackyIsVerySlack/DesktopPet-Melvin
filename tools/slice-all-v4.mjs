// v4 整批：新发型、无项链、手缩短，18 状态全部由同一张母图派生。
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const STATES = [
  ['idle', 'https://aka.doubaocdn.com/s/2xcZg7m11Y', 6],
  ['blink', 'https://aka.doubaocdn.com/s/1S61HuiQiH', 4],
  ['run-right', 'https://aka.doubaocdn.com/s/L0KxNaVjTd', 6],
  ['happy', 'https://aka.doubaocdn.com/s/zkimeBRaVe', 6],
  ['waving', 'https://aka.doubaocdn.com/s/rZ5WZi5JKU', 6],
  ['jumping', 'https://aka.doubaocdn.com/s/j2KJAGgFlw', 6],
  ['failed', 'https://aka.doubaocdn.com/s/RUUKnOjLVz', 6],
  ['levelup', 'https://aka.doubaocdn.com/s/FuGfZ8Us2g', 6],
  ['notify', 'https://aka.doubaocdn.com/s/7TxWI8GOL0', 6],
  ['peek', 'https://aka.doubaocdn.com/s/cc3PvRG2Vd', 6],
  ['eat', 'https://aka.doubaocdn.com/s/GTx6Y0NpqV', 6],
  ['lift', 'https://aka.doubaocdn.com/s/1HeqQ7cm8O', 6],
  ['dance', 'https://aka.doubaocdn.com/s/1Lip2kMCzj', 6],
  ['taunt', 'https://aka.doubaocdn.com/s/HgR7KKeKE6', 6],
  ['show-off', 'https://aka.doubaocdn.com/s/DwQKHbS4JG', 6],
  ['jail', 'https://aka.doubaocdn.com/s/Rd4Ut6GiWJ', 6],
  ['beg', 'https://aka.doubaocdn.com/s/IruhUq31DQ', 6],
];

mkdirSync('D:/CustomTools/MEL/work/anim-raw', { recursive: true });
for (const [state, url, count] of STATES) {
  const file = `D:/CustomTools/MEL/work/anim-raw/${state}-v4.png`;
  const res = await fetch(url);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  const out = execFileSync(
    'node',
    ['tools/anim-slice.mjs', '--strip', file, '--state', state, '--count', String(count), '--out', 'src/assets/pet'],
    { cwd: 'D:/CustomTools/MEL/melvin-diary', encoding: 'utf8' },
  );
  console.log(out.trim());
}
execFileSync(
  'node',
  ['tools/anim-slice.mjs', '--strip', 'D:/CustomTools/MEL/work/anim-raw/run-right-v4.png', '--state', 'run-left', '--count', '6', '--flip', '--out', 'src/assets/pet'],
  { cwd: 'D:/CustomTools/MEL/melvin-diary', encoding: 'utf8' },
);
console.log('run-left: flipped');
