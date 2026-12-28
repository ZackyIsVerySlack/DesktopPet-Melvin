import spec from '../../../pet-spec.json';
import type { PetSpec, PetStats, Settings, InteractionSpec } from '../../shared/contracts';
import { COSMETICS, cosmeticName, cosmeticTagline, slotLabel } from '../shared/cosmetics';
import type { Slot } from '../shared/cosmetics';
import { DiaryEngine, STAT_META } from '../shared/cultivation';
import type { DiarySnapshot, StatKey } from '../shared/cultivation';
import { applyStaticText, getLang, onLangChange, pick, setLang, t } from '../shared/i18n';
import type { Lang } from '../shared/i18n';
import { playVoice, setVoiceEnabled, VOICE_LINES, pickLine, CLICK_LINES, TRAIN_LINES, WIN_LINES, LOSE_LINES, type VoiceKey } from '../shared/voice';
import { startGame } from './games';
import type { GameHandle } from './games';
import './index.css';

const petSpec = spec as PetSpec;
const assetContext = require.context('../../assets/pet', true, /\.png$/i);

const SLOT_ORDER: Slot[] = ['cape', 'shoes', 'armor', 'weapon', 'helmet'];

function must<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing element #${id}`);
  return node as T;
}

function framesOf(state: string): string[] {
  return assetContext
    .keys()
    .filter((key) => key.includes(`/${state}/`))
    .sort()
    .map((key) => assetContext(key) as string);
}

const el = {
  coinValue: must<HTMLElement>('coin-value'),
  phaseLine: must<HTMLElement>('phase-line'),
  stage: must<HTMLElement>('stage'),
  stageName: must<HTMLElement>('stage-name'),
  stageClock: must<HTMLElement>('stage-clock'),
  stageSprite: must<HTMLImageElement>('stage-sprite'),
  bubble: must<HTMLElement>('bubble'),
  jailBadge: must<HTMLElement>('jail-badge'),
  jailText: must<HTMLElement>('jail-text'),
  statList: must<HTMLElement>('stat-list'),
  phaseTrack: must<HTMLElement>('phase-track'),
  phaseHint: must<HTMLElement>('phase-hint'),
  phaseNote: must<HTMLElement>('phase-note'),
  shopGrid: must<HTMLElement>('shop-grid'),
  shopHint: must<HTMLElement>('shop-hint'),
  actionRow: must<HTMLElement>('action-row'),
  footStats: must<HTMLElement>('foot-stats'),
  toast: must<HTMLElement>('toast'),
  gameOverlay: must<HTMLElement>('game-overlay'),
  gameTitle: must<HTMLElement>('game-title'),
  gameSub: must<HTMLElement>('game-sub'),
  gameBody: must<HTMLElement>('game-body'),
  gameBarFill: must<HTMLElement>('game-bar-fill'),
  gameBar: must<HTMLElement>('game-bar'),
  gameHud: must<HTMLElement>('game-hud'),
  resultOverlay: must<HTMLElement>('result-overlay'),
  resultTitle: must<HTMLElement>('result-title'),
  resultSprite: must<HTMLImageElement>('result-sprite'),
  resultLines: must<HTMLElement>('result-lines'),
  resultAgain: must<HTMLButtonElement>('result-again'),
  toggleAlwaysOnTop: must<HTMLElement>('toggle-always-on-top'),
  toggleClickThrough: must<HTMLElement>('toggle-click-through'),
  toggleVoice: must<HTMLElement>('toggle-voice'),
  sizeRow: must<HTMLElement>('size-row'),
  langRow: must<HTMLElement>('lang-row'),
};

const engine = new DiaryEngine();
let snapshot: DiarySnapshot = engine.snapshot();
let settings: Settings | null = null;
let interactions: InteractionSpec[] = [];
let stats: PetStats | null = null;
let activeGame: GameHandle | null = null;
let activeGameKind: StatKey | null = null;
let spriteTimer = 0;
let spriteIndex = 0;
let bubbleTimer = 0;
let toastTimer = 0;
let overrideUntil = 0;
let overrideState = '';

/* ---------------- 舞台 ---------------- */

function sceneOf(snap: DiarySnapshot): string {
  return snap.jailed ? 'jail' : snap.phase.scene;
}

function stageNameOf(snap: DiarySnapshot): string {
  return snap.jailed ? t('phase.jailStage') : pick(snap.phase.stageName, snap.phase.stageNameEn);
}

function statName(key: StatKey): string {
  return pick(STAT_META[key].name, STAT_META[key].nameEn);
}

function trainStateOf(snap: DiarySnapshot): string {
  if (snap.phase.stat === 'eat') return 'train-eat';
  if (snap.phase.stat === 'dance') return 'train-dance';
  return 'train-fitness';
}

function desiredState(): string {
  if (overrideState && Date.now() < overrideUntil) return overrideState;
  if (snapshot.jailed) return 'jail';
  return trainStateOf(snapshot);
}

function cycleSprite(): void {
  const state = desiredState();
  const frames = framesOf(state);
  if (frames.length === 0) return;
  el.stageSprite.src = frames[spriteIndex % frames.length] ?? frames[0]!;
  el.stageSprite.className =
    state === 'jail'
      ? 'anim-shake'
      : state === 'train-dance'
        ? 'anim-sway'
        : state === 'happy' || state === 'levelup'
          ? 'anim-jump'
          : '';
}

/**
 * 用户要求「鼠标 hover 人物才动画化」且节奏放慢：帧间隔取 spec 里的 frameDurationMs，
 * 不悬停时停住不动，只有事件演出（overrideState）允许自己跑完。
 */
const stateFrameMs = new Map(petSpec.states.map((state) => [state.id, state.frameDurationMs]));
let hovering = false;

function isAnimating(): boolean {
  return hovering || (overrideState !== '' && Date.now() < overrideUntil);
}

function startSpriteLoop(): void {
  window.clearTimeout(spriteTimer);
  const tick = (): void => {
    if (isAnimating()) {
      spriteIndex += 1;
      cycleSprite();
    }
    spriteTimer = window.setTimeout(tick, stateFrameMs.get(desiredState()) ?? 400);
  };
  spriteTimer = window.setTimeout(tick, stateFrameMs.get(desiredState()) ?? 400);
}

let resultTimer = 0;

/** 结算浮层里的独立演出：跪地求饶 / 叉腰嘲讽，走完一轮就停住。 */
function playResultSprite(state: string): void {
  const frames = framesOf(state);
  window.clearInterval(resultTimer);
  if (frames.length === 0) return;
  let index = 0;
  el.resultSprite.src = frames[0]!;
  resultTimer = window.setInterval(() => {
    index += 1;
    if (index >= frames.length * 3) {
      window.clearInterval(resultTimer);
      return;
    }
    el.resultSprite.src = frames[index % frames.length] ?? frames[0]!;
  }, stateFrameMs.get(state) ?? 400);
}

function say(text: string, ms = 4200): void {
  el.bubble.textContent = text;
  el.bubble.hidden = false;
  window.clearTimeout(bubbleTimer);
  bubbleTimer = window.setTimeout(() => {
    el.bubble.hidden = true;
  }, ms);
}

function toast(text: string): void {
  el.toast.textContent = text;
  el.toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.toast.hidden = true;
  }, 2200);
}

function animate(state: string, ms: number): void {
  overrideState = state;
  overrideUntil = Date.now() + ms;
  spriteIndex = 0;
  cycleSprite();
}

// 舞台高 320px、立绘 286px 且底对齐（见 index.css 的 .stage / .sprite-box），
// 时装锚点是立绘自身的 0–100 坐标，换算成 px 才不会随窗口宽度漂。
const STAGE_HEIGHT = 320;
const SPRITE_HEIGHT = 286;

function renderCosmetics(): void {
  for (const slot of SLOT_ORDER) {
    const host = document.querySelector<HTMLElement>(`.cos-${slot}`);
    if (!host) continue;
    const id = snapshot.equipped[slot];
    const item = COSMETICS.find((candidate) => candidate.id === id);
    if (!item) {
      host.innerHTML = '';
      continue;
    }
    host.style.top = `${STAGE_HEIGHT - SPRITE_HEIGHT + (item.anchor.y / 100) * SPRITE_HEIGHT}px`;
    host.style.left = `calc(50% + ${(item.anchor.x / 100) * SPRITE_HEIGHT - SPRITE_HEIGHT / 2}px)`;
    host.style.width = `${(item.anchor.size / 100) * SPRITE_HEIGHT}px`;
    host.style.transform = `rotate(${item.anchor.rotate ?? 0}deg)`;
    host.style.color = item.glow;
    host.innerHTML = item.svg;
  }
}

function renderStage(): void {
  snapshot = engine.snapshot();
  el.stage.dataset.scene = sceneOf(snapshot);
  el.stageName.textContent = stageNameOf(snapshot);
  el.stageClock.textContent = snapshot.jailed
    ? t('phase.jailClock', { m: Math.ceil(snapshot.jailLeftMs / 60000) })
    : t('phase.clock', { h: snapshot.hoursLeftInPhase });
  el.jailBadge.hidden = !snapshot.jailed;
  if (snapshot.jailed) {
    el.jailText.textContent = t('phase.jailText', { stat: statName(snapshot.jailStat ?? 'eat'), m: Math.ceil(snapshot.jailLeftMs / 60000) });
  }
  renderCosmetics();
  cycleSprite();
}

/* ---------------- 修为 ---------------- */

function renderStats(): void {
  snapshot = engine.snapshot();
  el.statList.innerHTML = '';
  const keys: StatKey[] = ['eat', 'dance', 'fight'];
  for (const key of keys) {
    const meta = STAT_META[key];
    const value = snapshot.stats[key];
    const row = document.createElement('div');
    row.className = `stat-row${snapshot.phase.stat === key ? ' on-phase' : ''}`;
    row.innerHTML = `
      <div class="stat-icon">${meta.emoji}</div>
      <div class="stat-name">${pick(meta.name, meta.nameEn)}<small>${t('stats.difficulty', { n: snapshot.difficulty[key] })}</small></div>
      <div class="stat-value">${value}</div>
      <div class="stat-bar"><i style="width:${Math.min(100, Math.round((value / 99) * 100))}%"></i></div>
      <div class="stat-meta">${pick(meta.hint, meta.hintEn)}</div>
    `;
    const action = document.createElement('div');
    action.className = 'stat-action';
    const button = document.createElement('button');
    button.className = 'btn btn-primary';
    button.textContent = t('stats.train');
    button.disabled = snapshot.jailed;
    button.addEventListener('click', () => openGame(key));
    action.appendChild(button);
    row.appendChild(action);
    el.statList.appendChild(row);
  }
  el.coinValue.textContent = String(snapshot.coins);
  el.phaseLine.textContent = snapshot.jailed ? t('phase.jailed') : pick(snapshot.phase.label, snapshot.phase.labelEn);
}

/* ---------------- 进度 ---------------- */

function renderPhaseTrack(): void {
  snapshot = engine.snapshot();
  el.phaseTrack.innerHTML = '';
  for (let i = 0; i < 8; i += 1) {
    const hour = (snapshot.phase.startHour + i) % 24;
    const cell = document.createElement('div');
    cell.className = `phase-cell${i < snapshot.hoursIntoPhase ? ' done' : ''}${i === snapshot.hoursIntoPhase ? ' current' : ''}`;
    cell.textContent = String(hour);
    el.phaseTrack.appendChild(cell);
  }
  el.phaseHint.textContent = `${pick(snapshot.phase.short, snapshot.phase.shortEn)} ${String(snapshot.phase.startHour).padStart(2, '0')}:00 - ${String(snapshot.phase.endHour).padStart(2, '0')}:00`;
  el.phaseNote.textContent = snapshot.jailed
    ? t('phase.noteJailed', { stat: statName(snapshot.jailStat ?? 'eat') })
    : t('phase.note', { stat: statName(snapshot.phase.stat) });
}

/* ---------------- 商城 ---------------- */

// 穿戴状态本来只活在小屋的 localStorage 里，桌面上的那只读不到；每次改动镜像一份到主进程，
// 由它落 wardrobe.json 并广播，桌宠窗口才能立刻换装、重开也还穿着。
function syncWardrobe(): void {
  const outfit: Record<string, string> = {};
  for (const [slot, id] of Object.entries(engine.snapshot().equipped)) {
    if (typeof id === 'string') outfit[slot] = id;
  }
  window.petAPI?.wardrobe.update(outfit).catch(() => {});
}

// 清过缓存或换了机器时 localStorage 可能还是空的，但主进程里留着上次穿的那套；
// 能穿就穿回去，穿不了（这号还没买过）就先留着，免得小屋一开反而把桌面那身衣服扒掉。
async function adoptRemoteWardrobe(): Promise<void> {
  if (Object.keys(engine.snapshot().equipped).length > 0) return;
  const remote = (await window.petAPI?.wardrobe.get().catch(() => undefined)) ?? {};
  const owned = engine.snapshot().owned;
  for (const [slot, id] of Object.entries(remote)) {
    const item = COSMETICS.find((candidate) => candidate.id === id && candidate.slot === slot);
    if (item && owned.includes(id)) engine.equip(id);
  }
}

function buyOrWear(itemId: string): void {
  const item = COSMETICS.find((candidate) => candidate.id === itemId);
  if (!item) return;
  snapshot = engine.snapshot();
  if (snapshot.equipped[item.slot] === item.id) {
    engine.unequip(item.slot);
    syncWardrobe();
    playVoice('shop');
    say(t('bubble.unequipped'));
    renderAll();
    return;
  }
  if (!snapshot.owned.includes(item.id)) {
    const result = engine.buy(item.id);
    if (!result.ok) {
      toast(t('toast.short', { n: item.price - snapshot.coins }));
      playVoice('lose');
      say(t('bubble.poor'));
      renderAll();
      return;
    }
    toast(t('toast.bought', { name: cosmeticName(item) }));
    engine.equip(item.id);
  } else {
    engine.equip(item.id);
  }
  syncWardrobe();
  playVoice('equip');
  say(VOICE_LINES.equip);
  animate('show-off', 2400);
  void window.petAPI?.interactions.trigger('show-off');
  renderAll();
}

function renderShop(): void {
  snapshot = engine.snapshot();
  el.shopGrid.innerHTML = '';
  el.shopHint.textContent = t('shop.hint', { n: snapshot.coins });
  for (const item of COSMETICS) {
    const owned = snapshot.owned.includes(item.id);
    const equipped = snapshot.equipped[item.slot] === item.id;
    const card = document.createElement('div');
    card.className = `shop-card${owned ? ' owned' : ''}${equipped ? ' equipped' : ''}`;
    card.innerHTML = `
      <div class="shop-thumb" style="color:${item.glow}">${item.svg}</div>
      <div class="shop-name">${cosmeticName(item)}</div>
      <div class="shop-tag">${slotLabel(item.slot)} · ${cosmeticTagline(item)}</div>
    `;
    const bottom = document.createElement('div');
    bottom.className = 'shop-bottom';
    const price = document.createElement('div');
    price.className = `shop-price${!owned && snapshot.coins < item.price ? ' lack' : ''}`;
    price.textContent = owned ? t('shop.owned') : t('shop.price', { n: item.price });
    const button = document.createElement('button');
    button.className = equipped ? 'btn btn-ghost' : owned ? 'btn btn-primary' : 'btn';
    button.textContent = equipped ? t('shop.wearing') : owned ? t('shop.wear') : t('shop.buy');
    button.addEventListener('click', () => buyOrWear(item.id));
    bottom.append(price, button);
    card.appendChild(bottom);
    el.shopGrid.appendChild(card);
  }
}

/* ---------------- 互动 ---------------- */

/** 互动按钮名写在 spec 里只有中文，英文名放这儿，spec 结构就不用为翻译多开字段。 */
const INTERACTION_LABEL_EN: Record<string, string> = {
  'train-eat': 'Eat Training',
  'train-dance': 'Dance Training',
  'train-fitness': 'Fight Training',
  'show-off': 'Change Outfit',
  'visit-jail': 'Corner Time',
  taunt: 'Let Him Mock',
};

function renderActions(): void {
  el.actionRow.innerHTML = '';
  for (const interaction of interactions) {
    const button = document.createElement('button');
    button.className = 'action-btn';
    const label = pick(interaction.label, INTERACTION_LABEL_EN[interaction.id] ?? interaction.label);
    button.innerHTML = `<span>${interaction.emoji}</span>${label}`;
    button.addEventListener('click', () => {
      void window.petAPI?.interactions.trigger(interaction.id);
      animate(interaction.stateId, 3200);
      // 每个按钮配自己的台词与配音：三个特训、换行头、面壁、嘲讽各一句话，别全落回 greet。
      const key: VoiceKey =
        interaction.stateId === 'train-eat'
          ? TRAIN_LINES.eat
          : interaction.stateId === 'train-dance'
            ? TRAIN_LINES.dance
            : interaction.stateId === 'train-fitness'
              ? TRAIN_LINES.fight
              : interaction.stateId === 'show-off'
                ? TRAIN_LINES.equip
                : interaction.stateId === 'jail'
                  ? 'jail'
                  : interaction.stateId === 'taunt'
                    ? pickLine(LOSE_LINES)
                    : 'greet';
      playVoice(key);
      say(VOICE_LINES[key]);
      void refreshStats();
    });
    el.actionRow.appendChild(button);
  }
}

/* ---------------- 设置 ---------------- */

async function loadSettings(): Promise<void> {
  try {
    settings = (await window.petAPI?.settings.get()) ?? null;
  } catch {
    settings = null;
  }
  renderSettings();
}

function renderSettings(): void {
  el.toggleAlwaysOnTop.classList.toggle('active', settings?.alwaysOnTop ?? true);
  el.toggleClickThrough.classList.toggle('active', settings?.clickThrough ?? false);
  el.toggleVoice.classList.toggle('active', engine.snapshot().voice);
  for (const button of Array.from(el.sizeRow.querySelectorAll<HTMLButtonElement>('.size-btn'))) {
    button.classList.toggle('active', Number(button.dataset.scale) === (settings?.petScale ?? 0.8));
  }
  for (const button of Array.from(el.langRow.querySelectorAll<HTMLButtonElement>('[data-lang]'))) {
    button.classList.toggle('active', button.dataset.lang === getLang());
  }
}

async function patchSettings(patch: Partial<Settings>): Promise<void> {
  try {
    settings = (await window.petAPI?.settings.update(patch)) ?? settings;
  } catch {
    toast(t('toast.settingsFail'));
  }
  renderSettings();
}

/* ---------------- 脚注 ---------------- */

function renderFoot(): void {
  el.footStats.innerHTML = '';
  snapshot = engine.snapshot();
  const base = stats
    ? [
        t('foot.affection', { n: stats.affection }),
        t('foot.mood', { n: stats.mood }),
        t('foot.today', { n: stats.todayInteractions }),
        t('foot.companion', { n: stats.companionMinutes }),
      ]
    : [];
  const extra = [
    t('foot.wins', { n1: snapshot.wins.eat, n2: snapshot.wins.dance, n3: snapshot.wins.fight }),
    t('foot.games', { n: snapshot.games }),
  ];
  for (const text of [...base, ...extra]) {
    const span = document.createElement('span');
    span.textContent = text;
    el.footStats.appendChild(span);
  }
}

async function refreshStats(): Promise<void> {
  try {
    stats = (await window.petAPI?.interactions.stats()) ?? stats;
  } catch {
    stats = stats ?? null;
  }
  renderFoot();
}

/* ---------------- 小游戏 ---------------- */

function closeGame(): void {
  activeGame?.destroy();
  activeGame = null;
  activeGameKind = null;
  el.gameOverlay.hidden = true;
  el.gameBody.innerHTML = '';
}

function openGame(kind: StatKey): void {
  snapshot = engine.snapshot();
  if (snapshot.jailed) {
    toast(t('toast.jailed'));
    playVoice('jail');
    say(VOICE_LINES.jail);
    return;
  }
  closeGame();
  el.resultOverlay.hidden = true;
  const meta = STAT_META[kind];
  // 三个特训各有一条自己的开场配音，进游戏就先吼一嗓子。
  playVoice(TRAIN_LINES[kind]);
  el.gameTitle.textContent = `${meta.emoji} ${pick(meta.game, meta.gameEn)}`;
  el.gameSub.textContent = t('game.sub', { n: snapshot.difficulty[kind], hint: pick(meta.hint, meta.hintEn) });
  el.gameBarFill.style.width = '100%';
  el.gameBar.classList.remove('low');
  el.gameHud.textContent = t('game.ready');
  el.gameOverlay.hidden = false;
  el.gameBody.innerHTML = '';
  activeGameKind = kind;
  activeGame = startGame(kind, snapshot.difficulty[kind], el.gameBody, {
    onTick: (progress, hud) => {
      el.gameBarFill.style.width = `${Math.round(progress * 100)}%`;
      el.gameBar.classList.toggle('low', progress < 0.25);
      el.gameHud.textContent = hud;
    },
    onEnd: (result) => finishGame(kind, result.win, result.score),
  });
}

function finishGame(kind: StatKey, win: boolean, score: number): void {
  activeGame?.destroy();
  activeGame = null;
  const outcome = engine.gameResult(kind, win, score);
  el.resultTitle.textContent = outcome.blocked ? t('result.blocked') : win ? t('result.win') : t('result.lose');
  el.resultTitle.classList.toggle('lose', !win);
  el.resultLines.innerHTML = '';
  const lines = [
    t('result.score', { n: score }),
    win ? t('result.coins', { n: outcome.coins }) : t('result.noCoins'),
    win ? t('result.statDown', { stat: statName(kind), n: outcome.stat }) : t('result.retry'),
  ];
  if (outcome.jailed) lines.push(t('result.jailed', { stat: statName(kind) }));
  for (const text of lines) {
    const div = document.createElement('div');
    div.textContent = text;
    el.resultLines.appendChild(div);
  }
  el.gameOverlay.hidden = true;
  el.gameBody.innerHTML = '';
  el.resultOverlay.hidden = false;
  // 反差演出：玩家赢了他反倒跪地求饶，玩家输了他叉腰开嘲讽。
  const lineKey = pickLine(win ? WIN_LINES : LOSE_LINES);
  const showState = win ? 'beg' : 'taunt';
  animate(showState, 5200);
  playResultSprite(showState);
  playVoice(lineKey);
  say(VOICE_LINES[lineKey], 5200);
  if (outcome.jailed) {
    window.setTimeout(() => {
      playVoice('jail');
      say(VOICE_LINES.jail);
      animate('jail', 3000);
    }, 5400);
  }
  renderAll();
}

/* ---------------- 事件 ---------------- */

// 开场由桌宠窗口念自我介绍；小屋启动时是隐藏的，整点结算会一口气冒出好几段播报跟它叠音，先闭嘴。
let audioArmed = false;
window.setTimeout(() => {
  audioArmed = true;
}, 10000);

function speak(key: VoiceKey): void {
  if (audioArmed) playVoice(key);
}

engine.subscribe((event) => {
  if (event.type === 'levelup') {
    // 用户点名每小时必须来一句「Oi 我 level up 了 liao」，这句的音由桌宠窗口在整点念（它一直在桌面上），
    // 小屋里再放一遍会和它撞在一起变成两个声音，所以这里只出字幕和动画。
    say(VOICE_LINES.levelup);
    animate('levelup', 3000);
  } else if (event.type === 'phase-shift') {
    speak('phase');
    say(VOICE_LINES.phase);
    toast(t('toast.phaseShift', { label: pick(event.phase.label, event.phase.labelEn) }));
  } else if (event.type === 'jail') {
    speak('jail');
    say(VOICE_LINES.jail);
  } else if (event.type === 'release') {
    speak('out');
    say(VOICE_LINES.out);
    animate('happy', 2400);
  }
  renderAll();
});

/* ---------------- 汇总渲染 ---------------- */

/** 静态文案、页面标题、<html lang> 一起刷；动态块由各自的 render 函数用 t()/pick() 出字。 */
function applyLang(): void {
  const lang: Lang = getLang();
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  document.title = t('app.name');
  applyStaticText();
}

function renderAll(): void {
  snapshot = engine.snapshot();
  applyLang();
  renderStage();
  renderStats();
  renderPhaseTrack();
  renderShop();
  renderSettings();
  renderFoot();
}

function bindEvents(): void {
  must<HTMLButtonElement>('close-btn').addEventListener('click', () => {
    void window.petAPI?.window.hideDashboard();
  });
  must<HTMLButtonElement>('game-close').addEventListener('click', () => {
    closeGame();
    renderAll();
  });
  must<HTMLButtonElement>('result-close').addEventListener('click', () => {
    window.clearInterval(resultTimer);
    el.resultOverlay.hidden = true;
    renderAll();
  });
  el.resultAgain.addEventListener('click', () => {
    window.clearInterval(resultTimer);
    el.resultOverlay.hidden = true;
    if (activeGameKind) openGame(activeGameKind);
  });
  el.toggleAlwaysOnTop.addEventListener('click', () => {
    void patchSettings({ alwaysOnTop: !(settings?.alwaysOnTop ?? true) });
  });
  el.toggleClickThrough.addEventListener('click', () => {
    void patchSettings({ clickThrough: !(settings?.clickThrough ?? false) });
  });
  el.toggleVoice.addEventListener('click', () => {
    const next = !engine.snapshot().voice;
    engine.setVoice(next);
    setVoiceEnabled(next);
    renderSettings();
    if (next) {
      playVoice('greet');
      say(VOICE_LINES.greet);
    }
  });
  for (const button of Array.from(el.sizeRow.querySelectorAll<HTMLButtonElement>('.size-btn'))) {
    button.addEventListener('click', () => {
      void patchSettings({ petScale: Number(button.dataset.scale) });
    });
  }
  for (const button of Array.from(el.langRow.querySelectorAll<HTMLButtonElement>('[data-lang]'))) {
    button.addEventListener('click', () => {
      setLang(button.dataset.lang === 'en' ? 'en' : 'zh');
    });
  }
  el.stage.addEventListener('pointerenter', () => {
    hovering = true;
  });
  el.stage.addEventListener('pointerleave', () => {
    hovering = false;
    // 松手后回到本状态第一帧，别把眨眼眨到一半定在那儿。
    spriteIndex = 0;
    cycleSprite();
  });
  el.stageSprite.addEventListener('click', () => {
    const key = pickLine(CLICK_LINES);
    animate('happy', 1600);
    playVoice(key);
    say(VOICE_LINES[key]);
    void window.petAPI?.interactions.trigger('show-off');
    void refreshStats();
  });
  window.addEventListener('beforeunload', () => {
    window.clearTimeout(spriteTimer);
    window.clearInterval(resultTimer);
    activeGame?.destroy();
  });
}

/* ---------------- 启动 ---------------- */

async function boot(): Promise<void> {
  onLangChange(renderAll);
  setVoiceEnabled(engine.snapshot().voice);
  engine.tick();
  try {
    interactions = (await window.petAPI?.interactions.list()) ?? [];
  } catch {
    interactions = [];
  }
  bindEvents();
  renderActions();
  await loadSettings();
  await refreshStats();
  // 老版本只把穿搭存在 localStorage 里，开一次小屋就补进主进程，桌面那只不用重新买。
  await adoptRemoteWardrobe();
  if (Object.keys(engine.snapshot().equipped).length > 0) syncWardrobe();
  renderAll();
  startSpriteLoop();
  window.setInterval(() => {
    engine.tick();
    renderAll();
  }, 20000);
  // 小屋被收起时渲染器只会降频，回到前台必须补一次整点结算。
  // 开场招呼挪到第一次真正露脸时再喊，免得隐藏窗口抢在自我介绍前面出声。
  let greeted = false;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      engine.tick();
      renderAll();
      if (!greeted) {
        greeted = true;
        say(VOICE_LINES.greet, 5200);
        playVoice('greet');
      }
    }
  });
}

void boot();
