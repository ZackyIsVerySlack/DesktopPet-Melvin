import type { StatKey } from '../shared/cultivation';
import { pick, t } from '../shared/i18n';

export interface GameResult {
  win: boolean;
  score: number;
}

export interface GameCallbacks {
  onTick(progress: number, hud: string): void;
  onEnd(result: GameResult): void;
}

export interface GameHandle {
  destroy(): void;
}

/** 小贩中心飞过来的加料，叻沙和椰浆饭是 Melvin 的死穴，打掉一份算两份。 */
const JUNK: { emoji: string; name: string; nameEn: string; points: number }[] = [
  { emoji: '🍜', name: '叻沙（他的命）', nameEn: 'Laksa (his life)', points: 2 },
  { emoji: '🍛', name: '椰浆饭', nameEn: 'Nasi lemak', points: 1 },
  { emoji: '🍢', name: '沙爹串', nameEn: 'Satay sticks', points: 1 },
  { emoji: '🧋', name: ' Teh 冰', nameEn: 'Iced teh', points: 1 },
  { emoji: '🍤', name: '虾饼', nameEn: 'Prawn cracker', points: 1 },
  { emoji: '🥘', name: '咖喱鱼头', nameEn: 'Fish head curry', points: 1 },
  { emoji: '🍚', name: '鸡饭', nameEn: 'Chicken rice', points: 1 },
  { emoji: '🍦', name: '榴莲冰淇淋', nameEn: 'Durian ice cream', points: 1 },
];
const HEALTHY = ['🥬', '🍎', '🥒'];

function randomOf(list: string[]): string {
  return list[Math.floor(Math.random() * list.length)] ?? list[0]!;
}

function makeEl(tag: string, className: string, text?: string): HTMLElement {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

/** 食力：拿托盘把飞过来的加料打下去，别让 Melvin 吃到；青菜反而不能打。 */
function startWhack(difficulty: number, body: HTMLElement, callbacks: GameCallbacks): GameHandle {
  const TOTAL_MS = 28000;
  const target = 7 + difficulty * 2;
  const spawnMs = Math.max(320, 760 - difficulty * 45);
  const lifeMs = Math.max(620, 1250 - difficulty * 70);
  let score = 0;
  const startedAt = performance.now();
  let spawnTimer = 0;
  let raf = 0;
  const live = new Set<HTMLElement>();

  body.appendChild(makeEl('div', 'stove'));
  const clock = makeEl('div', 'arena-hint', t('game.whackHint'));
  clock.style.bottom = '56px';
  body.appendChild(clock);

  const spawn = (): void => {
    const junk = Math.random() > 0.18;
    const item = JUNK[Math.floor(Math.random() * JUNK.length)] ?? JUNK[0]!;
    const node = junk
      ? makeEl('div', 'food', item.emoji)
      : makeEl('div', 'food', randomOf(HEALTHY));
    if (junk) {
      node.dataset.points = String(item.points);
      const name = pick(item.name, item.nameEn);
      node.title = name;
      node.appendChild(makeEl('span', 'food-tag', name));
    } else {
      node.dataset.points = '0';
      node.title = t('game.veg');
    }
    const width = body.clientWidth || 320;
    const height = body.clientHeight || 330;
    node.style.left = `${12 + Math.random() * Math.max(20, width - 80)}px`;
    node.style.top = `${20 + Math.random() * Math.max(20, height - 130)}px`;
    node.dataset.junk = junk ? '1' : '0';
    live.add(node);
    body.appendChild(node);
    const kill = window.setTimeout(() => {
      node.remove();
      live.delete(node);
    }, lifeMs);
    node.addEventListener('click', () => {
      window.clearTimeout(kill);
      if (node.dataset.junk === '1') {
        score += Number(node.dataset.points ?? 1);
      } else {
        score = Math.max(0, score - 1);
      }
      node.classList.add('hit');
      window.setTimeout(() => node.remove(), 180);
      live.delete(node);
    });
  };

  const frame = (now: number): void => {
    const left = TOTAL_MS - (now - startedAt);
    callbacks.onTick(Math.max(0, left / TOTAL_MS), `${score} / ${target}`);
    if (left <= 0) {
      finish();
      return;
    }
    raf = window.requestAnimationFrame(frame);
  };

  const finish = (): void => {
    window.clearInterval(spawnTimer);
    window.cancelAnimationFrame(raf);
    for (const node of live) node.remove();
    live.clear();
    callbacks.onEnd({ win: score >= target, score });
  };

  spawn();
  spawnTimer = window.setInterval(spawn, spawnMs);
  raf = window.requestAnimationFrame(frame);
  return {
    destroy: () => {
      window.clearInterval(spawnTimer);
      window.cancelAnimationFrame(raf);
      for (const node of live) node.remove();
      live.clear();
    },
  };
}

/** 舞力：字母掉到舞池就踩空，按对字母清掉它，分数越高越难。 */
function startType(difficulty: number, body: HTMLElement, callbacks: GameCallbacks): GameHandle {
  const TOTAL_MS = 30000;
  const target = 12 + difficulty * 3;
  const letters = 'QWERASDF';
  const floor = makeEl('div', 'dance-floor');
  const line = makeEl('div', 'dance-line');
  body.appendChild(floor);
  body.appendChild(line);

  interface Note {
    el: HTMLElement;
    x: number;
    y: number;
    speed: number;
    key: string;
  }

  const notes: Note[] = [];
  let score = 0;
  let miss = 0;
  const startedAt = performance.now();
  let last = startedAt;
  let spawnAcc = 0;
  let raf = 0;
  let done = false;

  const arenaHeight = (): number => (body.clientHeight || 330) - 44;
  const floorY = arenaHeight() - 30;

  const spawn = (): void => {
    const key = letters[Math.floor(Math.random() * (difficulty > 3 ? letters.length : 5))] ?? 'Q';
    const el = makeEl('div', 'fall', key);
    const width = body.clientWidth || 320;
    const x = 10 + Math.random() * Math.max(20, width - 50);
    el.style.left = `${Math.round(x)}px`;
    el.style.top = '0px';
    body.appendChild(el);
    notes.push({ el, x, y: 0, speed: 42 + difficulty * 11 + Math.random() * 22, key });
  };

  const onKey = (event: KeyboardEvent): void => {
    const pressed = event.key.toUpperCase();
    const hit = notes.find((note) => note.key === pressed && note.y > 0);
    if (!hit) return;
    event.preventDefault();
    const index = notes.indexOf(hit);
    if (index >= 0) notes.splice(index, 1);
    hit.el.classList.add('typed');
    window.setTimeout(() => hit.el.remove(), 170);
    score += 1;
  };

  const finish = (win: boolean): void => {
    if (done) return;
    done = true;
    window.removeEventListener('keydown', onKey);
    window.cancelAnimationFrame(raf);
    for (const note of notes) note.el.remove();
    callbacks.onEnd({ win, score });
  };

  const frame = (now: number): void => {
    const dt = Math.min(64, now - last) / 1000;
    last = now;
    const left = TOTAL_MS - (now - startedAt);
    if (left <= 0) {
      finish(score >= target);
      return;
    }
    spawnAcc += dt * 1000;
    const gap = Math.max(320, 780 - difficulty * 55);
    if (spawnAcc >= gap) {
      spawnAcc = 0;
      spawn();
    }
    for (const note of notes.slice()) {
      note.y += note.speed * dt;
      note.el.style.top = `${Math.round(note.y)}px`;
      if (note.y >= floorY) {
        const index = notes.indexOf(note);
        if (index >= 0) notes.splice(index, 1);
        note.el.remove();
        miss += 1;
      }
    }
    callbacks.onTick(Math.max(0, left / TOTAL_MS), t('game.hudMiss', { s: score, t: target, n: miss }));
    if (miss >= 5) {
      finish(false);
      return;
    }
    raf = window.requestAnimationFrame(frame);
  };

  window.addEventListener('keydown', onKey);
  spawn();
  raf = window.requestAnimationFrame(frame);
  return {
    destroy: () => {
      window.removeEventListener('keydown', onKey);
      window.cancelAnimationFrame(raf);
      for (const note of notes) note.el.remove();
    },
  };
}

/**
 * 武力：举铁冲刺。滑块在轨道上来回扫，进绿区时按空格（或点「举」）记一次 rep；
 * 绿区每次挪位置并收窄，滑速也加档，漏三次算力竭。
 */
function startGym(difficulty: number, body: HTMLElement, callbacks: GameCallbacks): GameHandle {
  const TOTAL_MS = 30000;
  const target = 10 + difficulty * 2;
  const fatigueLimit = 3;
  const arena = makeEl('div', 'gym-arena');
  const track = makeEl('div', 'gym-track');
  const zone = makeEl('div', 'gym-zone');
  const cursor = makeEl('div', 'gym-cursor');
  track.append(zone, cursor);
  const readout = makeEl('div', 'gym-readout', '0');
  const unit = makeEl('div', 'gym-unit', t('game.reps'));
  const hint = makeEl('div', 'gym-hint', t('game.zoneHint'));
  const bell = makeEl('div', 'gym-bell', '🛎️');
  arena.append(bell, readout, unit, track, hint);
  const liftButton = makeEl('button', 'gym-lift', t('game.lift'));
  body.append(arena, liftButton);

  let zoneLeft = 20;
  let zoneWidth = Math.max(14, 28 - difficulty * 1.1);
  let position = 0;
  let direction = 1;
  let speed = 46 + difficulty * 7;
  let reps = 0;
  let fatigue = 0;
  let raf = 0;
  let last = performance.now();
  const startedAt = last;
  let done = false;

  const render = (): void => {
    zone.style.left = `${zoneLeft}%`;
    zone.style.width = `${zoneWidth}%`;
    cursor.style.left = `${position}%`;
  };

  const relocate = (): void => {
    zoneWidth = Math.max(10, zoneWidth - 0.8);
    zoneLeft = 6 + Math.random() * Math.max(6, 82 - zoneWidth);
    speed = Math.min(150, speed + 3.5);
    render();
  };

  const sway = (): void => {
    const bottom = 34 + Math.random() * 8;
    const top = 26 + Math.random() * 8;
    const scale = 0.94 + Math.random() * 0.12;
    bell.style.setProperty('--sway', `${bottom - 30}px`);
    bell.style.setProperty('--twist', `${top - 30}deg`);
    bell.style.setProperty('--pump', String(scale));
  };

  const gymHud = (): string => t('game.hudWhiff', { s: reps, t: target, n: fatigue, m: fatigueLimit });

  const finish = (win: boolean): void => {
    if (done) return;
    done = true;
    window.removeEventListener('keydown', onKey);
    window.cancelAnimationFrame(raf);
    callbacks.onEnd({ win, score: reps });
  };

  const lift = (): void => {
    if (done) return;
    const inside = position >= zoneLeft && position <= zoneLeft + zoneWidth;
    if (inside) {
      reps += 1;
      readout.textContent = String(reps);
      bell.classList.remove('lifted');
      void bell.offsetWidth;
      bell.classList.add('lifted');
      sway();
      relocate();
      if (reps >= target) finish(true);
    } else {
      fatigue += 1;
      // 力竭反馈：轨道闪一下，玩家能看出这一下是空的。
      track.classList.remove('wobble');
      void track.offsetWidth;
      track.classList.add('wobble');
      if (fatigue >= fatigueLimit) finish(false);
    }
    callbacks.onTick(Math.max(0, (TOTAL_MS - (performance.now() - startedAt)) / TOTAL_MS), gymHud());
  };

  function onKey(event: KeyboardEvent): void {
    if (event.code !== 'Space' && event.key !== ' ') return;
    event.preventDefault();
    lift();
  }

  const frame = (now: number): void => {
    const dt = Math.min(64, now - last) / 1000;
    last = now;
    const left = TOTAL_MS - (now - startedAt);
    position += direction * speed * dt;
    if (position >= 100) {
      position = 100;
      direction = -1;
    } else if (position <= 0) {
      position = 0;
      direction = 1;
    }
    render();
    callbacks.onTick(Math.max(0, left / TOTAL_MS), gymHud());
    if (left <= 0) {
      finish(reps >= target);
      return;
    }
    raf = window.requestAnimationFrame(frame);
  };

  window.addEventListener('keydown', onKey);
  liftButton.addEventListener('click', lift);
  render();
  sway();
  raf = window.requestAnimationFrame(frame);
  return {
    destroy: () => {
      window.removeEventListener('keydown', onKey);
      window.cancelAnimationFrame(raf);
    },
  };
}

export function startGame(kind: StatKey, difficulty: number, body: HTMLElement, callbacks: GameCallbacks): GameHandle {
  body.innerHTML = '';
  if (kind === 'eat') return startWhack(difficulty, body, callbacks);
  if (kind === 'dance') return startType(difficulty, body, callbacks);
  return startGym(difficulty, body, callbacks);
}


