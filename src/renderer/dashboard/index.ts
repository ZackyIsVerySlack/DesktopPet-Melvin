import spec from '../../../pet-spec.json';
import type { PetSpec, PetStats, Settings } from '../../shared/contracts';
import { applyStaticText, getLang, onLangChange, pick, setLang, t } from '../shared/i18n';
import type { Lang } from '../shared/i18n';
import { playVoice, setVoiceEnabled, STATE_LINES, EDGE_LINES, VOICE_LINES } from '../shared/voice';
import type { VoiceKey } from '../shared/voice';
import './index.css';

const petSpec = spec as PetSpec;
const assetContext = require.context('../../assets/pet', true, /\.png$/i);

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
  sceneLine: must<HTMLElement>('scene-line'),
  stage: must<HTMLElement>('stage'),
  stageName: must<HTMLElement>('stage-name'),
  stageSprite: must<HTMLImageElement>('stage-sprite'),
  bubble: must<HTMLElement>('bubble'),
  togglePetVisible: must<HTMLElement>('toggle-pet-visible'),
  toggleHour: must<HTMLElement>('toggle-hour'),
  footStats: must<HTMLElement>('foot-stats'),
  toast: must<HTMLElement>('toast'),
  toggleAlwaysOnTop: must<HTMLElement>('toggle-always-on-top'),
  toggleClickThrough: must<HTMLElement>('toggle-click-through'),
  toggleVoice: must<HTMLElement>('toggle-voice'),
  sizeRow: must<HTMLElement>('size-row'),
  langRow: must<HTMLElement>('lang-row'),
  actionList: must<HTMLElement>('action-list'),
  voiceList: must<HTMLElement>('voice-list'),
};

let settings: Settings | null = null;
let stats: PetStats | null = null;
let spriteTimer = 0;
let spriteIndex = 0;
let bubbleTimer = 0;
let toastTimer = 0;
let overrideUntil = 0;
let overrideState = '';

const stateFrameMs = new Map(petSpec.states.map((state) => [state.id, state.frameDurationMs]));
const idleFrameMs = stateFrameMs.get('idle') ?? 700;
const talkTimer = window.setInterval(() => {
  if (Date.now() < overrideUntil) return;
  spriteIndex += 1;
  cycleSprite();
}, idleFrameMs);

/* ---------------- 舞台 ---------------- */

// 屋子里的场景只跟着钟点走：早上在小贩中心，下午在舞池，夜里泡健身房。
const SCENES = [
  { until: 14, scene: 'kopitiam', name: 'Kopitiam 早点摊', nameEn: 'Kopitiam Breakfast Stall' },
  { until: 22, scene: 'zouk', name: 'Zouk 舞池', nameEn: 'Zouk Dance Floor' },
  { until: 30, scene: 'gym', name: 'Gym 健身房', nameEn: 'Gym' },
];

function sceneNow(): (typeof SCENES)[number] {
  const hour = new Date().getHours();
  const key = hour < 6 ? hour + 24 : hour;
  return SCENES.find((item) => key < item.until) ?? SCENES[SCENES.length - 1]!;
}

function desiredState(): string {
  if (overrideState && Date.now() < overrideUntil) return overrideState;
  return 'idle';
}

function cycleSprite(): void {
  const frames = framesOf(desiredState());
  if (frames.length === 0) return;
  el.stageSprite.src = frames[spriteIndex % frames.length] ?? frames[0]!;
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

function renderStage(): void {
  const scene = sceneNow();
  el.stage.dataset.scene = scene.scene;
  el.stageName.textContent = pick(scene.name, scene.nameEn);
  el.sceneLine.textContent = pick(scene.name, scene.nameEn);
  cycleSprite();
}

/* ---------------- 显隐桌宠 ---------------- */

// 一个勾选框管两件事：勾上叫出来（登场动画），取消就面壁再藏起来，不凭空不见。
let petVisible = true;

function setPetVisible(visible: boolean): void {
  animate(visible ? 'show-off' : 'jail', visible ? 6000 : 4200);
  announce(visible ? 'show-off' : 'jail');
  void refreshStats();
}

/** 勾选框只负责发命令，状态等主进程推 visibility 事件回来再摆，免得勾了没生效还显示勾上。 */
function bindPetVisibilityToggle(): void {
  el.togglePetVisible.addEventListener('click', () => {
    if (petVisible) void window.petAPI?.window.faceWallHide();
    else void window.petAPI?.window.showPet();
    setPetVisible(!petVisible);
  });
}

function renderPetVisible(): void {
  el.togglePetVisible.classList.toggle('active', petVisible);
  el.togglePetVisible.setAttribute('aria-checked', String(petVisible));
}

/** 小屋自己放音：桌宠那边接到的是 silent 活动，不会再放一遍。 */
function announce(state: string): void {
  const pool = STATE_LINES[state];
  if (!pool || pool.length === 0) return;
  const key = pool[Math.floor(Math.random() * pool.length)] ?? pool[0]!;
  playVoice(key);
  say(VOICE_LINES[key]);
}

/* ---------------- 动作 / 配音两块清单 ---------------- */

// 顺序即展示顺序：桌宠闲着自己会做的排前面，贴边这类系统动作垫后。整点报时单独一个开关，不进清单。
const ACTION_ROWS: string[] = [
  'happy', 'waving', 'jumping', 'failed', 'notify', 'peek',
  'eat', 'lift', 'dance', 'taunt', 'show-off', 'jail', 'beg',
  'edge-dock', 'edge-peek',
];

function linesOf(key: string): readonly string[] {
  return STATE_LINES[key] ?? EDGE_LINES[key] ?? [];
}

function isMuted(key: string): boolean {
  return (settings?.mutedActions ?? []).includes(key);
}

function toggleAction(key: string): void {
  const next = new Set(settings?.mutedActions ?? []);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  void patchSettings({ mutedActions: [...next] });
}

function buildToggle(key: string): HTMLElement {
  const toggle = document.createElement('div');
  toggle.className = 'toggle';
  toggle.classList.toggle('active', !isMuted(key));
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-checked', String(!isMuted(key)));
  toggle.addEventListener('click', () => toggleAction(key));
  return toggle;
}

function renderActions(): void {
  el.actionList.innerHTML = '';
  for (const key of ACTION_ROWS) {
    if (linesOf(key).length === 0) continue;
    const row = document.createElement('div');
    row.className = 'action-item';

    const name = document.createElement('b');
    name.textContent = t(`action.${key}`);

    row.append(name, buildToggle(key));
    el.actionList.appendChild(row);
  }
  el.toggleHour.classList.toggle('active', !isMuted('hour'));
  el.toggleHour.setAttribute('aria-checked', String(!isMuted('hour')));
}

function renderVoices(): void {
  el.voiceList.innerHTML = '';
  for (const key of ACTION_ROWS) {
    const lines = linesOf(key);
    if (lines.length === 0) continue;
    const row = document.createElement('div');
    row.className = 'voice-item';

    const head = document.createElement('div');
    head.className = 'voice-head';

    const text = document.createElement('div');
    const name = document.createElement('b');
    name.textContent = t(`action.${key}`);
    const note = document.createElement('small');
    note.textContent = t('actions.lines', { n: lines.length });
    text.append(name, note);

    const demo = document.createElement('button');
    demo.className = 'action-demo';
    demo.type = 'button';
    demo.textContent = t('actions.demo');
    demo.addEventListener('click', () => { void demoAction(key, lines); });

    head.append(text, demo);

    const list = document.createElement('ul');
    list.className = 'action-lines';
    for (const lineKey of lines) {
      const item = document.createElement('li');
      item.textContent = VOICE_LINES[lineKey as VoiceKey] ?? lineKey;
      list.appendChild(item);
    }

    row.append(head, list);
    el.voiceList.appendChild(row);
  }
}

/** 演示＝真让桌宠演一遍：动画和这句台词都由桌宠窗口出，小屋不再重复发声。 */
async function demoAction(key: string, lines: readonly string[]): Promise<void> {
  // 整点报时没有对应动作，只能在小屋里放一句，日期不同句也不同，取一句当前钟点的最贴。
  if (key === 'hour') {
    const hourKey = (lines[new Date().getHours() % lines.length] ?? lines[0]!) as VoiceKey;
    playVoice(hourKey);
    say(VOICE_LINES[hourKey]);
    return;
  }
  try {
    await window.petAPI?.preview.play(key);
  } catch {
    // 桌宠窗口没开时退回到小屋自己念，免得按钮像坏的。
    const lineKey = (lines[Math.floor(Math.random() * lines.length)] ?? lines[0]!) as VoiceKey;
    playVoice(lineKey);
    say(VOICE_LINES[lineKey]);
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
  el.toggleVoice.classList.toggle('active', voiceOn);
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
  // 动作清单里的开关也吃同一份设置，改完要一起重画，否则点了看着没反应。
  renderActions();
}

/* ---------------- 脚注 ---------------- */

function renderFoot(): void {
  el.footStats.innerHTML = '';
  if (!stats) return;
  const lines = [
    t('foot.affection', { n: stats.affection }),
    t('foot.mood', { n: stats.mood }),
    t('foot.today', { n: stats.todayInteractions }),
    t('foot.companion', { n: stats.companionMinutes }),
  ];
  for (const text of lines) {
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

/* ---------------- 汇总渲染 ---------------- */

/** 静态文案、页面标题、<html lang> 一起刷；动态块由各自的 render 函数用 t()/pick() 出字。 */
function applyLang(): void {
  const lang: Lang = getLang();
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  document.title = t('app.name');
  applyStaticText();
  renderStage();
}

function renderAll(): void {
  applyLang();
  renderSettings();
  renderActions();
  renderVoices();
  renderFoot();
  renderPetVisible();
}

let voiceOn = true;

function bindEvents(): void {
  must<HTMLButtonElement>('close-btn').addEventListener('click', () => {
    void window.petAPI?.window.hideDashboard();
  });
  el.toggleAlwaysOnTop.addEventListener('click', () => {
    void patchSettings({ alwaysOnTop: !(settings?.alwaysOnTop ?? true) });
  });
  el.toggleClickThrough.addEventListener('click', () => {
    void patchSettings({ clickThrough: !(settings?.clickThrough ?? false) });
  });
  el.toggleVoice.addEventListener('click', () => {
    voiceOn = !voiceOn;
    setVoiceEnabled(voiceOn);
    renderSettings();
    if (voiceOn) {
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
      const next: Lang = button.dataset.lang === 'en' ? 'en' : 'zh';
      setLang(next);
      // 语言要存进设置：右键菜单和托盘在主进程里，只有它能同时切。
      void patchSettings({ lang: next });
    });
  }
  bindPetVisibilityToggle();
  el.toggleHour.addEventListener('click', () => { toggleAction('hour'); });
  el.stageSprite.addEventListener('click', () => {
    animate('happy', 1300);
    announce('happy');
    void refreshStats();
  });
  window.addEventListener('beforeunload', () => {
    window.clearInterval(talkTimer);
  });
}

/* ---------------- 启动 ---------------- */

async function boot(): Promise<void> {
  onLangChange(renderAll);
  bindEvents();
  await loadSettings();
  try {
    petVisible = (await window.petAPI?.window.isPetVisible()) ?? true;
  } catch {
    petVisible = true;
  }
  window.petAPI?.events.onPetVisibility((visible) => {
    petVisible = visible;
    renderPetVisible();
  });
  // 设置里存的语言是权威值：换机器、清 localStorage 之后界面和菜单都还跟着它。
  if (settings && settings.lang !== getLang()) setLang(settings.lang);
  await refreshStats();
  renderAll();
  cycleSprite();
  window.setInterval(renderStage, 60000);
  // 开场招呼挪到第一次真正露脸时再喊，免得隐藏窗口抢在自我介绍前面出声。
  let greeted = false;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !greeted) {
      greeted = true;
      say(VOICE_LINES.greet, 5200);
      playVoice('greet');
    }
  });
}

void boot();
