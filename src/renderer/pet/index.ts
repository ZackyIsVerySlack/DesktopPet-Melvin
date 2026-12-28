import spec from '../../../pet-spec.json';
import type { Outfit, PetSpec, StateActivity } from '../../shared/contracts';
import { exceedsDragThreshold } from '../../main/drag';
import { COSMETICS } from '../shared/cosmetics';
import type { Slot } from '../shared/cosmetics';
import { bodyPointsOf } from '../shared/gear';
import { FIST_UNIT, GEAR_ART, GEAR_FIT } from '../shared/gear-fit';
import { PetStateMachine } from './state-machine';
import './index.css';

const petSpec = spec as PetSpec;

const sprite = document.getElementById('pet-sprite') as HTMLImageElement;
const container = document.getElementById('pet-container') as HTMLDivElement;
const feedbackBubble = document.getElementById('feedback-bubble') as HTMLDivElement;
const gearBack = document.getElementById('gear-back') as HTMLDivElement | null;
const gearFront = document.getElementById('gear-front') as HTMLDivElement | null;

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

const stateMachine = new PetStateMachine(petSpec.states, performance.now());
container.dataset.state = stateMachine.currentStateId();
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let blinkTimer: ReturnType<typeof setTimeout> | null = null;
let animationFrame: number | null = null;

// 设置呼吸动画
const breathing = petSpec.motion.breathing;
if (breathing.enabled) {
  document.documentElement.style.setProperty('--breath-period', `${breathing.periodMs}ms`);
  document.documentElement.style.setProperty('--breath-scale-x', `${1 + breathing.scaleX}`);
  document.documentElement.style.setProperty('--breath-scale-y', `${1 + breathing.scaleY}`);
}

// 时装不再按「画面正中间」摆，而是贴着当前这个动作的骨架走：头套上头、衣服套躯干、
// 兵器按握点顶在右拳上并补一小块手背盖住握把，蟹钳则把整只拳头包起来。
// 骨架由 gear.ts 给出（扫 65 张分镜算出来的），GEAR_FIT 说明每件贴哪个部位、多大。
const SLOT_STACK: Slot[] = ['cape', 'shoes', 'armor', 'weapon', 'helmet'];
let currentOutfit: Outfit = {};

function setBox(node: HTMLElement, left: number, top: number, width: number, height: number, rotate: number): void {
  node.style.left = `${left}px`;
  node.style.top = `${top}px`;
  node.style.width = `${width}px`;
  node.style.height = `${height}px`;
  node.style.transform = `rotate(${rotate}deg)`;
}

/** 把图案的 x0..x1 / y0..y1 那块（16 单位 viewBox）对齐到目标矩形，返回外层 div 的盒。 */
function alignArt(art: [number, number, number, number], rect: { left: number; top: number; w: number; h: number }) {
  const spanX = art[2] - art[0];
  const spanY = art[3] - art[1];
  const w = rect.w / (spanX / 16);
  const h = rect.h / (spanY / 16);
  return { left: rect.left - (art[0] / 16) * w, top: rect.top - (art[1] / 16) * h, w, h };
}

function renderGear(): void {
  if (!gearBack || !gearFront) return;
  const side = container.clientHeight;
  const u = (v: number) => (v / 100) * side; // 512 画布百分比 → 像素
  const body = bodyPointsOf(container.dataset.state);
  gearBack.replaceChildren();
  gearFront.replaceChildren();

  for (const slot of SLOT_STACK) {
    const id = currentOutfit[slot];
    if (!id) continue;
    const item = COSMETICS.find((candidate) => candidate.id === id && candidate.slot === slot);
    if (!item) continue;
    const fit = GEAR_FIT[item.id];
    const art = GEAR_ART[item.id];
    if (!fit || !art) continue;

    const node = document.createElement('div');
    node.className = `gear-item gear-${item.id}`;
    node.style.color = item.glow;
    node.innerHTML = item.svg;
    // 图案要铺满目标矩形，不能留着 viewBox 的等比留白。
    node.querySelector('svg')?.setAttribute('preserveAspectRatio', 'none');

    const rotate = fit.rotate ?? 0;
    let host: HTMLElement = gearFront;

    // 头/躯干/脚：以部位框为基准算目标矩形，偏移量算在框的宽高上。
    const frame = (cx: number, top: number, fw: number, fh: number) => {
      const w = u(fw * (fit.w ?? 1));
      const h = u(fh * (fit.h ?? 1));
      return {
        left: u(cx) - w / 2 + u((fit.ox ?? 0) * fw),
        top: u(top) + u((fit.oy ?? 0) * fh),
        w,
        h,
      };
    };
    const place = (rect: { left: number; top: number; w: number; h: number }) => {
      const box = alignArt(art, rect);
      setBox(node, box.left, box.top, box.w, box.h, rotate);
    };

    if (fit.attach === 'head') {
      place(frame(body.headX, body.headTop, body.headW, body.headH));
    } else if (fit.attach === 'torso') {
      place(frame(body.torsoX, body.torsoTop, body.torsoW, body.torsoH));
    } else if (fit.attach === 'back') {
      place(frame(body.torsoX, body.torsoTop, body.torsoW, body.torsoH));
      host = gearBack;
    } else if (fit.attach === 'feet') {
      place(frame(body.feetX, body.feetTop, body.feetW, body.feetH));
    } else if (fit.attach === 'handR' || fit.attach === 'handCoverR') {
      // size 是图案宽度；外层 div 还是完整的 16×16 盒，图案在盒里的位置按 GEAR_ART 扣回来。
      const size = u(fit.size ?? FIST_UNIT);
      const spanX = art[2] - art[0];
      const spanY = art[3] - art[1];
      const boxSide = size / (spanX / 16);
      const artH = (spanY / 16) * boxSide;
      const gripX = u(body.handRX);
      const gripY = u(body.handRY);
      const left = gripX - (fit.holdX ?? 0.5) * size - (art[0] / 16) * boxSide;
      const top = gripY - (fit.holdY ?? 0.5) * artH - (art[1] / 16) * boxSide;
      if (fit.attach === 'handR') {
        setBox(node, left, top, boxSide, boxSide, rotate);
        host.append(node);
        continue;
      }
      setBox(node, gripX - boxSide / 2, gripY - boxSide / 2, boxSide, boxSide, rotate);
    } else {
      continue;
    }
    host.append(node);
  }
}

// 动作一变骨架就变（举手、下蹲、躺平），时装得跟着重贴。
new MutationObserver(() => renderGear()).observe(container, { attributes: true, attributeFilter: ['data-state'] });

// 呼吸动画挂在 img 上，时装层得自己挂一份同参数的，否则人和配饰一胀一缩会脱位。
if (breathing.enabled) {
  gearBack?.classList.add('breathing');
  gearFront?.classList.add('breathing');
}
// 窗口大小会随「大小」设置变，重算而不是按旧像素缩放。
new ResizeObserver(() => renderGear()).observe(container);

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

// 动画循环
function animate(timestamp: number): void {
  const snapshot = stateMachine.tick(timestamp);
  container.dataset.state = snapshot.stateId;
  if (snapshot.stateChanged) {
    const frameUrl = assetMap.get(snapshot.frame);
    if (frameUrl) sprite.src = frameUrl;
  }
  animationFrame = requestAnimationFrame(animate);
}

// 调度空闲事件（眨眼、随机动作）
function scheduleIdleEvents(): void {
  if (blinkTimer) clearTimeout(blinkTimer);
  if (idleTimer) clearTimeout(idleTimer);

  // 随机眨眼
  const blinkDelay = 2000 + Math.random() * 4000;
  blinkTimer = setTimeout(() => {
    if (stateMachine.currentStateId() === 'idle') {
      setState('blink');
    }
    scheduleIdleEvents();
  }, blinkDelay);

  // 随机空闲动作
  const idleMin = petSpec.motion.idleIntervalMs.min;
  const idleMax = petSpec.motion.idleIntervalMs.max;
  const idleDelay = idleMin + Math.random() * (idleMax - idleMin);
  idleTimer = setTimeout(() => {
    // 暂时不实现随机动作，保持 idle
    scheduleIdleEvents();
  }, idleDelay);
}

// 点击事件
container.addEventListener('click', () => {
  if (suppressNextClick) {
    suppressNextClick = false;
    return;
  }
  playSquash();
  setState('happy');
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
  requestAnimationFrame(() => {
    void (dragBegin ?? Promise.resolve())
      .then(() => window.petAPI?.window.updateDrag())
      .catch(() => {})
      .finally(() => { dragUpdatePending = false; });
  });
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

// 小屋里换行头 → 主进程落盘并广播 → 桌宠身上的配饰当场换掉。
window.petAPI?.events.onWardrobe((outfit: Outfit) => {
  currentOutfit = outfit ?? {};
  renderGear();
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
    const reference = loadedAssets[0];
    if (!reference) throw new Error('No runtime assets were loaded');
    const invalidSize = loadedAssets.find((image) => image.naturalWidth !== reference.naturalWidth || image.naturalHeight !== reference.naturalHeight);
    if (invalidSize) throw new Error('Runtime assets do not share one decoded frame size');

    // 素材确认可用后再启动 idle 和动画循环。
    setState('idle');
    scheduleIdleEvents();
    animationFrame = requestAnimationFrame(animate);

    // 开机时先按落盘的衣柜画一遍，免得非要打开小屋才穿上。
    currentOutfit = (await window.petAPI?.wardrobe.get()) ?? {};
    renderGear();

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
