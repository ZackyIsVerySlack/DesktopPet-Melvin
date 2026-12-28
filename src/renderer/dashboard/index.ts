import spec from '../../../pet-spec.json';
import type { InteractionSpec, PetSpec, PetStats, Settings } from '../../shared/contracts';
import { applyStaticText, getLang, onLangChange, pick, setLang, t } from '../shared/i18n';
import type { Lang } from '../shared/i18n';
import { playVoice, setVoiceEnabled, VOICE_LINES, CLICK_LINES, TRAIN_LINES, pickLine, type VoiceKey } from '../shared/voice';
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
  actionRow: must<HTMLElement>('action-row'),
  footStats: must<HTMLElement>('foot-stats'),
  toast: must<HTMLElement>('toast'),
  toggleAlwaysOnTop: must<HTMLElement>('toggle-always-on-top'),
  toggleClickThrough: must<HTMLElement>('toggle-click-through'),
  toggleVoice: must<HTMLElement>('toggle-voice'),
  sizeRow: must<HTMLElement>('size-row'),
  langRow: must<HTMLElement>('lang-row'),
};

let settings: Settings | null = null;
let interactions: InteractionSpec[] = [];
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

/* ---------------- 互动 ---------------- */

/** 互动按钮名写在 spec 里只有中文，英文名放这儿，spec 结构就不用为翻译多开字段。 */
const INTERACTION_LABEL_EN: Record<string, string> = {
  'show-off': 'Strike a Pose',
  'visit-jail': 'Corner Time',
};

const INTERACTION_VOICE: Record<string, VoiceKey> = {
  'show-off': TRAIN_LINES.equip,
  'visit-jail': 'jail',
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
      animate(interaction.stateId, interaction.durationMs + 600);
      const key = INTERACTION_VOICE[interaction.id] ?? 'greet';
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
  renderFoot();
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
      setLang(button.dataset.lang === 'en' ? 'en' : 'zh');
    });
  }
  el.stageSprite.addEventListener('click', () => {
    const key = pickLine(CLICK_LINES);
    animate('happy', 1600);
    playVoice(key);
    say(VOICE_LINES[key]);
    void window.petAPI?.interactions.trigger('show-off');
    void refreshStats();
  });
  window.addEventListener('beforeunload', () => {
    window.clearInterval(talkTimer);
  });
}

/* ---------------- 启动 ---------------- */

async function boot(): Promise<void> {
  onLangChange(renderAll);
  try {
    interactions = (await window.petAPI?.interactions.list()) ?? [];
  } catch {
    interactions = [];
  }
  bindEvents();
  renderActions();
  await loadSettings();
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
