import spec from '../../../pet-spec.json';
import type { PetSpec, StateActivity } from '../../shared/contracts';
import { exceedsDragThreshold } from '../../main/drag';
import { PetStateMachine } from './state-machine';
import './index.css';

const petSpec = spec as PetSpec;

const sprite = document.getElementById('pet-sprite') as HTMLImageElement;
const container = document.getElementById('pet-container') as HTMLDivElement;
const feedbackBubble = document.getElementById('feedback-bubble') as HTMLDivElement;

// Chromium 会默认把 img 当作可拖拽内容；桌宠只允许窗口拖拽。
container.addEventListener('dragstart', (event) => event.preventDefault());

// Webpack 在构建时递归收集当前 spec 对应的素材，不硬编码角色或动作名。
const assetMap = new Map<string, string>();
const assetFrames = new Map<string, string[]>();
const assetContext = require.context('../../assets/pet', true, /\.png$/i);
for (const key of assetContext.keys()) {
  assetMap.set(key.replace(/^\.\//, ''), assetContext(key));
}
const expectedAssetNames = [...new Set([
  petSpec.character.coreAsset,
  ...petSpec.states.flatMap((state) => state.frames),
])];

// 构建状态帧映射
for (const state of petSpec.states) {
  assetFrames.set(state.id, state.frames);
}

const stateById = new Map(petSpec.states.map((state) => [state.id, state]));

// 左右跑各出一套朝向正确的帧，不再靠 CSS 翻转：翻转会让动作和位移方向对不上。

const stateMachine = new PetStateMachine(petSpec.states, performance.now());
container.dataset.state = stateMachine.currentStateId();
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let blinkTimer: ReturnType<typeof setTimeout> | null = null;

// 设置呼吸动画
const breathing = petSpec.motion.breathing;
if (breathing.enabled) {
  document.documentElement.style.setProperty('--breath-period', `${breathing.periodMs}ms`);
  document.documentElement.style.setProperty('--breath-scale-x', `${1 + breathing.scaleX}`);
  document.documentElement.style.setProperty('--breath-scale-y', `${1 + breathing.scaleY}`);
}

// 挤压回弹
function playSquash(): void {
  if (!petSpec.motion.squashStretch.enabled) return;
  const squash = petSpec.motion.squashStretch;
  document.documentElement.style.setProperty('--squash-duration', `${squash.durationMs}ms`);
  document.documentElement.style.setProperty('--squash-intensity', `${squash.intensity}`);
  sprite.classList.remove('squash');
  void sprite.offsetWidth; // 触发重绘
  sprite.classList.add('squash');
}

// 显示反馈气泡
function showFeedback(text: string): void {
  feedbackBubble.textContent = text;
  feedbackBubble.classList.add('show');
  setTimeout(() => {
    feedbackBubble.classList.remove('show');
  }, 2000);
}

// 切换状态：失败（优先级被压住、冷却中）要能告诉调用方，否则会出现「动画没起来、配音已经开唱」的错位。
function setState(stateId: string, durationMs?: number): boolean {
  if (!stateMachine.start(stateId, performance.now(), durationMs)) return false;
  const snapshot = stateMachine.tick(performance.now());
  container.dataset.state = snapshot.stateId;
  const frameUrl = assetMap.get(snapshot.frame);
  if (frameUrl) sprite.src = frameUrl;
  // 主进程只知道它自己发的动作，点击和待机自选动作的时长得由这边报，不然它会在这时候发动「自己溜达」。
  window.petAPI?.runtime.state(stateId, Math.max(0, durationMs ?? 0));
  lastPlayedStateId = stateId;
  return true;
}

// 刚演过的动作不再进抽签池，连戳两下才会是两段不同的动画。
let lastPlayedStateId: string | undefined;

// 模板脚本只能听见主进程发的活动，自己触发的动作要主动喊一声，配音才不会断。
function announceState(stateId: string): void {
  window.dispatchEvent(new CustomEvent('melvin:activity', { detail: { stateId, kind: 'ambient' } }));
}

// 拖着求饶没有「播完」的时机：松手时强制回待机，并把占用时长归零，否则主进程会以为他还在忙。
function resetToIdle(): void {
  stateMachine.reset(performance.now());
  container.dataset.state = 'idle';
  const idleFrame = stateById.get('idle')?.frames[0];
  const frameUrl = idleFrame ? assetMap.get(idleFrame) : undefined;
  if (frameUrl) sprite.src = frameUrl;
  window.petAPI?.runtime.state('idle', 0);
}

// 动画循环：用定时器而不是 requestAnimationFrame，透明置顶窗口被判定遮挡时 rAF 会掉到 1fps，
// 走路时就只剩窗口在动、腿不迈。30fps 对 90-200ms 的帧间隔足够。
function animate(): void {
  const snapshot = stateMachine.tick(performance.now());
  container.dataset.state = snapshot.stateId;
  if (snapshot.stateChanged) {
    const frameUrl = assetMap.get(snapshot.frame);
    if (frameUrl) sprite.src = frameUrl;
  }
}

// 台词长度决定动作演多久：配音 4 秒、动画 1.8 秒就收，用户看到的就是「音画不匹配」。
// 数值取该动作最长那条台词的时长（含每句尾部的换气余量）。
const ACTION_VOICE_MS: Record<string, number> = {
  happy: 3300,
  happy2: 4000,
  happy3: 5300,
  waving: 3100,
  jumping: 3900,
  failed: 3700,
  notify: 3400,
  eat: 4800,
  lift: 4200,
  lift2: 5300,
  dance: 4200,
  dance2: 5200,
  taunt: 4300,
  taunt2: 6400,
  taunt3: 3800,
  taunt4: 7500,
  'show-off': 4250,
  showoff2: 5400,
  jail: 5100,
  beg: 6000,
  peek: 1600,
  bored: 4200,
  knock: 2600,
  'knock-left': 2600,
  block: 4900,
};

function durationFor(stateId: string, fallback: number): number {
  return Math.max(fallback, ACTION_VOICE_MS[stateId] ?? 0);
}

// 小屋里的动作开关：关掉的动作既不会再随机出现，也不会出声。
let mutedActions = new Set<string>();

function isMuted(stateId: string): boolean {
  return mutedActions.has(stateId);
}

function applyMuted(ids: string[]): void {
  mutedActions = new Set(ids);
  // 模板脚本读不到 IPC，把开关状态挂在 DOM 上，它自己判断要不要出声。
  document.documentElement.dataset.muted = ids.join(',');
}

// 没人搭理 10 分钟之后才自己找事做；在这之前他只会站那儿呼吸/眨眼。
const AMBIENT_QUIET_BEFORE_MS = 10 * 60_000;
// 这些活动是他自己动/系统自己弹的，不算「人来理他」：鼠标扫过贴边的探头、打字反应、到点提醒、
// 全屏安静、专注开始结束、系统吐槽、落地求饶，以前每一种都会把 10 分钟静默重新计时。
const NON_INTERACTION_KINDS = new Set([
  'roam', 'roam-stop', 'edge-dock', 'edge-peek', 'edge-snap', 'typing', 'notify',
  'quiet-on', 'quiet-off', 'focus-start', 'focus-done', 'focus-stop',
  'sys-hot', 'sys-battery', 'sys-disk', 'fell', 'knock', 'knock-left', 'block',
]);
// 专注期间他不自娱自乐：不挑自主动作、不发呆躺地上，就安静站在旁边。
let focusQuiet = false;
// 心情低于这个数值才会躺地上喊「好显啊」，平时互动永远轮不到它。
const MOOD_LOW_THRESHOLD = 20;

const AMBIENT_ACTIONS: Array<{ id: string; durationMs: number }> = [
  { id: 'eat', durationMs: 6800 },
  { id: 'lift', durationMs: 7000 },
].filter((action) => stateById.has(action.id));

// 戳他时按权重挑一个状态：每个状态只配自己那一句台词，戳几下才听得到不同的话。
const TAP_ACTIONS: Array<{ id: string; durationMs: number; weight: number }> = [
  { id: 'happy', durationMs: 6200, weight: 4 },
  { id: 'happy2', durationMs: 4000, weight: 2 },
  { id: 'happy3', durationMs: 5300, weight: 2 },
  { id: 'dance', durationMs: 4200, weight: 2 },
  { id: 'dance2', durationMs: 5200, weight: 1 },
  { id: 'taunt', durationMs: 4300, weight: 2 },
  { id: 'taunt2', durationMs: 6400, weight: 2 },
  { id: 'taunt3', durationMs: 3800, weight: 1 },
  { id: 'taunt4', durationMs: 7500, weight: 1 },
  { id: 'lift2', durationMs: 5300, weight: 1 },
  { id: 'showoff2', durationMs: 5400, weight: 1 },
].filter((action) => stateById.has(action.id));

// 自主动作（吃/举铁/跑）一律不出声；只有被戳、屋里的按钮、以及心情太低躺着时才开口。
let mood = 100;
let lastInteractedAt = Date.now();

window.petAPI?.events.onStats((stats) => {
  mood = stats.mood;
});

// 眨眼和自己找事做各走各的定时器：以前共用一个调度函数，眨眼每次都会把「待会干点啥」
// 倒计时清零，结果待机动作几乎永远轮不到。
function scheduleBlink(): void {
  if (blinkTimer) clearTimeout(blinkTimer);
  blinkTimer = setTimeout(() => {
    if (stateMachine.currentStateId() === 'idle') setState('blink');
    scheduleBlink();
  }, 2000 + Math.random() * 4000);
}

function scheduleAmbient(): void {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    // 专注模式里不许自己找事做，也不许躺地上抱怨：安静是他对这段时间的承诺。
    if (focusQuiet) {
      scheduleAmbient();
      return;
    }
    if (stateMachine.currentStateId() === 'idle') {
      // 心情太低优先躺地上：这一条不看有没有互动、也不静音。
      if (mood < MOOD_LOW_THRESHOLD && stateById.has('bored') && !isMuted('bored')) {
        if (setState('bored', durationFor('bored', 4200))) announceState('bored');
        scheduleAmbient();
        return;
      }
      // 自主动作现在也出声：安静交给「专注中」「全屏」两把开关管，闲着的时候他本来就该自己唠两句。
      if (Date.now() - lastInteractedAt >= AMBIENT_QUIET_BEFORE_MS) {
        const pool = AMBIENT_ACTIONS.filter((action) => !isMuted(action.id));
        const fresh = pool.filter((action) => action.id !== lastPlayedStateId);
        const candidates = fresh.length > 0 ? fresh : pool;
        const action = candidates[Math.floor(Math.random() * candidates.length)];
        if (action && setState(action.id, action.durationMs)) announceState(action.id);
      }
    }
    scheduleAmbient();
  }, pickAmbientDelay());
}

function pickAmbientDelay(): number {
  if (mood < MOOD_LOW_THRESHOLD) return 45_000 + Math.random() * 30_000;
  // 闲着也是闲着：每 20 秒探一次「是不是已经没人理他十分钟了」。
  return 20_000;
}

function scheduleIdleEvents(): void {
  scheduleBlink();
  scheduleAmbient();
}

function pickTapAction(): { id: string; durationMs: number } | undefined {
  const pool = TAP_ACTIONS.filter((action) => !isMuted(action.id));
  // 只剩一个可用动作时允许重复，否则会直接没反应。
  const fresh = pool.filter((action) => action.id !== lastPlayedStateId);
  const candidates = fresh.length > 0 ? fresh : pool;
  const total = candidates.reduce((sum, action) => sum + action.weight, 0);
  if (total <= 0) return undefined;
  let roll = Math.random() * total;
  for (const action of candidates) {
    roll -= action.weight;
    if (roll <= 0) return action;
  }
  return candidates[candidates.length - 1];
}

// 点击事件
container.addEventListener('click', () => {
  if (suppressNextClick) {
    suppressNextClick = false;
    return;
  }
  playSquash();
  lastInteractedAt = Date.now();
  const action = pickTapAction();
  // 动画没被允许（优先级/冷却）就别出声：这正是「连戳几下音画不同步」的来源。
  if (action && setState(action.id, durationFor(action.id, action.durationMs))) announceState(action.id);
  // 心情由主进程记，实际涨了多少就显示多少；戳到封顶也要给反馈，否则看着像没反应。
  void window.petAPI?.runtime.interacted().then((gained) => {
    showMoodGain(gained);
  }).catch(() => {});
  scheduleIdleEvents();
});

let moodFloatTimer = 0;

function showMoodGain(amount: number): void {
  let node = document.getElementById('mood-float');
  if (!node) {
    node = document.createElement('div');
    node.id = 'mood-float';
    container.appendChild(node);
  }
  node.textContent = amount > 0 ? `心情值+${amount}` : '心情值已满';
  node.classList.remove('show');
  void node.offsetWidth; // 连戳两下也要重新起飞
  node.classList.add('show');
  window.clearTimeout(moodFloatTimer);
  moodFloatTimer = window.setTimeout(() => node?.classList.remove('show'), 1600);
}

// 拖拽
const LIFT_HOLD_MS = 2000;
let isDragging = false;
let lifted = false;
let holdTimer = 0;
let pointerStart = { x: 0, y: 0 };
let activePointerId: number | undefined;
let dragUpdatePending = false;
let suppressNextClick = false;
let dragBegin: Promise<void> | undefined;

container.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || activePointerId !== undefined) return;
  activePointerId = event.pointerId;
  pointerStart = { x: event.clientX, y: event.clientY };
  container.setPointerCapture(event.pointerId);
  // 按住两秒才算「把人拎起来」：短按仍然只是戳一下，快速拖动也不会一碰就演悬空。
  holdTimer = window.setTimeout(() => {
    holdTimer = 0;
    if (activePointerId === undefined || lifted) return;
    lifted = true;
    isDragging = true;
    dragBegin = window.petAPI?.window.beginDrag() ?? Promise.resolve();
    lastInteractedAt = Date.now();
    setState('held', 120_000);
  }, LIFT_HOLD_MS);
});

container.addEventListener('pointermove', (event) => {
  if (event.pointerId !== activePointerId) return;
  if (!isDragging && exceedsDragThreshold(pointerStart, { x: event.clientX, y: event.clientY })) {
    isDragging = true;
    dragBegin = window.petAPI?.window.beginDrag() ?? Promise.resolve();
    lastInteractedAt = Date.now();
  }
  if (!isDragging) return;
  if (dragUpdatePending) return;
  dragUpdatePending = true;
  // 拖拽跟手不能用 rAF：窗口被判定遮挡时它会被压到 1fps，拖动就一顿一顿的。
  setTimeout(() => {
    void (dragBegin ?? Promise.resolve())
      .then(() => window.petAPI?.window.updateDrag())
      .catch(() => {})
      .finally(() => { dragUpdatePending = false; });
  }, 16);
});

function finishPointer(event: PointerEvent): void {
  if (event.pointerId !== activePointerId) return;
  if (holdTimer) {
    clearTimeout(holdTimer);
    holdTimer = 0;
  }
  if (container.hasPointerCapture(event.pointerId)) container.releasePointerCapture(event.pointerId);
  activePointerId = undefined;
  const dragged = isDragging || lifted;
  isDragging = false;
  lifted = false;
  dragUpdatePending = false;
  if (dragged) {
    suppressNextClick = true;
    void (dragBegin ?? Promise.resolve())
      .then(() => window.petAPI?.window.endDrag())
      .catch(() => {});
    resetToIdle();
  }
  dragBegin = undefined;
}

container.addEventListener('pointerup', finishPointer);
container.addEventListener('pointercancel', finishPointer);

// 右键菜单
container.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.petAPI?.window.showContextMenu().catch(() => {});
});

// 监听状态活动
window.petAPI?.events.onStateActivity((activity: StateActivity) => {
  // 只有真有人来找他才重新计时，他自己溜达和系统弹的东西都不算。
  if (!NON_INTERACTION_KINDS.has(activity.kind)) lastInteractedAt = Date.now();
  if (activity.kind === 'focus-start') focusQuiet = true;
  if (activity.kind === 'focus-done' || activity.kind === 'focus-stop') {
    focusQuiet = false;
    scheduleIdleEvents();
  }
  // 被关掉的动作连主进程送来的也拒收，开关才是真的「不出现」。
  if (activity.stateId && !isMuted(activity.stateId)) {
    setState(activity.stateId, durationFor(activity.stateId, activity.durationMs ?? 0));
    scheduleIdleEvents();
  }
  // 桌宠窗口的音频都内联在模板脚本里（index.ts 这层拿不到），所以只广播动作，
  // 模板认出这个动作就自己配音+出字幕，并 cancel 掉这里的气泡，避免字幕和声音两套说法。
  // kind 也带出去：贴边躲/探头在 spec 里没有对应状态，模板只能靠 kind 认领声音和动画。
  const cancelled = !window.dispatchEvent(new CustomEvent('melvin:activity', {
    detail: { stateId: activity.stateId ?? '', kind: activity.kind, silent: activity.kind.endsWith(':quiet') },
    cancelable: true,
  }));
  if (!cancelled && activity.feedback) {
    showFeedback(activity.feedback);
  }
});

// 初始化
async function init(): Promise<void> {
  try {
    // 动作开关要先拿到再开跑，否则第一次待机就可能播一个已经被关掉的动作。
    try {
      const settings = await window.petAPI?.settings.get();
      if (settings) applyMuted(settings.mutedActions ?? []);
    } catch {
      // 设置读不出来就按全开跑，总比整只桌宠起不来好。
    }
    window.petAPI?.events.onSettings((settings) => applyMuted(settings.mutedActions ?? []));
    // 所有运行素材必须真实解码成功后才能报告 ready。
    const loadedAssets = await Promise.all(expectedAssetNames.map((name) => new Promise<HTMLImageElement>((resolve, reject) => {
      const url = assetMap.get(name);
      if (!url) {
        reject(new Error(`Missing runtime asset: ${name}`));
        return;
      }
      const image = new Image();
      image.onload = () => {
        if (image.naturalWidth <= 0 || image.naturalHeight <= 0) reject(new Error(`Runtime asset has invalid dimensions: ${name}`));
        else resolve(image);
      };
      image.onerror = () => reject(new Error(`Runtime asset failed to decode: ${name}`));
      image.src = url;
    })));
    // 身份母图（512 方形缩略图）只在契约里占一个位，不参与帧尺寸校验。
    const framePx = petSpec.experience.petSizing.framePx;
    const frameAssets = loadedAssets.filter((_image, index) => expectedAssetNames[index] !== petSpec.character.coreAsset);
    const reference = frameAssets[0];
    if (!reference) throw new Error('No runtime animation frames were loaded');
    const invalidSize = frameAssets.find((image) => image.naturalWidth !== framePx || image.naturalHeight !== framePx);
    if (invalidSize) throw new Error(`Runtime frames must be ${framePx}x${framePx}, got ${invalidSize.naturalWidth}x${invalidSize.naturalHeight}`);

    // 素材确认可用后再启动 idle 和动画循环。
    setState('idle');
    // 心情只在变化时被推过来，不主动取一次的话开局永远当成满心情，躺地动画等不到。
    window.petAPI?.interactions.stats().then((current) => { mood = current.mood; }).catch(() => {});
    scheduleIdleEvents();
    setInterval(animate, 33);

    // 报告就绪
    await window.petAPI?.runtime.ready({
      status: 'ready',
      stateId: 'idle',
      frame: petSpec.states.find((s) => s.id === 'idle')?.frames[0] ?? '',
      assetCount: loadedAssets.length,
      expectedAssetCount: expectedAssetNames.length,
      naturalWidth: reference.naturalWidth,
      naturalHeight: reference.naturalHeight,
      petVisible: true,
      ipcReady: true,
    });
  } catch (error) {
    window.petAPI?.runtime.fail({
      message: error instanceof Error ? error.message : String(error),
    }).catch(() => {});
  }
}

init();







