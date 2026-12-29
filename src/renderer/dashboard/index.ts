import type { FocusStatus, PetStats, Settings } from '../../shared/contracts';
import { applyStaticText, getLang, onLangChange, setLang, t } from '../shared/i18n';
import type { Lang } from '../shared/i18n';
import { playVoice, setVoiceEnabled, STATE_LINES, EDGE_LINES, VOICE_LINES } from '../shared/voice';
import type { VoiceKey } from '../shared/voice';
import './index.css';

function must<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing element #${id}`);
  return node as T;
}

const el = {
  togglePetVisible: must<HTMLElement>('toggle-pet-visible'),
  toggleFreeRoam: must<HTMLElement>('toggle-free-roam'),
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
  focusClock: must<HTMLElement>('focus-clock'),
  toggleFocus: must<HTMLElement>('toggle-focus'),
  focusRow: must<HTMLElement>('focus-row'),
  diaryGrid: must<HTMLElement>('diary-grid'),
  moodChart: must<HTMLElement>('mood-chart'),
  toggleAutoQuiet: must<HTMLElement>('toggle-auto-quiet'),
  toggleSystem: must<HTMLElement>('toggle-system'),
};

let settings: Settings | null = null;
let stats: PetStats | null = null;
let toastTimer = 0;
let voiceOn = true;

function toast(text: string): void {
  el.toast.textContent = text;
  el.toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.toast.hidden = true;
  }, 2200);
}

/* ---------------- 显隐桌宠 ---------------- */

// 一个勾选框管两件事：勾上叫出来（登场动画），取消就面壁再藏起来，不凭空不见。
let petVisible = true;

function setPetVisible(visible: boolean): void {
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
}

/* ---------------- 动作 / 配音两块清单 ---------------- */

// 顺序即展示顺序：桌宠闲着自己会做的排前面，贴边这类系统动作垫后。整点报时单独一个开关，不进清单。
const ACTION_ROWS: string[] = [
  'happy', 'happy2', 'happy3', 'waving', 'jumping', 'failed', 'notify', 'peek',
  'eat', 'lift', 'lift2', 'dance', 'dance2',
  'taunt', 'taunt2', 'taunt3', 'taunt4',
  'show-off', 'showoff2', 'jail', 'held', 'beg', 'fell',
  'edge-dock', 'edge-peek',
];

// 心情驱动的那句台词只列出来给人看，不给开关：关掉它等于把「心情低」这个状态关掉。
const VOICE_ONLY_ROWS: string[] = ['bored'];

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
  for (const key of [...ACTION_ROWS, ...VOICE_ONLY_ROWS]) {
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
    return;
  }
  try {
    await window.petAPI?.preview.play(key);
  } catch {
    // 桌宠窗口没开时退回到小屋自己念，免得按钮像坏的。
    const lineKey = (lines[Math.floor(Math.random() * lines.length)] ?? lines[0]!) as VoiceKey;
    playVoice(lineKey);
  }
}

/* ---------------- 专注模式 ---------------- */

let focusStatus: FocusStatus | null = null;
let focusMinutes = 25;

function renderFocusClock(): void {
  const active = focusStatus?.active ?? false;
  el.toggleFocus.classList.toggle('active', active);
  el.toggleFocus.setAttribute('aria-checked', String(active));
  const remaining = active && focusStatus ? Math.max(0, Date.parse(focusStatus.endsAt) - Date.now()) : focusMinutes * 60_000;
  const minutes = Math.floor(remaining / 60_000);
  const seconds = Math.floor((remaining % 60_000) / 1000);
  el.focusClock.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  el.focusClock.classList.add('focus-clock');
}

async function startFocus(minutes: number): Promise<void> {
  focusMinutes = minutes;
  for (const button of Array.from(el.focusRow.querySelectorAll<HTMLButtonElement>('[data-focus-min]'))) {
    button.classList.toggle('active', Number(button.dataset.focusMin) === minutes);
  }
  try {
    focusStatus = (await window.petAPI?.focus.start(minutes)) ?? focusStatus;
  } catch {
    toast(t('toast.settingsFail'));
  }
  renderFocusClock();
}

async function stopFocus(): Promise<void> {
  try {
    focusStatus = (await window.petAPI?.focus.stop()) ?? focusStatus;
  } catch {
    toast(t('toast.settingsFail'));
  }
  renderFocusClock();
}

/* ---------------- 陪伴日记 ---------------- */

function renderDiary(): void {
  el.diaryGrid.innerHTML = '';
  el.moodChart.innerHTML = '';
  if (!stats) return;
  const cards: Array<{ value: string; label: string }> = [
    { value: String(stats.companionDays), label: t('diary.days') },
    { value: t('diary.minutes', { n: stats.companionMinutes }), label: t('diary.companion') },
    { value: String(stats.taps), label: t('diary.taps') },
    { value: String(stats.lifts), label: t('diary.lifts') },
    { value: String(stats.eats), label: t('diary.eats') },
    { value: t('diary.minutes', { n: stats.focusMaxMinutes }), label: t('diary.focusMax') },
  ];
  for (const card of cards) {
    const node = document.createElement('div');
    node.className = 'diary-card';
    const value = document.createElement('b');
    value.textContent = card.value;
    const label = document.createElement('small');
    label.textContent = card.label;
    node.append(value, label);
    el.diaryGrid.appendChild(node);
  }
  const week = stats.moodWeek ?? [];
  for (const day of week) {
    const column = document.createElement('div');
    column.className = day.mood > 0 ? 'mood-bar' : 'mood-bar is-empty';
    const bar = document.createElement('i');
    // 没有采样的那天画一根 4% 的短柱，别画成零高让人以为崩了。
    bar.style.height = `${day.mood > 0 ? Math.max(6, day.mood) : 4}%`;
    bar.title = `${day.date} · ${day.mood > 0 ? day.mood : t('diary.noData')}`;
    const label = document.createElement('span');
    label.textContent = day.date.slice(5);
    column.append(bar, label);
    el.moodChart.appendChild(column);
  }
  if (week.every((day) => day.mood <= 0)) {
    const hint = document.createElement('div');
    hint.className = 'diary-hint';
    hint.textContent = t('diary.trendHint');
    el.moodChart.appendChild(hint);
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
  el.toggleFreeRoam.classList.toggle('active', settings?.freeRoam ?? true);
  el.toggleFreeRoam.setAttribute('aria-checked', String(settings?.freeRoam ?? true));
  el.toggleAutoQuiet.classList.toggle('active', settings?.autoQuiet ?? true);
  el.toggleAutoQuiet.setAttribute('aria-checked', String(settings?.autoQuiet ?? true));
  el.toggleSystem.classList.toggle('active', settings?.systemReactions ?? true);
  el.toggleSystem.setAttribute('aria-checked', String(settings?.systemReactions ?? true));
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
  renderDiary();
  renderFocusClock();
}

/* ---------------- 汇总渲染 ---------------- */

/** 静态文案、页面标题、<html lang> 一起刷；动态块由各自的 render 函数用 t()/pick() 出字。 */
function applyLang(): void {
  const lang: Lang = getLang();
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  document.title = t('app.name');
  applyStaticText();
}

function renderAll(): void {
  applyLang();
  renderSettings();
  renderActions();
  renderVoices();
  renderFoot();
  renderPetVisible();
}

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
  el.toggleFreeRoam.addEventListener('click', () => {
    void patchSettings({ freeRoam: !(settings?.freeRoam ?? true) });
  });
  el.toggleAutoQuiet.addEventListener('click', () => {
    void patchSettings({ autoQuiet: !(settings?.autoQuiet ?? true) });
  });
  el.toggleSystem.addEventListener('click', () => {
    void patchSettings({ systemReactions: !(settings?.systemReactions ?? true) });
  });
  el.toggleFocus.addEventListener('click', () => {
    if (focusStatus?.active) void stopFocus();
    else void startFocus(focusMinutes);
  });
  for (const button of Array.from(el.focusRow.querySelectorAll<HTMLButtonElement>('[data-focus-min]'))) {
    button.addEventListener('click', () => {
      const minutes = Number(button.dataset.focusMin);
      if (!Number.isFinite(minutes)) return;
      // 已经在专注就按新时长重开，改时间这件事上「再点一下」比先进设置更符合直觉。
      if (focusStatus?.active) void startFocus(minutes);
      else {
        focusMinutes = minutes;
        renderFocusClock();
        for (const other of Array.from(el.focusRow.querySelectorAll<HTMLButtonElement>('[data-focus-min]'))) {
          other.classList.toggle('active', other === button);
        }
      }
    });
  }
  el.toggleVoice.addEventListener('click', () => {
    voiceOn = !voiceOn;
    setVoiceEnabled(voiceOn);
    renderSettings();
    if (voiceOn) playVoice('greet');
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
  // 脚注只在 boot 时取过一次，戳桌宠加的心情到不了这里：跟主进程广播走。
  window.petAPI?.events.onStats((next) => {
    stats = next;
    renderFoot();
  });
  // 设置里存的语言是权威值：换机器、清 localStorage 之后界面和菜单都还跟着它。
  if (settings && settings.lang !== getLang()) setLang(settings.lang);
  try {
    focusStatus = (await window.petAPI?.focus.status()) ?? null;
  } catch {
    focusStatus = null;
  }
  window.petAPI?.events.onFocusStatus((next) => {
    focusStatus = next;
    renderFocusClock();
  });
  // 倒计时是本地时钟推进的，主进程只在开始/结束时推一次状态。
  window.setInterval(renderFocusClock, 1000);
  await refreshStats();
  renderAll();
  // 开场招呼挪到第一次真正露脸时再喊，免得隐藏窗口抢在自我介绍前面出声。
  let greeted = false;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    void refreshStats();
    if (!greeted) {
      greeted = true;
      playVoice('greet');
    }
  });
}

void boot();



