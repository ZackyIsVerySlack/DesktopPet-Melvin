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

// 切换状态
function setState(stateId: string, durationMs?: number): void {
  if (!stateMachine.start(stateId, performance.now(), durationMs)) return;
  const snapshot = stateMachine.tick(performance.now());
  container.dataset.state = snapshot.stateId;
  const frameUrl = assetMap.get(snapshot.frame);
  if (frameUrl) sprite.src = frameUrl;
}

// 模板脚本只能听见主进程发的活动，自己触发的动作要主动喊一声，配音才不会断。
function announceState(stateId: string): void {
  window.dispatchEvent(new CustomEvent('melvin:activity', { detail: { stateId, kind: 'ambient' } }));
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

// 闲着的时候自己找事做：吃两只鸡腿、举几下铁，别的都是小动作。
// durationMs 给足，让一轮手脚动作演完，不像闪一下就收。
const AMBIENT_ACTIONS: Array<{ id: string; durationMs: number; voice: boolean }> = [
  { id: 'eat', durationMs: 7600, voice: true },
  { id: 'lift', durationMs: 7200, voice: true },
  { id: 'waving', durationMs: 1400, voice: false },
  { id: 'jumping', durationMs: 1100, voice: false },
  { id: 'happy', durationMs: 1300, voice: false },
  { id: 'levelup', durationMs: 1600, voice: false },
].filter((action) => stateById.has(action.id));

// 戳他时随机挑一个：多数是随便乐一下，偶尔跳两步舞或者开口嘲讽。
const TAP_ACTIONS: Array<{ id: string; durationMs: number; weight: number }> = [
  { id: 'happy', durationMs: 1300, weight: 4 },
  { id: 'dance', durationMs: 6200, weight: 3 },
  { id: 'taunt', durationMs: 5600, weight: 3 },
].filter((action) => stateById.has(action.id));

// 眨眼和自己找事做各走各的定时器：以前共用一个调度函数，眨眼每次都会把「待会干点啥」的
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
  const idleMin = petSpec.motion.idleIntervalMs.min;
  const idleMax = petSpec.motion.idleIntervalMs.max;
  idleTimer = setTimeout(() => {
    // 一个人待着别只有呼吸：偶尔吃口东西、举两下铁，像 petdex 那些宠物自己找事做。
    if (stateMachine.currentStateId() === 'idle' && Math.random() < 0.6) {
      const action = AMBIENT_ACTIONS[Math.floor(Math.random() * AMBIENT_ACTIONS.length)];
      if (action) {
        setState(action.id, action.durationMs);
        if (action.voice) announceState(action.id);
      }
    }
    scheduleAmbient();
  }, idleMin + Math.random() * (idleMax - idleMin));
}

function scheduleIdleEvents(): void {
  scheduleBlink();
  scheduleAmbient();
}

function pickTapAction(): { id: string; durationMs: number } {
  const total = TAP_ACTIONS.reduce((sum, action) => sum + action.weight, 0);
  let roll = Math.random() * total;
  for (const action of TAP_ACTIONS) {
    roll -= action.weight;
    if (roll <= 0) return action;
  }
  return TAP_ACTIONS[TAP_ACTIONS.length - 1] ?? { id: 'happy', durationMs: 1300 };
}

// 点击事件
container.addEventListener('click', () => {
  if (suppressNextClick) {
    suppressNextClick = false;
    return;
  }
  playSquash();
  const action = pickTapAction();
  setState(action.id, action.durationMs);
  scheduleIdleEvents();
});

// 拖拽
let isDragging = false;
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
});

container.addEventListener('pointermove', (event) => {
  if (event.pointerId !== activePointerId) return;
  if (!isDragging && exceedsDragThreshold(pointerStart, { x: event.clientX, y: event.clientY })) {
    isDragging = true;
    dragBegin = window.petAPI?.window.beginDrag() ?? Promise.resolve();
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
  if (container.hasPointerCapture(event.pointerId)) container.releasePointerCapture(event.pointerId);
  activePointerId = undefined;
  const dragged = isDragging;
  isDragging = false;
  dragUpdatePending = false;
  if (dragged) {
    suppressNextClick = true;
    void (dragBegin ?? Promise.resolve())
      .then(() => window.petAPI?.window.endDrag())
      .catch(() => {});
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
  if (activity.stateId) {
    setState(activity.stateId, activity.durationMs);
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


