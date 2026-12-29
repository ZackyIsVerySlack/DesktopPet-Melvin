import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, screen, shell, Tray, type IpcMainInvokeEvent } from 'electron';
import { copyFile, lstat, mkdir, readFile } from 'node:fs/promises';
import { copyFileSync, existsSync, mkdirSync, statfsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import specData from '../pet-spec.json';
import type { FocusStatus, InteractionResult, PetSpec, PetStats, Reminder, RuntimeFailureReport, RuntimeReadyReport, Settings, StateActivity, TypingStatus } from './shared/contracts';
import { assertInteractionId, assertReminderInput, assertRuntimeFailureReport, assertRuntimeReadyReport, assertSettingsPatch, assertStringArray } from './shared/contracts';
import { draggedBounds, snapBounds, type Point, type Rect } from './main/drag';
import { JsonLogger } from './main/logger';
import { atomicWriteJson, uniqueDestination } from './main/persistence';
import { TypingListener } from './main/typing-listener';
import { startSystemWatch, type OpenedWindow, type SystemSignal } from './main/system-watch';
import { shakeWindow } from './main/window-knock';
import { localDateKey, nextReminderDelay, parsePersistedStats, parseReminders, parseSettings, type PersistedStats } from './main/data-validation';
import { readValidatedJson } from './main/persistence';
import { menuText } from './shared/menu-text';
import trayIconPath from './assets/tray/tray-icon.png';

const spec = specData as PetSpec;
type Role = 'pet' | 'reminder' | 'dashboard';
let petWindow: BrowserWindow | undefined;
let reminderWindow: BrowserWindow | undefined;
let dashboardWindow: BrowserWindow | undefined;
let tray: Tray | undefined;
let logger: JsonLogger | undefined;
let settings: Settings;
let reminders: Reminder[] = [];
let stats: PersistedStats;
let sessionStartedAt = Date.now();
let typingStatus: TypingStatus = { enabled: false, reason: 'not-started' };
let isQuitting = false;
let dragSession: { bounds: Rect; cursor: Point } | undefined;
let runtimeRendererReport: RuntimeReadyReport | undefined;
const runtimeReadyRenderers = new Set<Role>();
let runtimeWindowReady = false;
let runtimeCommitted = false;
let fatalExitStarted = false;
let quitPersisting = false;
const roles = new Map<number, Role>();
const reminderTimers = new Map<string, ReturnType<typeof setTimeout>>();
const typingListener = new TypingListener();
const expectedRuntimeAssets = new Set([spec.character.coreAsset, ...spec.states.flatMap((state) => state.frames)]);
const runtimeReadyFile = path.join(process.cwd(), '.build', 'runtime-ready.json');
const runtimeFailureFile = path.join(process.cwd(), '.build', 'runtime-failed.json');
const runtimeEvidenceEnabled = !app.isPackaged || process.env.PET_PREVIEW_MODE === '1';
const e2eMode = process.env.PET_E2E === '1';

if (process.env.PET_E2E_USER_DATA) app.setPath('userData', path.resolve(process.env.PET_E2E_USER_DATA));

// 应用改名叫「Melvin修炼手册」后 userData 目录跟着变，旧目录里的等级和设置得搬过来，
// 否则老用户一升级就变成全新的一级小号。
const legacyUserDataName = 'Melvin称霸日记';
function migrateLegacyUserData(): void {
  try {
    const appData = app.getPath('appData');
    const next = app.getPath('userData');
    const previous = path.join(appData, legacyUserDataName);
    if (path.resolve(next) === path.resolve(previous)) return;
    if (existsSync(path.join(next, 'settings.json'))) return;
    if (!existsSync(previous)) return;
    mkdirSync(next, { recursive: true });
    for (const file of ['settings.json', 'pet-stats.json']) {
      const from = path.join(previous, file);
      if (existsSync(from)) copyFileSync(from, path.join(next, file));
    }
  } catch {
    // 迁移失败不该拦着启动，大不了用默认设置。
  }
}
migrateLegacyUserData();

const defaultSettings: Settings = {
  edgeSnap: spec.features.edgeSnap,
  alwaysOnTop: true,
  typingReaction: spec.features.typingReaction,
  clickThrough: false,
  petScale: spec.experience.petSizing.defaultScale,
  lang: 'zh',
  mutedActions: [],
  freeRoam: true,
  autoQuiet: true,
  systemReactions: true,
};

const defaultStats: PersistedStats = {
  mood: 80,
  todayInteractions: 0,
  totalCompanionMs: 0,
  lastInteractionDate: localDateKey(),
  moodAt: Date.now(),
  firstSeenDate: localDateKey(),
  taps: 0,
  lifts: 0,
  eats: 0,
  focusMaxMinutes: 0,
  moodByDay: {},
};

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (process.env.PET_E2E === '1') {
  (globalThis as typeof globalThis & {
    __PET_E2E__?: {
      snapshot: () => {
        tray: boolean;
        roles: Array<{ role: Role; visible: boolean; destroyed: boolean }>;
        quitting: boolean;
      };
      quit: () => void;
    };
  }).__PET_E2E__ = {
    snapshot: () => ({
      tray: Boolean(tray && !tray.isDestroyed()),
      roles: [petWindow, reminderWindow, dashboardWindow].map((window, index) => ({
        role: (['pet', 'reminder', 'dashboard'] as const)[index]!,
        visible: Boolean(window?.isVisible()),
        destroyed: Boolean(window?.isDestroyed()),
      })),
      quitting: isQuitting,
    }),
    quit: () => {
      isQuitting = true;
      app.quit();
    },
  };
}

function userFile(name: string): string { return path.join(app.getPath('userData'), name); }
function filePocket(): string { return path.join(app.getPath('documents'), spec.app.name); }
function stateForTrigger(trigger: string) { return spec.states.find((state) => state.triggers.includes(trigger)); }

async function verifySourceAssetGate(): Promise<void> {
  if (app.isPackaged) return;
  const reportPath = path.join(process.cwd(), 'qa', 'assets-report.json');
  const report = JSON.parse(await readFile(reportPath, 'utf8')) as {
    passed?: boolean;
    scope?: string;
    assets?: Array<{ frame?: string; ok?: boolean; fileSha256?: string }>;
  };
  if (report.passed !== true || (report.scope ?? 'all') !== 'all') {
    throw new Error('Source preview requires a complete passing qa/assets-report.json');
  }
  const records = new Map((report.assets ?? []).map((record) => [record.frame, record]));
  for (const relative of expectedRuntimeAssets) {
    const record = records.get(relative);
    if (!record?.ok || !record.fileSha256) throw new Error(`Source preview has no passing QA record for ${relative}`);
    const bytes = await readFile(path.join(process.cwd(), 'src', 'assets', 'pet', relative));
    const actual = createHash('sha256').update(bytes).digest('hex');
    if (actual !== record.fileSha256) throw new Error(`Source preview asset changed after QA: ${relative}`);
  }
}

async function writeRuntimeFile(file: string, value: unknown): Promise<void> {
  if (runtimeEvidenceEnabled) await atomicWriteJson(file, value);
}

async function commitRuntimeReady(): Promise<void> {
  if (
    runtimeCommitted
    || !runtimeWindowReady
    || !runtimeRendererReport
    || runtimeReadyRenderers.size !== 3
    || !petWindow
    || petWindow.isDestroyed()
  ) return;
  const report = {
    ...runtimeRendererReport,
    status: 'ready',
    expectedAssetCount: expectedRuntimeAssets.size,
    windowCount: BrowserWindow.getAllWindows().length,
    petVisible: petWindow.isVisible(),
    ipcReady: true,
    renderers: {
      pet: runtimeReadyRenderers.has('pet'),
      dashboard: runtimeReadyRenderers.has('dashboard'),
      reminder: runtimeReadyRenderers.has('reminder'),
    },
    appName: spec.app.name,
    version: spec.app.version,
    timestamp: new Date().toISOString(),
  };
  if (report.windowCount !== 3 || !report.petVisible) throw new Error(`Runtime window gate failed: windows=${report.windowCount}, visible=${report.petVisible}`);
  await logger?.write('info', 'runtime-ready', report);
  await writeRuntimeFile(runtimeReadyFile, report);
  runtimeCommitted = true;
}

async function fatalExit(event: string, error: unknown, details: Record<string, unknown> = {}): Promise<void> {
  if (fatalExitStarted) return;
  fatalExitStarted = true;
  const message = error instanceof Error ? error.message : String(error);
  const report = { status: 'failed', event, message, ...details, timestamp: new Date().toISOString() };
  console.error(event, error);
  try { await writeRuntimeFile(runtimeFailureFile, report); }
  catch (fileError) { console.error('runtime-failure-file-write-failed', fileError); }
  try { await logger?.write('error', event, { message, ...details }); }
  catch (logError) { console.error('structured-log-write-failed', logError); }
  app.exit(1);
}

function assertSender(event: IpcMainInvokeEvent, allowed: Role[]): Role {
  const role = roles.get(event.sender.id);
  if (!role || !allowed.includes(role) || event.senderFrame !== event.sender.mainFrame) throw new Error('Unauthorized IPC sender');
  return role;
}

function registerWindow(window: BrowserWindow, role: Role): BrowserWindow {
  const webContentsId = window.webContents.id;
  roles.set(webContentsId, role);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  window.webContents.on('did-fail-load', (_event, code, description) => {
    void fatalExit(`${role}-window-load-failed`, new Error(description), { code, role });
  });
  window.webContents.on('render-process-gone', (_event, details) => {
    if (isQuitting || details.reason === 'clean-exit' || details.reason === 'killed') {
      void logger?.write('warn', `${role}-renderer-stopped`, { role, reason: details.reason, exitCode: details.exitCode });
      return;
    }
    if (['crashed', 'oom', 'integrity-failure'].includes(details.reason)) {
      void fatalExit(`${role}-renderer-gone`, new Error(details.reason), { role, exitCode: details.exitCode });
      return;
    }
    void logger?.write('warn', `${role}-renderer-gone`, { role, reason: details.reason, exitCode: details.exitCode });
  });
  window.webContents.on('console-message', (details, level, legacyMessage) => {
    const message = details.message || legacyMessage;
    const currentLevel = details.level === 'error' ? 3 : level;
    const fatalMessage = /Content Security Policy|unsafe-eval|Refused to evaluate|Uncaught|Unhandled/i.test(message);
    if (fatalMessage || (!runtimeCommitted && currentLevel >= 3)) {
      void fatalExit(`${role}-renderer-console-error`, new Error(message), { role });
    } else if (currentLevel >= 3) {
      void logger?.write('error', `${role}-renderer-console-error`, { role, message: message.slice(0, 2000) });
    }
  });
  window.on('closed', () => roles.delete(webContentsId));
  return window;
}

function secureWindow(options: Electron.BrowserWindowConstructorOptions, role: Role, preload: string): BrowserWindow {
  return registerWindow(new BrowserWindow({
    ...options,
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
      // 透明置顶窗口会被 Chromium 当成被遮住的窗口，把 rAF 降到 1fps：跑步/呼吸看着像只移动不动腿。
      // 桌宠一直在桌面上，不需要省这点电。
      backgroundThrottling: false,
    },
  }), role);
}

function petSize(): number { return Math.round(spec.experience.petSizing.baseWindowPx * settings.petScale); }

// 留 40px 而不是贴死：贴边判定容差是 28px，贴着摆会被立刻当成「停在边上」缩进屏幕外。
const PET_START_MARGIN_PX = 40;

function placePetBottomRight(): void {
  if (!petWindow || petWindow.isDestroyed()) return;
  const bounds = petWindow.getBounds();
  const work = screen.getPrimaryDisplay().workArea;
  petWindow.setBounds({
    x: work.x + work.width - bounds.width - PET_START_MARGIN_PX,
    y: work.y + work.height - bounds.height - PET_START_MARGIN_PX,
    width: bounds.width,
    height: bounds.height,
  }, false);
}

function applyPetSettings(): void {
  if (!petWindow || petWindow.isDestroyed()) return;
  // 尺寸一变，贴边那套 tucked/peeked 坐标就作废了，先散掉再重算。
  edgeDock = undefined;
  const size = petSize();
  // setSize(size, size, true) 的 animate 在透明无边框窗口上会吞掉缩小（实测 264→176 不动），
  // 只能走 setBounds；顺带以脚底为基准缩放，否则窗口一变小人物会往上跳。
  const current = petWindow.getBounds();
  const area = screen.getDisplayMatching(current).workArea;
  const x = Math.min(Math.max(area.x, current.x + Math.round((current.width - size) / 2)), area.x + area.width - size);
  const y = Math.min(Math.max(area.y, current.y + current.height - size), area.y + area.height - size);
  markSelfMove();
  petWindow.setBounds({ x, y, width: size, height: size });
  petWindow.setAlwaysOnTop(settings.alwaysOnTop);
  petWindow.setIgnoreMouseEvents(settings.clickThrough, { forward: true });
  syncEdgeDock();
}

// 贴边自动隐藏：停在屏幕边缘时缩到只露一条边，鼠标扫到再探头问一句「做莫？」。
// 用定时轮询而不是 pointerenter，是因为躲起来时窗口大半在屏幕外，只有露出的十几像素收得到指针事件。
type EdgeDock = { edge: 'left' | 'right' | 'top'; full: Rect; tucked: Rect; peeked: Rect; out: boolean };
// 8px 太苛刻：拖到边缘附近随手一放，差十几个像素就判不成贴边，用户会觉得「有时候不生效」。
const EDGE_DOCK_TOUCH_PX = 28;
const EDGE_TUCK_VISIBLE_PX = 16;
const EDGE_PEEK_VISIBLE_RATIO = 0.55;
// 一旦藏好，窗口本体在屏幕外一大截，任何再用「离边几像素」来重判都会判成没贴边。
// 所以藏好的位置按「与已知 tucked 位置的距离」认，留 6px 给系统取整。
const EDGE_RECT_TOLERANCE_PX = 6;
// 鼠标贴着屏幕边走过（滚动条、侧栏、窗口边框都在那条线上）不算叫他：停够 260ms 才探头。
const EDGE_HOVER_DWELL_MS = 260;
// 离开后 500ms 才缩回去，快速划过去不会让他一出一收地抖。
const EDGE_LEAVE_BEFORE_TUCK_MS = 500;
let edgeDock: EdgeDock | undefined;
let edgeDockEnabled = true;
let edgeWatch: ReturnType<typeof setInterval> | undefined;
let edgeHoverSince = 0;
let edgeLeaveAt = 0;
// 自己 setBounds 也会触发 move，靠这个时间窗把手动的搬动和自己搬的区分开，否则会自激。
let edgeSelfMoveUntil = 0;
let edgeSyncTimer: ReturnType<typeof setTimeout> | undefined;
function markSelfMove(ms = 600): void { edgeSelfMoveUntil = Date.now() + ms; }

function samePoint(rect: Rect, bounds: Rect, tolerance = EDGE_RECT_TOLERANCE_PX): boolean {
  return Math.abs(rect.x - bounds.x) <= tolerance && Math.abs(rect.y - bounds.y) <= tolerance;
}

function buildDock(edge: EdgeDock['edge'], full: Rect, size: number): EdgeDock {
  const peekVisible = Math.round(size * EDGE_PEEK_VISIBLE_RATIO);
  const tuck = size - EDGE_TUCK_VISIBLE_PX;
  const peek = size - peekVisible;
  if (edge === 'left') {
    return { edge, full, tucked: { ...full, x: full.x - tuck }, peeked: { ...full, x: full.x - peek }, out: false };
  }
  if (edge === 'right') {
    const right = full.x + size;
    return { edge, full, tucked: { ...full, x: right - EDGE_TUCK_VISIBLE_PX }, peeked: { ...full, x: right - peekVisible }, out: false };
  }
  const bottom = full.y;
  return { edge, full, tucked: { ...full, y: bottom - tuck }, peeked: { ...full, y: bottom - peek }, out: false };
}

function computeEdgeDock(): EdgeDock | undefined {
  if (!petWindow || petWindow.isDestroyed() || !edgeDockEnabled) return undefined;
  const bounds = petWindow.getBounds();
  const work = screen.getDisplayMatching(bounds).workArea;
  const size = bounds.width;
  // 已经在 dock 里：窗口只要还待在这三个位置之一，就按原样继续 dock。
  // 少了这一条，任何一次「改尺寸 / 背包同步 / 系统自己挪一下」后的重判都会把 dock 丢掉，窗口留在屏幕外，过一会儿自由活动又把它跑回来。
  if (edgeDock && (samePoint(edgeDock.full, bounds) || samePoint(edgeDock.tucked, bounds) || samePoint(edgeDock.peeked, bounds))) {
    return edgeDock;
  }
  const gaps: Array<[EdgeDock['edge'], number]> = [
    ['left', Math.abs(bounds.x - work.x)],
    ['right', Math.abs(work.x + work.width - (bounds.x + bounds.width))],
    ['top', Math.abs(bounds.y - work.y)],
  ];
  const hit = gaps.filter(([, gap]) => gap <= EDGE_DOCK_TOUCH_PX).sort((a, b) => a[1] - b[1])[0];
  if (!hit) return undefined;
  // full 先吸到边缘上：判进来的容差是 28px，不吸的话「躲起来」会留一条黑缝，看着像没贴住。
  if (hit[0] === 'left') return buildDock('left', { ...bounds, x: work.x }, size);
  if (hit[0] === 'right') return buildDock('right', { ...bounds, x: work.x + work.width - size }, size);
  return buildDock('top', { ...bounds, y: work.y }, size);
}

let edgeAnim: ReturnType<typeof setInterval> | undefined;

/** 逐帧挪窗口做缓动。setBounds 的 animate 参数在透明无边框窗口上等于没有，只能自己画。 */
function animateBounds(target: Rect, durationMs: number): void {
  if (!petWindow || petWindow.isDestroyed()) return;
  if (edgeAnim) clearInterval(edgeAnim);
  const from = petWindow.getBounds();
  if (from.x === target.x && from.y === target.y) return;
  const started = Date.now();
  edgeAnim = setInterval(() => {
    if (!petWindow || petWindow.isDestroyed()) {
      if (edgeAnim) clearInterval(edgeAnim);
      edgeAnim = undefined;
      return;
    }
    const t = Math.min(1, (Date.now() - started) / durationMs);
    const eased = 1 - Math.pow(1 - t, 3);
    markSelfMove();
    petWindow.setBounds({
      x: Math.round(from.x + (target.x - from.x) * eased),
      y: Math.round(from.y + (target.y - from.y) * eased),
      width: target.width,
      height: target.height,
    }, false);
    if (t < 1) return;
    if (edgeAnim) clearInterval(edgeAnim);
    edgeAnim = undefined;
    petWindow.setBounds(target, false);
  }, 16);
}

function peekFromEdge(): void {
  if (!edgeDock || !petWindow || petWindow.isDestroyed() || edgeDock.out) return;
  edgeDock.out = true;
  edgeHoverSince = 0;
  edgeLeaveAt = 0;
  // 先出声再挪窗口：模板那边收到 edge-peek 会同时放「叫我做莫？」和弹跳动画。
  sendActivity({ kind: 'edge-peek', stateId: 'peek', durationMs: 2600 });
  animateBounds(edgeDock.peeked, 320);
  void logger?.write('info', 'edge-peek', { edge: edgeDock.edge, bounds: edgeDock.peeked, cursor: screen.getCursorScreenPoint() });
}

function tuckToEdge(): void {
  if (!edgeDock || !petWindow || petWindow.isDestroyed() || !edgeDock.out) return;
  edgeDock.out = false;
  edgeHoverSince = 0;
  edgeLeaveAt = 0;
  // 躲回去时先喊一句「饿 liǎo，我去 Tapao Mac」，再慢慢滑出去，别一帧消失。
  sendActivity({ kind: 'edge-dock', durationMs: 700 });
  animateBounds(edgeDock.tucked, 420);
  void logger?.write('info', 'edge-tuck', { edge: edgeDock.edge, bounds: edgeDock.tucked });
}

// 鼠标要落在「露在外面的那条」上才算叫他。窗口藏起来后本体大半在屏幕外，
// 拿整块 bounds 判命中会把贴边的滚动条、侧栏也算成「鼠标在桌宠身上」，于是他一天到晚自己弹出来。
function hoverEdgeSliver(): boolean {
  if (!edgeDock || !petWindow || petWindow.isDestroyed()) return false;
  const bounds = petWindow.getBounds();
  const work = screen.getDisplayMatching(bounds).workArea;
  const cursor = screen.getCursorScreenPoint();
  const withinY = cursor.y >= bounds.y && cursor.y <= bounds.y + bounds.height;
  const withinX = cursor.x >= bounds.x && cursor.x <= bounds.x + bounds.width;
  if (edgeDock.edge === 'left') return withinY && cursor.x >= work.x - 1 && cursor.x <= work.x + EDGE_TUCK_VISIBLE_PX;
  if (edgeDock.edge === 'right') {
    const right = work.x + work.width;
    return withinY && cursor.x >= right - EDGE_TUCK_VISIBLE_PX && cursor.x <= right + 1;
  }
  return withinX && cursor.y >= work.y - 1 && cursor.y <= work.y + EDGE_TUCK_VISIBLE_PX;
}

function watchEdgeDock(): void {
  if (edgeWatch) return;
  edgeWatch = setInterval(() => {
    if (!edgeDock || !petWindow || petWindow.isDestroyed()) return;
    const bounds = petWindow.getBounds();
    // 滑动动画没停到位就判，贴边过程本身会被当成「鼠标已经在上面」，一放上去就自己弹出来。
    const settled = samePoint(edgeDock.out ? edgeDock.peeked : edgeDock.tucked, bounds);
    if (!settled) return;
    if (hoverEdgeSliver()) {
      if (!edgeHoverSince) edgeHoverSince = Date.now();
      edgeLeaveAt = 0;
      if (!edgeDock.out && Date.now() - edgeHoverSince >= EDGE_HOVER_DWELL_MS) peekFromEdge();
      return;
    }
    edgeHoverSince = 0;
    if (!edgeDock.out) return;
    if (!edgeLeaveAt) edgeLeaveAt = Date.now();
    if (Date.now() - edgeLeaveAt >= EDGE_LEAVE_BEFORE_TUCK_MS) tuckToEdge();
  }, 120);
}

/**
 * 拖放或改完尺寸后调用：停到边缘就缩回去，离开边缘就恢复正常。
 * announce 只在用户亲手放过去时为 true，否则开机/改尺寸也会突然喊一句「我去 Tapao Mac」。
 */
function syncEdgeDock(announce = false): void {
  if (!petWindow || petWindow.isDestroyed()) return;
  const before = petWindow.getBounds();
  const next = computeEdgeDock();
  edgeDock = next;
  if (!next) return;
  // 已经待在 full/tucked/peeked 三个位置之一就别再吸一次 full 了：
  // 以前每次重判都先把窗口拽回屏幕内再缩回去，改个尺寸或同步一次设置他就弹出来一下，看着像「隐藏时灵时不灵」。
  const known = samePoint(next.full, before) || samePoint(next.tucked, before) || samePoint(next.peeked, before);
  const edge = next.edge;
  if (!known) {
    // 先吸到边缘（full）再滑出去：这样躲起来的过程是一段可见的位移，不像瞬间跳到屏幕外。
    markSelfMove();
    petWindow.setBounds(next.full, false);
    if (announce) sendActivity({ kind: 'edge-dock', durationMs: 700 });
  }
  markSelfMove();
  animateBounds(next.out ? next.peeked : next.tucked, 420);
  void logger?.write('info', 'edge-dock', { edge, tucked: next.tucked, peeked: next.peeked });
  watchEdgeDock();
}

function releaseEdgeDock(): void {
  // 拖拽/唤回时先掐掉正在播的滑动动画，否则它会把窗口又拽回边缘，跟手抢位置。
  if (edgeAnim) { clearInterval(edgeAnim); edgeAnim = undefined; }
  if (!edgeDock || !petWindow || petWindow.isDestroyed()) { edgeDock = undefined; return; }
  markSelfMove();
  petWindow.setBounds(edgeDock.full, false);
  edgeDock = undefined;
}

/**
 * 自由活动：空闲够久就朝鼠标所在位置跑一段。窗口坐标只有主进程动得了，
 * 所以位移在这里做，渲染层只管按 movement:left/right 播跑步帧。
 */
// 走得比原来快一点：80px/s 配跑动作像在滑，160px/s 才看得出是在跑。
const ROAM_SPEED_PX_PER_S = 160;
// 没人搭理的 10 分钟之后才开始自己找事做：开着电脑不摸他，桌宠不该在那儿自己遛弯。
const ROAM_QUIET_BEFORE_MS = 10 * 60_000;
const ROAM_BREATH_MS = { min: 12000, max: 26000 };
// 桌宠自己报上来的「这个动作还要演多久」：只有它知道点击、待机自选动作的时长，主进程拿不到。
let petBusyUntil = 0;
let lastInteractedAt = Date.now();
let roamTimer: ReturnType<typeof setTimeout> | undefined;
let roamStep: ReturnType<typeof setInterval> | undefined;
let roamDirection: 1 | -1 = 1;

function markInteracted(): void {
  lastInteractedAt = Date.now();
  // 刚被戳过就别接着跑：他想安静待着，过一阵子再说。
  if (roamStep) stopRoam('interaction');
}

function scheduleRoam(delayMs?: number): void {
  if (!settings.freeRoam || roamTimer) return;
  const wait = delayMs ?? ROAM_BREATH_MS.min + Math.random() * (ROAM_BREATH_MS.max - ROAM_BREATH_MS.min);
  roamTimer = setTimeout(() => {
    roamTimer = undefined;
    // 他正在吃东西/举铁/被戳，就别这时候开跑：动作演一半被跑步顶掉，看着像卡住了。
    if (Date.now() < petBusyUntil || Date.now() - lastInteractedAt < ROAM_QUIET_BEFORE_MS) {
      scheduleRoam(30_000);
      return;
    }
    startRoam();
  }, wait);
}

function stopRoam(reason: string): void {
  if (roamStep) {
    clearInterval(roamStep);
    roamStep = undefined;
  }
  if (roamTimer) {
    clearTimeout(roamTimer);
    roamTimer = undefined;
  }
  if (reason !== 'done') sendActivity({ kind: 'roam-stop', stateId: 'idle' });
  void logger?.write('info', 'roam-stop', { reason });
  // 自己走到边上不贴边隐藏：躲进去就再也不会自己走出来了，停在边上等着掉头更像个宠物。
  // 收尾那几帧 setBounds 的 move 会在 450ms 后才被判定，这里护住 900ms，别让「跑到边上」被当成「用户把它放到边上」。
  markSelfMove(900);
  scheduleRoam();
}

/** 朝鼠标跑：横向朝指针走，差得远时纵向也挪一点，别让他在鼠标正上方还一本正经横着跑。 */
function startRoam(): void {
  if (!settings.freeRoam || !petWindow || petWindow.isDestroyed() || !petWindow.isVisible()) return;
  if (dragSession || edgeAnim || dropAnim) return scheduleRoam();
  // 已经躲进屏幕边就别自己跑出来了：躲起来是他「睡了」的意思，只有人把鼠标凑过去才探头出来。
  if (edgeDock) return scheduleRoam(60_000);
  if (focusStatus().active || quietForFullscreen) return scheduleRoam(60_000);
  if (Date.now() < petBusyUntil || Date.now() - lastInteractedAt < ROAM_QUIET_BEFORE_MS) return scheduleRoam(30_000);
  const bounds = petWindow.getBounds();
  const cursor = screen.getCursorScreenPoint();
  // 目标屏幕跟着鼠标走：鼠标在副屏上他得跑过去，不能被夹在当前这块屏里原地打转。
  const work = screen.getDisplayNearestPoint(cursor).workArea;
  const minX = work.x;
  const maxX = work.x + work.width - bounds.width;
  const minY = work.y;
  const maxY = work.y + work.height - bounds.height;
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  // 停在鼠标侧边一点，别整只骑在指针上把它盖住。
  const stopGap = Math.round(bounds.width * 0.55);
  const targetCenterX = cursor.x + (cursor.x >= centerX ? stopGap : -stopGap);
  const targetX = Math.min(maxX, Math.max(minX, Math.round(targetCenterX - bounds.width / 2)));
  const targetY = Math.min(maxY, Math.max(minY, bounds.y + Math.round(Math.max(-160, Math.min(160, cursor.y - centerY)))));
  const dx = targetX - bounds.x;
  const dy = targetY - bounds.y;
  if (Math.abs(dx) < 24 && Math.abs(dy) < 8) return scheduleRoam(4000);
  roamDirection = dx >= 0 ? 1 : -1;
  const straight = Math.hypot(dx, dy);
  const travelMs = Math.max(320, Math.round((straight / ROAM_SPEED_PX_PER_S) * 1000));
  sendActivity({ kind: 'roam', stateId: roamDirection === 1 ? 'run-right' : 'run-left', durationMs: travelMs });
  const startX = bounds.x;
  const startY = bounds.y;
  const startedAt = Date.now();
  roamStep = setInterval(() => {
    if (!petWindow || petWindow.isDestroyed() || dragSession) {
      stopRoam('interrupted');
      return;
    }
    const pointer = screen.getCursorScreenPoint();
    const current = petWindow.getBounds();
    // 指针落在身上就当「有人摸他」：停下脚步换回待机，别让人对着一个滑过去的身影点半天点不中。
    if (pointer.x >= current.x && pointer.x <= current.x + current.width && pointer.y >= current.y && pointer.y <= current.y + current.height) {
      stopRoam('touched');
      return;
    }
    const progress = Math.min(1, (Date.now() - startedAt) / travelMs);
    markSelfMove();
    petWindow.setBounds({
      ...current,
      x: Math.round(startX + dx * progress),
      y: Math.round(startY + dy * progress),
    }, false);
    if (progress >= 1) stopRoam('done');
  }, 16);
}

/** 敲窗口的冷却：连着打开一批窗口（解压、IDE、浏览器多标签）会把他变成复读机。 */
const KNOCK_COOLDOWN_MS = 15_000;
const KNOCK_MS = 2600;
// 「多久没人理他才许自己找事做」：正式运行十分钟，验收时用 MELVIN_TEST_IDLE_MS 缩短，不然没法测。
const IDLE_BEFORE_SELF_ACTION_MS = Number(process.env.MELVIN_TEST_IDLE_MS) > 0
  ? Number(process.env.MELVIN_TEST_IDLE_MS)
  : ROAM_QUIET_BEFORE_MS;
const BLOCK_CHECK_MS = Number(process.env.MELVIN_TEST_IDLE_MS) > 0 ? 3000 : 60_000;
let lastKnockAt = 0;
let walkStep: ReturnType<typeof setInterval> | undefined;

/**
 * 敲窗口：桌面上冒出个新窗口就跑过去敲两下，让那扇窗抖一抖。
 * 只在「自由活动开着 + 好久没人理他」时做：这是他闲得发慌才想起来干的事，正干活时满屏跑去敲窗只会碍事。
 */
function knockOpenedWindow(opened: OpenedWindow): void {
  if (!settings.freeRoam || !petWindow || petWindow.isDestroyed() || !petWindow.isVisible()) return;
  if (dragSession || edgeDock || edgeAnim || dropAnim || walkStep) return;
  if (focusStatus().active || quietForFullscreen) return;
  if (Date.now() < petBusyUntil) return;
  if (Date.now() - lastInteractedAt < IDLE_BEFORE_SELF_ACTION_MS) return;
  if (Date.now() - lastKnockAt < KNOCK_COOLDOWN_MS) return;
  const area = screen.getDisplayMatching(opened.rect);
  // 全屏独占的窗口（游戏、投屏、放映）不碰：挪它一下可能把画面弄乱，也多半挪不动。
  const full = opened.rect.width >= area.bounds.width - 8 && opened.rect.height >= area.bounds.height - 8;
  if (full) return;
  if (opened.rect.width < 240 || opened.rect.height < 160) return;
  const bounds = petWindow.getBounds();
  // 站在目标窗口右下角外侧：身子压在窗边、拳头的落点朝左打在窗框上。
  const stand = {
    x: Math.min(area.workArea.x + area.workArea.width - bounds.width,
      Math.max(area.workArea.x, Math.round(opened.rect.x + opened.rect.width - bounds.width * 0.28))),
    y: Math.min(area.workArea.y + area.workArea.height - bounds.height,
      Math.max(area.workArea.y, Math.round(opened.rect.y + opened.rect.height * 0.7 - bounds.height / 2))),
  };
  lastKnockAt = Date.now();
  petBusyUntil = Date.now() + KNOCK_MS + 1500;
  stopRoam('knock');
  void logger?.write('info', 'knock-window', { handle: opened.handle, target: opened.rect, stand });
  walkTo(stand, () => {
    // 站在窗右边，拳头得往左敲：同一套帧镜像出来的 knock-left。
    sendActivity({ kind: 'knock', stateId: 'knock-left', durationMs: KNOCK_MS });
    shakeWindow(opened.handle, KNOCK_MS);
    petBusyUntil = Date.now() + KNOCK_MS;
  });
}

/** 太久没人陪他：他跑到指针上站着不让开，一直要人陪。 */
const BLOCK_MS = 4900;
const BLOCK_HOLD_MS = 20_000;
const BLOCK_COOLDOWN_MS = 10 * 60_000;
let lastBlockAt = 0;

function blockMouse(): void {
  if (!settings.freeRoam || !petWindow || petWindow.isDestroyed() || !petWindow.isVisible()) return;
  if (dragSession || edgeDock || edgeAnim || dropAnim || walkStep) return;
  if (focusStatus().active || quietForFullscreen) return;
  if (Date.now() < petBusyUntil) return;
  if (Date.now() - lastInteractedAt < IDLE_BEFORE_SELF_ACTION_MS) return;
  if (Date.now() - lastBlockAt < BLOCK_COOLDOWN_MS) return;
  const cursor = screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(cursor);
  const bounds = petWindow.getBounds();
  // 他的身子大约在窗口中间偏下，这么摆才能让肚皮正好盖住指针那个点。
  const stand = {
    x: Math.min(area.workArea.x + area.workArea.width - bounds.width,
      Math.max(area.workArea.x, Math.round(cursor.x - bounds.width / 2))),
    y: Math.min(area.workArea.y + area.workArea.height - bounds.height,
      Math.max(area.workArea.y, Math.round(cursor.y - bounds.height * 0.62))),
  };
  lastBlockAt = Date.now();
  petBusyUntil = Date.now() + BLOCK_MS + BLOCK_HOLD_MS;
  stopRoam('block');
  void logger?.write('info', 'block-mouse', { cursor, stand });
  walkTo(stand, () => {
    sendActivity({ kind: 'block', stateId: 'block', durationMs: BLOCK_MS });
  });
}

/** 走过去（不是瞬移）：窗口坐标只有主进程能动，渲染层照着 movement:left/right 播跑步帧。 */
function walkTo(target: Point, onArrive: () => void): void {
  if (!petWindow || petWindow.isDestroyed()) return;
  const bounds = petWindow.getBounds();
  const dx = target.x - bounds.x;
  const dy = target.y - bounds.y;
  if (Math.hypot(dx, dy) < 12) {
    onArrive();
    return;
  }
  const travelMs = Math.max(320, Math.round((Math.hypot(dx, dy) / ROAM_SPEED_PX_PER_S) * 1000));
  sendActivity({ kind: 'roam', stateId: dx >= 0 ? 'run-right' : 'run-left', durationMs: travelMs });
  const startX = bounds.x;
  const startY = bounds.y;
  const startedAt = Date.now();
  walkStep = setInterval(() => {
    if (!petWindow || petWindow.isDestroyed() || dragSession) {
      if (walkStep) clearInterval(walkStep);
      walkStep = undefined;
      return;
    }
    const progress = Math.min(1, (Date.now() - startedAt) / travelMs);
    markSelfMove();
    petWindow.setBounds({
      ...petWindow.getBounds(),
      x: Math.round(startX + dx * progress),
      y: Math.round(startY + dy * progress),
    }, false);
    if (progress >= 1) {
      if (walkStep) clearInterval(walkStep);
      walkStep = undefined;
      onArrive();
    }
  }, 16);
}

function positionAbovePet(window: BrowserWindow): void {
  if (!petWindow) return;
  const petBounds = petWindow.getBounds();
  const target = window.getBounds();
  const workArea = screen.getDisplayMatching(petBounds).workArea;
  const x = Math.min(workArea.x + workArea.width - target.width, Math.max(workArea.x, petBounds.x + Math.round((petBounds.width - target.width) / 2)));
  const preferredY = petBounds.y - target.height - 12;
  const y = preferredY >= workArea.y ? preferredY : Math.min(workArea.y + workArea.height - target.height, petBounds.y + petBounds.height + 12);
  window.setPosition(x, y, false);
}

function createWindows(): void {
  const size = petSize();
  petWindow = secureWindow({
    width: size,
    height: size,
    transparent: true,
    frame: false,
    resizable: false,
    show: false,
    alwaysOnTop: settings.alwaysOnTop,
    skipTaskbar: true,
    hasShadow: false,
    opacity: e2eMode ? 0 : 1,
  }, 'pet', PET_WINDOW_PRELOAD_WEBPACK_ENTRY);
  void petWindow.loadURL(PET_WINDOW_WEBPACK_ENTRY);
  // 拖放到边缘要收起；用 'move' 加防抖而不是只在拖拽结束时判断，系统的窗口移动也算一次。
  petWindow.on('move', () => {
    if (dragSession || Date.now() < edgeSelfMoveUntil || !petWindow?.isVisible()) return;
    if (edgeSyncTimer) clearTimeout(edgeSyncTimer);
    edgeSyncTimer = setTimeout(() => {
      if (!petWindow || petWindow.isDestroyed() || dragSession || Date.now() < edgeSelfMoveUntil) return;
      const bounds = petWindow.getBounds();
      if (edgeDock) {
        // 自己摆的 full/tucked/peeked 也算一次 move，认出来就放过；认不出来说明是用户把它挪走了。
        if (samePoint(edgeDock.full, bounds) || samePoint(edgeDock.tucked, bounds) || samePoint(edgeDock.peeked, bounds)) return;
        void logger?.write('info', 'edge-undock', { bounds });
        edgeDock = undefined;
        // 被挪走之后可能又贴在另一条边上，再判一次，否则会卡在「整只贴在边缘却不隐藏」。
        syncEdgeDock();
        return;
      }
      syncEdgeDock();
    }, 450);
  });
  petWindow.on('show', () => notifyPetVisibility(true));
  petWindow.on('hide', () => notifyPetVisibility(false));
  petWindow.once('ready-to-show', () => {
    applyPetSettings();
    // 别居中：屏幕正中正好压着用户在看的窗口，落到右下角像只蹲在桌边的宠物。
    placePetBottomRight();
    if (e2eMode) petWindow?.showInactive();
    else petWindow?.show();
    runtimeWindowReady = Boolean(petWindow?.isVisible());
    void commitRuntimeReady().catch((error) => fatalExit('runtime-ready-failed', error));
  });
  reminderWindow = secureWindow({
    width: 390,
    height: 360,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    resizable: false,
    alwaysOnTop: true,
    hasShadow: true,
    opacity: e2eMode ? 0 : 1,
  }, 'reminder', REMINDER_WINDOW_PRELOAD_WEBPACK_ENTRY);
  void reminderWindow.loadURL(REMINDER_WINDOW_WEBPACK_ENTRY);
  reminderWindow.on('close', (event) => {
    if (!isQuitting) { event.preventDefault(); reminderWindow?.hide(); }
  });

  dashboardWindow = secureWindow({
    width: 520,
    height: 700,
    minWidth: 480,
    minHeight: 620,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    resizable: true,
    hasShadow: true,
    title: menuText(settings.lang, 'window.dashboardTitle', { name: spec.character.displayName }),
    opacity: e2eMode ? 0 : 1,
  }, 'dashboard', DASHBOARD_WINDOW_PRELOAD_WEBPACK_ENTRY);
  void dashboardWindow.loadURL(DASHBOARD_WINDOW_WEBPACK_ENTRY);
  // 只靠开窗那一刻的 show/hide 事件会漏：小屋若在桌宠已经显示之后才打开，勾选框会一直显示「关」。
  dashboardWindow.webContents.on('did-finish-load', () => {
    notifyPetVisibility(petWindow?.isVisible() === true);
  });
  dashboardWindow.on('close', (event) => {
    if (!isQuitting) { event.preventDefault(); dashboardWindow?.hide(); }
  });
  // 小屋是开机预加载、之后只 show/hide 的：不推一次，脚注会一直停在开机那一刻的数值。
  dashboardWindow.on('show', () => broadcastStats());
}

function dayKeyOffset(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return localDateKey(date);
}

/** 日记里那条心情曲线：最近 7 天每天的平均值，今天还没采样就用此刻的心情顶上。 */
function moodWeek(): Array<{ date: string; mood: number }> {
  const today = localDateKey();
  const week: Array<{ date: string; mood: number }> = [];
  for (let back = 6; back >= 0; back -= 1) {
    const date = dayKeyOffset(back);
    const bucket = stats.moodByDay[date];
    if (date === today) {
      const live = bucket && bucket.count > 0 ? (bucket.sum + stats.mood) / (bucket.count + 1) : stats.mood;
      week.push({ date, mood: Math.round(live) });
      continue;
    }
    week.push({ date, mood: bucket && bucket.count > 0 ? Math.round(bucket.sum / bucket.count) : 0 });
  }
  return week;
}

function companionDays(): number {
  const first = Date.parse(`${stats.firstSeenDate}T00:00:00`);
  if (!Number.isFinite(first)) return 1;
  const today = Date.parse(`${localDateKey()}T00:00:00`);
  return Math.max(1, Math.round((today - first) / 86_400_000) + 1);
}

function publicStats(): PetStats {
  const liveMs = stats.totalCompanionMs + Math.max(0, Date.now() - sessionStartedAt);
  return {
    mood: stats.mood,
    todayInteractions: stats.todayInteractions,
    companionMinutes: Math.floor(liveMs / 60_000),
    lastInteractionDate: stats.lastInteractionDate,
    companionDays: companionDays(),
    taps: stats.taps,
    lifts: stats.lifts,
    eats: stats.eats,
    focusMaxMinutes: stats.focusMaxMinutes,
    moodWeek: moodWeek(),
  };
}

function normalizeStatsDay(): void {
  const today = localDateKey();
  if (stats.lastInteractionDate !== today) {
    stats.todayInteractions = 0;
    stats.lastInteractionDate = today;
  }
}

/** 心情每分钟 -1，关软件那段也补扣；戳一下 +20，满了就封顶。 */
const MOOD_DECAY_PER_MIN = 1;
const MOOD_TAP_GAIN = 20;
const MOOD_LOW_THRESHOLD = 20;

function applyMoodDecay(now = Date.now()): void {
  const minutes = Math.floor((now - stats.moodAt) / 60_000);
  if (minutes <= 0) return;
  stats.moodAt += minutes * 60_000;
  stats.mood = Math.max(0, stats.mood - minutes * MOOD_DECAY_PER_MIN);
}

function bumpMood(amount: number): number {
  const before = stats.mood;
  stats.mood = Math.min(100, Math.max(0, stats.mood + amount));
  return stats.mood - before;
}

async function persistStats(): Promise<void> {
  stats.totalCompanionMs += Math.max(0, Date.now() - sessionStartedAt);
  sessionStartedAt = Date.now();
  await atomicWriteJson(userFile('pet-stats.json'), stats);
}

function broadcastStats(): void {
  const value = publicStats();
  for (const window of [petWindow, reminderWindow, dashboardWindow]) {
    if (window && !window.isDestroyed()) window.webContents.send('pet:stats', value);
  }
}

function sendActivity(activity: StateActivity): void {
  if (petWindow && !petWindow.isDestroyed()) petWindow.webContents.send('state:activity', activity);
}

/* ---------------- 专注模式 ---------------- */

// 番茄钟：桌面窗口的位移只有主进程动得了，所以「专注期间别乱跑、别出声」全在这里压住。
const FOCUS_MINUTES_DEFAULT = 25;
let focusEndsAt = 0;
let focusMinutes = FOCUS_MINUTES_DEFAULT;
let focusTimer: ReturnType<typeof setTimeout> | undefined;
let focusTicker: ReturnType<typeof setInterval> | undefined;

function focusStatus(): FocusStatus {
  const remaining = Math.max(0, focusEndsAt - Date.now());
  return { active: remaining > 0, endsAt: focusEndsAt ? new Date(focusEndsAt).toISOString() : '', minutes: focusMinutes, remainingMs: remaining };
}

function broadcastFocus(): void {
  const value = focusStatus();
  for (const window of [petWindow, reminderWindow, dashboardWindow]) {
    if (window && !window.isDestroyed()) window.webContents.send('focus:status', value);
  }
}

function clearFocusTimers(): void {
  if (focusTimer) clearTimeout(focusTimer);
  if (focusTicker) clearInterval(focusTicker);
  focusTimer = undefined;
  focusTicker = undefined;
}

function beginFocus(minutes: number): FocusStatus {
  const clean = Math.round(minutes);
  if (!Number.isFinite(clean) || clean < 5 || clean > 180) throw new Error('Focus minutes must be between 5 and 180');
  clearFocusTimers();
  focusMinutes = clean;
  focusEndsAt = Date.now() + clean * 60_000;
  // 专注要的是「他安静待在旁边」：停掉溜达、从贴边里叫回来，不然他会在屏幕边上或满桌跑。
  stopRoam('focus');
  releaseEdgeDock();
  markInteracted();
  sendActivity({ kind: 'focus-start', stateId: 'idle', durationMs: 1600 });
  focusTicker = setInterval(broadcastFocus, 30_000);
  focusTimer = setTimeout(finishFocus, clean * 60_000);
  void logger?.write('info', 'focus-start', { minutes: clean });
  broadcastFocus();
  return focusStatus();
}

function finishFocus(): void {
  clearFocusTimers();
  const minutes = focusMinutes;
  focusEndsAt = 0;
  stats.focusMaxMinutes = Math.max(stats.focusMaxMinutes, minutes);
  void persistStats();
  // 结束要「跳起来」+ 出声，安静了一整段之后的这一下才有奖励感。
  sendActivity({ kind: 'focus-done', stateId: 'jumping', durationMs: 4200 });
  void logger?.write('info', 'focus-done', { minutes, best: stats.focusMaxMinutes });
  broadcastFocus();
  broadcastStats();
  scheduleRoam();
}

function endFocus(reason: string): FocusStatus {
  clearFocusTimers();
  focusEndsAt = 0;
  sendActivity({ kind: 'focus-stop' });
  void logger?.write('info', 'focus-stop', { reason });
  broadcastFocus();
  scheduleRoam();
  return focusStatus();
}

/* ---------------- 全屏安静 ---------------- */

let systemSignal: SystemSignal = { fullscreen: false, batteryPercent: null, charging: false };
let quietForFullscreen = false;
// 区分「因为全屏被藏起来」和「用户自己让他面壁」：只有前者退出全屏后自动回来。
let quietHidPet = false;

function applyQuiet(): void {
  // 专注时已经在安静了，全屏开关再折腾一次只会让他忽隐忽现。
  const shouldQuiet = settings.autoQuiet && systemSignal.fullscreen;
  if (shouldQuiet === quietForFullscreen) return;
  quietForFullscreen = shouldQuiet;
  if (shouldQuiet) {
    stopRoam('quiet');
    sendActivity({ kind: 'quiet-on' });
    if (petWindow && !petWindow.isDestroyed() && petWindow.isVisible()) {
      petWindow.hide();
      quietHidPet = true;
    }
  } else {
    sendActivity({ kind: 'quiet-off' });
    if (quietHidPet) {
      quietHidPet = false;
      showPet();
    }
  }
  void logger?.write('info', shouldQuiet ? 'quiet-on' : 'quiet-off', { fullscreen: systemSignal.fullscreen });
}

/* ---------------- 电脑吃紧时的吐槽 ---------------- */

let cpuPrev = { idle: 0, total: 0 };
let cpuHighSamples = 0;
const REACTION_COOLDOWN_MS = { hot: 30 * 60_000, battery: 90 * 60_000, disk: 6 * 60 * 60_000 };
const lastReactionAt: Record<'hot' | 'battery' | 'disk', number> = { hot: 0, battery: 0, disk: 0 };

function sampleCpu(): { idle: number; total: number } {
  let idle = 0;
  let total = 0;
  for (const cpu of os.cpus()) {
    for (const value of Object.values(cpu.times)) total += value;
    idle += cpu.times.idle;
  }
  return { idle, total };
}
cpuPrev = sampleCpu();

function cpuPercent(): number {
  const next = sampleCpu();
  const idleDiff = next.idle - cpuPrev.idle;
  const totalDiff = next.total - cpuPrev.total;
  cpuPrev = next;
  if (totalDiff <= 0) return 0;
  return Math.max(0, Math.min(100, 100 * (1 - idleDiff / totalDiff)));
}

function diskFreeGb(): number {
  try {
    const info = statfsSync(app.getPath('userData'));
    return (info.bavail * info.bsize) / 1e9;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

function react(family: 'hot' | 'battery' | 'disk', kind: string, stateId: string, durationMs: number): void {
  const now = Date.now();
  if (now - lastReactionAt[family] < REACTION_COOLDOWN_MS[family]) return;
  lastReactionAt[family] = now;
  sendActivity({ kind, stateId, durationMs });
  void logger?.write('info', kind, {});
}

function systemTick(): void {
  if (!settings.systemReactions || focusStatus().active || quietForFullscreen) return;
  if (!petWindow || petWindow.isDestroyed() || !petWindow.isVisible() || edgeDock) return;
  if (Date.now() < petBusyUntil) return;
  const cpu = cpuPercent();
  const memory = 1 - os.freemem() / os.totalmem();
  // 单次毛刺不算：连着三分钟都吃紧才开口，否则一编译就骂一遍。
  cpuHighSamples = cpu >= 85 || memory >= 0.92 ? cpuHighSamples + 1 : 0;
  if (cpuHighSamples >= 3) {
    cpuHighSamples = 0;
    react('hot', 'sys-hot', 'failed', 4000);
    return;
  }
  const battery = systemSignal.batteryPercent;
  if (battery !== null && battery <= 20 && !systemSignal.charging) {
    react('battery', 'sys-battery', 'notify', 4000);
    return;
  }
  if (diskFreeGb() < 5) react('disk', 'sys-disk', 'notify', 4000);
}

/* ---------------- 松手落地 ---------------- */

// 拖放的本意是「把他放到这儿」，所以松手只往下沉一小段就停，不一路掉到任务栏：
// 掉得越远越像被扔掉，和他自己的体积感也对不上。
const DROP_SETTLE_PX = 48;
const DROP_SETTLE_MS = 200;
let dropAnim: ReturnType<typeof setInterval> | undefined;
let dropTimers: Array<ReturnType<typeof setTimeout>> = [];

function dropInPlace(): void {
  if (!petWindow || petWindow.isDestroyed()) return;
  const bounds = petWindow.getBounds();
  const work = screen.getDisplayMatching(bounds).workArea;
  const floor = Math.max(work.y, work.y + work.height - bounds.height);
  const targetY = Math.min(bounds.y + DROP_SETTLE_PX, floor);
  const distance = targetY - bounds.y;
  if (distance <= 1) {
    landAfterDrop();
    return;
  }
  const startedAt = Date.now();
  markSelfMove(DROP_SETTLE_MS + 400);
  petBusyUntil = Date.now() + DROP_SETTLE_MS + FELL_MS + BEG_MS + 1200;
  if (dropAnim) clearInterval(dropAnim);
  dropAnim = setInterval(() => {
    if (!petWindow || petWindow.isDestroyed()) {
      if (dropAnim) clearInterval(dropAnim);
      dropAnim = undefined;
      return;
    }
    const t = Math.min(1, (Date.now() - startedAt) / DROP_SETTLE_MS);
    markSelfMove();
    // 平方缓动：起步慢、贴地那一下快，才像被松开手。
    petWindow.setBounds({ ...bounds, y: Math.round(bounds.y + distance * t * t) }, false);
    if (t < 1) return;
    if (dropAnim) clearInterval(dropAnim);
    dropAnim = undefined;
    petWindow.setBounds({ ...bounds, y: targetY }, false);
    landAfterDrop();
  }, 16);
}

const FELL_MS = 2000;
const BEG_MS = 6200;

function landAfterDrop(): void {
  // 只是被「放」下来，不是真摔：摔坐演 2 秒、不配音，接着站起来求饶（求饶那句才有声音）。
  sendActivity({ kind: 'fell', stateId: 'fell', durationMs: FELL_MS });
  void logger?.write('info', 'drop-land', { bounds: petWindow?.getBounds() });
  for (const timer of dropTimers) clearTimeout(timer);
  dropTimers = [
    setTimeout(() => {
      if (!petWindow || petWindow.isDestroyed()) return;
      sendActivity({ kind: 'beg', stateId: 'beg', durationMs: BEG_MS });
      petBusyUntil = Date.now() + BEG_MS;
    }, FELL_MS),
  ];
}
// 动作开关是小屋改的、桌宠和小屋都要立刻跟上：谁改的谁自己已经重绘，这里只负责把新设置推给别的窗口。
function broadcastSettings(): void {
  for (const window of [petWindow, reminderWindow, dashboardWindow]) {
    if (window && !window.isDestroyed()) window.webContents.send('settings:changed', settings);
  }
}

function notifyPetVisibility(visible: boolean): void {
  if (!dashboardWindow || dashboardWindow.isDestroyed()) return;
  dashboardWindow.webContents.send('pet:visibility', visible);
}

function activityForTrigger(trigger: string, kind: string, feedback?: string, durationMs?: number): StateActivity {
  const state = stateForTrigger(trigger);
  return { kind, stateId: state?.id, durationMs, feedback };
}

async function triggerInteraction(id: string, silent = false): Promise<InteractionResult> {
  const interaction = spec.experience.interactions.find((item) => item.id === id);
  if (!interaction || !spec.features.interactions) throw new Error(`Unknown or disabled interaction: ${id}`);
  normalizeStatsDay();
  stats.todayInteractions += 1;
  markInteracted();
  if (roamStep) stopRoam('interaction');
  const feedback = interaction.feedback[Math.floor(Math.random() * interaction.feedback.length)] ?? interaction.label;
  await persistStats();
  const result: InteractionResult = { interaction, feedback, stats: publicStats() };
  // 谁按的谁出声：小屋按的由小屋自己放音，桌宠只演动作，否则同一句话会叠成两轨。
  // kind 里带 :quiet 是因为 StateActivity 的字段被模板契约锁着，加不了新属性。
  sendActivity({ kind: silent ? 'interaction:quiet' : 'interaction', stateId: interaction.stateId, durationMs: interaction.durationMs, feedback });
  broadcastStats();
  return result;
}

/** 从托盘/二开实例叫回桌宠时，别让他还缩在屏幕边上。 */
function showPet(): void {
  if (!petWindow || petWindow.isDestroyed()) return;
  releaseEdgeDock();
  if (e2eMode) petWindow.showInactive();
  else petWindow.show();
}

function showReminderComposer(): void {
  if (!spec.features.reminders || !reminderWindow) return;
  positionAbovePet(reminderWindow);
  if (e2eMode) reminderWindow.showInactive();
  else {
    reminderWindow.show();
    reminderWindow.focus();
  }
  reminderWindow.webContents.send('reminder:compose');
}

function showDashboard(): void {
  if (!spec.features.dashboard || !dashboardWindow) return;
  dashboardWindow.center();
  if (e2eMode) dashboardWindow.showInactive();
  else {
    dashboardWindow.show();
    dashboardWindow.focus();
  }
  broadcastStats();
}

/**
 * 显隐桌宠两条路：闪亮登场是「叫出来给你看」，面壁隐居是「先演完面壁再消失」。
 * 直接 hide() 会让人物凭空消失，用户明确要求隐藏也要走动画。
 */
async function entranceFromMenu(): Promise<void> {
  showPet();
  await triggerInteraction('show-off');
}

function faceWallThenHide(): void {
  if (!petWindow || petWindow.isDestroyed() || !petWindow.isVisible()) return;
  const jail = spec.experience.interactions.find((item) => item.stateId === 'jail');
  const wait = (jail?.durationMs ?? 1600) + 260;
  void triggerInteraction('visit-jail');
  setTimeout(() => {
    if (!petWindow || petWindow.isDestroyed()) return;
    petWindow.hide();
  }, wait);
}

function menuLabel(key: string): string {
  return menuText(settings.lang, key);
}

// 整点报时在开关列表里和普通动作共用 mutedActions，一处关掉主进程、桌宠、小屋全都停。
function toggleHourlyChime(): void {
  const muted = new Set(settings.mutedActions ?? []);
  if (muted.has('hour')) muted.delete('hour');
  else muted.add('hour');
  void saveSettings({ ...settings, mutedActions: [...muted] });
}

function buildPetMenu(): Electron.MenuItemConstructorOptions[] {
  const items: Electron.MenuItemConstructorOptions[] = [];
  items.push({ label: menuLabel('menu.entrance'), click: () => void entranceFromMenu() });
  items.push({ label: menuLabel('menu.faceWall'), click: () => faceWallThenHide() });
  if (spec.features.reminders) items.push({ label: menuLabel('menu.reminder'), click: showReminderComposer });
  items.push({
    label: focusStatus().active
      ? menuLabel('menu.focusStop')
      : menuText(settings.lang, 'menu.focusOn', { n: String(FOCUS_MINUTES_DEFAULT) }),
    click: () => {
      if (focusStatus().active) endFocus('menu');
      else beginFocus(FOCUS_MINUTES_DEFAULT);
    },
  });
  if (spec.features.dashboard) items.push({ label: menuLabel('menu.dashboard'), click: showDashboard });
  if (spec.features.filePocket) items.push({ label: menuLabel('menu.pocket'), click: () => void openPocket() });
  items.push({ type: 'separator' });
  items.push({
    label: menuLabel(edgeDockEnabled ? 'menu.edgeDockOn' : 'menu.edgeDockOff'),
    click: () => {
      edgeDockEnabled = !edgeDockEnabled;
      if (edgeDockEnabled) syncEdgeDock();
      else releaseEdgeDock();
    },
  });
  items.push({
    label: menuLabel(settings.clickThrough ? 'menu.clickThroughOff' : 'menu.clickThroughOn'),
    click: () => void saveSettings({ ...settings, clickThrough: !settings.clickThrough }),
  });
  items.push({
    label: menuLabel((settings.mutedActions ?? []).includes('hour') ? 'menu.hourOff' : 'menu.hourOn'),
    click: toggleHourlyChime,
  });
  items.push({
    label: menuLabel(settings.freeRoam ? 'menu.roamOn' : 'menu.roamOff'),
    click: () => void saveSettings({ ...settings, freeRoam: !settings.freeRoam }),
  });
  items.push({
    label: menuLabel(settings.autoQuiet ? 'menu.autoQuietOn' : 'menu.autoQuietOff'),
    click: () => void saveSettings({ ...settings, autoQuiet: !settings.autoQuiet }),
  });
  return items;
}

function trayMenuItems(): Electron.MenuItemConstructorOptions[] {
  return [
    { label: menuLabel('menu.show'), click: () => void entranceFromMenu() },
    { label: menuLabel('menu.faceWall'), click: () => faceWallThenHide() },
    { label: menuLabel('menu.dashboard'), click: showDashboard },
    {
      label: focusStatus().active
        ? menuLabel('menu.focusStop')
        : menuText(settings.lang, 'menu.focusOn', { n: String(FOCUS_MINUTES_DEFAULT) }),
      click: () => {
        if (focusStatus().active) endFocus('tray');
        else beginFocus(FOCUS_MINUTES_DEFAULT);
        createTrayMenuRefresh();
      },
    },
    { type: 'separator' },
    {
      label: menuLabel(settings.autoQuiet ? 'menu.autoQuietOn' : 'menu.autoQuietOff'),
      click: () => void saveSettings({ ...settings, autoQuiet: !settings.autoQuiet }),
    },
    {
      label: menuLabel(settings.systemReactions ? 'menu.systemOn' : 'menu.systemOff'),
      click: () => void saveSettings({ ...settings, systemReactions: !settings.systemReactions }),
    },
    {
      label: menuLabel(settings.clickThrough ? 'menu.clickThroughOff' : 'menu.clickThroughOn'),
      click: () => void saveSettings({ ...settings, clickThrough: !settings.clickThrough }),
    },
    { type: 'separator' },
    { label: menuLabel('menu.quit'), click: () => { isQuitting = true; app.quit(); } },
  ];
}

function createTray(): void {
  if (!spec.features.tray) return;
  const resolvedTrayIconPath = path.resolve(__dirname, trayIconPath);
  const trayImage = nativeImage.createFromPath(resolvedTrayIconPath);
  if (trayImage.isEmpty()) throw new Error(`Tray icon is empty: ${resolvedTrayIconPath}`);
  tray = new Tray(trayImage.resize({ width: 32, height: 32, quality: 'best' }));
  tray.setToolTip(spec.app.name);
  tray.setContextMenu(Menu.buildFromTemplate(trayMenuItems()));
  tray.on('click', () => petWindow?.isVisible() ? faceWallThenHide() : void entranceFromMenu());
}

async function saveSettings(next: Settings): Promise<Settings> {
  const freeRoamChanged = next.freeRoam !== settings.freeRoam;
  settings = next;
  await atomicWriteJson(userFile('settings.json'), settings);
  applyPetSettings();
  restartTypingListener();
  createTrayMenuRefresh();
  broadcastSettings();
  // 关掉自由活动就得当场停住；重新打开则从现在开始重新算空闲。
  if (freeRoamChanged) {
    if (settings.freeRoam) scheduleRoam();
    else if (roamStep || roamTimer) stopRoam('free-roam-off');
  }
  // 切语言是全局的：窗口标题也得跟着换，不然英文界面配一个中文标题栏。
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    dashboardWindow.setTitle(menuText(settings.lang, 'window.dashboardTitle', { name: spec.character.displayName }));
  }
  return settings;
}

function createTrayMenuRefresh(): void {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate(trayMenuItems()));
}

function broadcastTypingStatus(): void {
  for (const window of [petWindow, reminderWindow, dashboardWindow]) {
    if (window && !window.isDestroyed()) window.webContents.send('typing:status', typingStatus);
  }
}

function restartTypingListener(): void {
  typingListener.stop();
  typingStatus = typingListener.start(settings.typingReaction, () => {
    const state = stateForTrigger('typing:activity');
    sendActivity({ kind: 'typing', stateId: state?.id, durationMs: 500 });
  });
  broadcastTypingStatus();
  void logger?.write(typingStatus.enabled ? 'info' : 'warn', 'typing-listener-status', typingStatus as unknown as Record<string, unknown>);
}

function clearReminderTimer(id: string): void {
  const timer = reminderTimers.get(id);
  if (timer) clearTimeout(timer);
  reminderTimers.delete(id);
}

function scheduleReminder(reminder: Reminder): void {
  clearReminderTimer(reminder.id);
  const delay = nextReminderDelay(reminder.dueAt);
  reminderTimers.set(reminder.id, setTimeout(() => {
    reminderTimers.delete(reminder.id);
    if (Date.parse(reminder.dueAt) > Date.now()) {
      scheduleReminder(reminder);
      return;
    }
    if (reminderWindow) {
      positionAbovePet(reminderWindow);
      if (e2eMode) reminderWindow.showInactive();
      else {
        reminderWindow.show();
        reminderWindow.focus();
      }
      reminderWindow.webContents.send('reminder:due', reminder);
    }
    const state = stateForTrigger('reminder:due');
    sendActivity({ kind: 'notify', stateId: state?.id, durationMs: 1800, feedback: reminder.text });
  }, delay));
}

async function persistReminders(): Promise<void> {
  await atomicWriteJson(userFile('reminders.json'), reminders);
}

async function openPocket(): Promise<void> {
  if (!spec.features.filePocket) throw new Error('File pocket is disabled');
  const directory = filePocket();
  await mkdir(directory, { recursive: true });
  const failure = await shell.openPath(directory);
  if (failure) throw new Error(failure);
}

function registerIpc(): void {
  if (process.env.PET_E2E === '1') {
    ipcMain.handle('runtime:e2e-snapshot', (event) => {
      assertSender(event, ['pet', 'dashboard', 'reminder']);
      return (globalThis as typeof globalThis & {
        __PET_E2E__?: { snapshot: () => unknown };
      }).__PET_E2E__?.snapshot();
    });
    ipcMain.handle('runtime:e2e-quit', (event) => {
      assertSender(event, ['pet', 'dashboard', 'reminder']);
      setTimeout(() => {
        isQuitting = true;
        app.quit();
      }, 0);
    });
  }
  ipcMain.handle('runtime:renderer-ready', async (event, payload: unknown) => {
    const role = assertSender(event, ['pet', 'dashboard', 'reminder']);
    if (
      !payload
      || typeof payload !== 'object'
      || !('role' in payload)
      || payload.role !== role
      || !('bootstrapComplete' in payload)
      || payload.bootstrapComplete !== true
    ) {
      throw new TypeError('Invalid renderer-ready report');
    }
    runtimeReadyRenderers.add(role);
    await commitRuntimeReady();
  });
  ipcMain.handle('runtime:renderer-failed', async (event, payload: unknown) => {
    const role = assertSender(event, ['pet', 'dashboard', 'reminder']);
    const message = payload && typeof payload === 'object' && 'message' in payload && typeof payload.message === 'string'
      ? payload.message.slice(0, 2000)
      : 'Unknown renderer bootstrap failure';
    await fatalExit(`${role}-renderer-bootstrap-failed`, new Error(message), { role });
  });
  ipcMain.handle('runtime:ready', async (event, report: unknown) => {
    assertSender(event, ['pet']);
    assertRuntimeReadyReport(report);
    const state = spec.states.find((item) => item.id === report.stateId);
    if (!state || !state.frames.includes(report.frame)) throw new Error('Runtime report references an unknown state/frame pair');
    if (report.assetCount !== expectedRuntimeAssets.size) throw new Error(`Runtime asset count mismatch: ${report.assetCount}/${expectedRuntimeAssets.size}`);
    if (report.naturalWidth !== spec.experience.petSizing.framePx || report.naturalHeight !== spec.experience.petSizing.framePx) throw new Error(`Runtime frame must be ${spec.experience.petSizing.framePx}x${spec.experience.petSizing.framePx}, got ${report.naturalWidth}x${report.naturalHeight}`);
    runtimeRendererReport = report;
    await commitRuntimeReady();
  });
  ipcMain.handle('runtime:fail', async (event, report: unknown) => {
    assertSender(event, ['pet']);
    assertRuntimeFailureReport(report);
    await fatalExit('renderer-runtime-failed', new Error(report.message), report as unknown as Record<string, unknown>);
  });
  ipcMain.handle('settings:get', (event) => { assertSender(event, ['pet', 'reminder', 'dashboard']); return settings; });
  ipcMain.handle('settings:update', async (event, patch: unknown) => {
    assertSender(event, ['dashboard']);
    assertSettingsPatch(patch);
    return saveSettings(parseSettings({ ...settings, ...patch }));
  });
  ipcMain.handle('reminders:list', (event) => { assertSender(event, ['dashboard', 'reminder']); return reminders; });
  ipcMain.handle('reminders:save', async (event, input: unknown) => {
    assertSender(event, ['dashboard', 'reminder']);
    assertReminderInput(input);
    const reminder: Reminder = { id: randomUUID(), text: input.text.trim(), dueAt: new Date(input.dueAt).toISOString(), createdAt: new Date().toISOString() };
    reminders.push(reminder);
    await persistReminders();
    scheduleReminder(reminder);
    return reminder;
  });
  ipcMain.handle('reminders:remove', async (event, id: unknown) => {
    assertSender(event, ['dashboard']);
    if (typeof id !== 'string' || id.length > 100) throw new TypeError('Invalid reminder id');
    const oldLength = reminders.length;
    reminders = reminders.filter((item) => item.id !== id);
    clearReminderTimer(id);
    await persistReminders();
    return oldLength !== reminders.length;
  });
  ipcMain.handle('interactions:list', (event) => { assertSender(event, ['pet', 'dashboard']); return spec.experience.interactions; });
  ipcMain.handle('interactions:stats', (event) => { assertSender(event, ['pet', 'dashboard']); normalizeStatsDay(); return publicStats(); });
  ipcMain.handle('interactions:trigger', async (event, id: unknown) => {
    assertSender(event, ['pet', 'dashboard']);
    assertInteractionId(id);
    return triggerInteraction(id, event.sender !== petWindow?.webContents);
  });
  // 小屋的「演示」按钮：只把动作递给桌宠窗口，动画和台词都在那边出，小屋不重复发声。
  ipcMain.handle('state:preview', (event, stateId: unknown) => {
    assertSender(event, ['dashboard']);
    if (typeof stateId !== 'string' || !/^[a-z][a-z0-9-]*$/.test(stateId)) return;
    if (stateId === 'edge-dock' || stateId === 'edge-peek') {
      sendActivity({ kind: stateId, durationMs: 2600 });
      return;
    }
    const state = spec.states.find((candidate) => candidate.id === stateId);
    if (!state) return;
    sendActivity({ kind: 'preview', stateId: state.id, durationMs: 8000 });
  });
  ipcMain.handle('focus:start', (event, minutes: unknown) => {
    assertSender(event, ['pet', 'dashboard', 'reminder']);
    if (typeof minutes !== 'number' || !Number.isFinite(minutes)) throw new TypeError('Invalid focus minutes');
    return beginFocus(minutes);
  });
  ipcMain.handle('focus:stop', (event) => {
    assertSender(event, ['pet', 'dashboard', 'reminder']);
    return endFocus('manual');
  });
  ipcMain.handle('focus:status', (event) => {
    assertSender(event, ['pet', 'dashboard', 'reminder']);
    return focusStatus();
  });
  ipcMain.handle('files:put', async (event, paths: unknown) => {
    assertSender(event, ['pet']);
    if (!spec.features.filePocket) throw new Error('File pocket is disabled');
    assertStringArray(paths);
    const destination = filePocket();
    await mkdir(destination, { recursive: true });
    const result = { copied: [] as string[], failed: [] as Array<{ source: string; reason: string }> };
    for (const source of paths) {
      try {
        if (!(await lstat(source)).isFile()) throw new Error('Only regular files are accepted');
        const target = await uniqueDestination(destination, path.basename(source));
        await copyFile(source, target);
        result.copied.push(target);
      } catch (error) {
        result.failed.push({ source, reason: error instanceof Error ? error.message : String(error) });
      }
    }
    return result;
  });
  ipcMain.handle('files:open-pocket', async (event) => { assertSender(event, ['pet', 'dashboard']); await openPocket(); });
  ipcMain.handle('window:drag-begin', (event) => {
    assertSender(event, ['pet']);
    if (!petWindow || !spec.features.drag) return;
    // 从贴边隐藏里拖出来，先把窗口整个拉回屏内，否则拖的是半截身子。
    if (roamStep) stopRoam('drag');
    releaseEdgeDock();
    dragSession = { bounds: petWindow.getBounds(), cursor: screen.getCursorScreenPoint() };
  });
  ipcMain.handle('window:drag-update', (event) => {
    assertSender(event, ['pet']);
    if (!petWindow || !dragSession) return;
    petWindow.setBounds(draggedBounds(dragSession.bounds, dragSession.cursor, screen.getCursorScreenPoint()), false);
  });
  ipcMain.handle('window:drag-end', (event) => {
    assertSender(event, ['pet']);
    if (!petWindow || !dragSession) return;
    dragSession = undefined;
    if (settings.edgeSnap) {
      const point = screen.getCursorScreenPoint();
      const workArea = screen.getDisplayNearestPoint(point).workArea;
      // 不能带动画：animate=true 时 setBounds 立刻返回、窗口还在路上，紧随其后的判边读到的是半路坐标，
      // 「丢到边上却没缩回去」多半就是这一步丢了。
      petWindow.setBounds(snapBounds(petWindow.getBounds(), workArea), false);
      const dock = computeEdgeDock();
      if (dock) {
        const state = stateForTrigger('window:edge-snap');
        sendActivity({ kind: 'edge-snap', stateId: state?.id, durationMs: 900 });
        syncEdgeDock(true);
        return;
      }
    }
    // 没丢到边上就是放置：原地轻轻沉一下，摔坐 2 秒再起来求饶。
    dropInPlace();
  });
  ipcMain.handle('window:show-context-menu', (event) => {
    assertSender(event, ['pet']);
    if (petWindow) Menu.buildFromTemplate(buildPetMenu()).popup({ window: petWindow });
  });
  ipcMain.handle('window:show-reminder', (event) => { assertSender(event, ['pet', 'dashboard']); showReminderComposer(); });
  ipcMain.handle('window:show-dashboard', (event) => { assertSender(event, ['pet']); showDashboard(); });
  ipcMain.handle('window:hide-reminder', (event) => { assertSender(event, ['reminder']); reminderWindow?.hide(); });
  ipcMain.handle('window:hide-dashboard', (event) => { assertSender(event, ['dashboard']); dashboardWindow?.hide(); });
  ipcMain.handle('window:hide-pet', (event) => { assertSender(event, ['pet', 'dashboard']); petWindow?.hide(); });
  ipcMain.handle('window:show-pet', (event) => { assertSender(event, ['dashboard', 'reminder']); void entranceFromMenu(); });
  ipcMain.handle('window:face-wall-hide', (event) => { assertSender(event, ['dashboard']); faceWallThenHide(); });
  ipcMain.handle('window:pet-visible', (event) => { assertSender(event, ['dashboard']); return Boolean(petWindow?.isVisible()); });
  // send 不是 invoke：桌宠每切一次状态都会报一声，不该为它多等一个回包。
  ipcMain.on('runtime:pet-state', (event, stateId: unknown, durationMs: unknown) => {
    if (event.sender !== petWindow?.webContents) return;
    if (typeof stateId !== 'string') return;
    const ms = typeof durationMs === 'number' && Number.isFinite(durationMs) ? durationMs : 0;
    petBusyUntil = Date.now() + Math.max(0, ms);
    // 日记里的「举铁/吃东西」次数：自主动作由桌宠自己挑，主进程只能从这条回报里数。
    if (stateId === 'lift' || stateId === 'lift2') stats.lifts += 1;
    else if (stateId === 'eat') stats.eats += 1;
  });
  // 被戳：心情 +20，头上那个「心情值+N」用返回值，数值和实际涨幅永远一致。
  ipcMain.handle('runtime:interacted', async (event) => {
    assertSender(event, ['pet']);
    normalizeStatsDay();
    applyMoodDecay();
    const gained = bumpMood(MOOD_TAP_GAIN);
    stats.todayInteractions += 1;
    stats.taps += 1;
    // 戳贴在屏幕边上的他等于「叫他出来」：不解除贴边就只会在屏幕外演动画。
    if (edgeDock) releaseEdgeDock();
    markInteracted();
    await persistStats();
    broadcastStats();
    return gained;
  });
}

async function initialize(): Promise<void> {
  await verifySourceAssetGate();
  logger = new JsonLogger(userFile('logs/app.jsonl'));
  settings = await readValidatedJson(userFile('settings.json'), defaultSettings, parseSettings);
  reminders = await readValidatedJson(userFile('reminders.json'), [] as Reminder[], parseReminders);
  stats = await readValidatedJson(userFile('pet-stats.json'), defaultStats, parsePersistedStats);
  normalizeStatsDay();
  applyMoodDecay();
  sessionStartedAt = Date.now();
  registerIpc();
  await logger.write('info', 'main-initializing', { platform: process.platform, arch: process.arch, version: spec.app.version, schemaVersion: spec.schemaVersion });
  createWindows();
  createTray();
  reminders.forEach((reminder) => {
    // 过期的提醒不在开机时补弹：用户开机看到「添加提醒」自己蹦出来，会当成 bug。
    if (Date.parse(reminder.dueAt) > Date.now()) scheduleReminder(reminder);
  });
  restartTypingListener();
  startMoodTicker();
  scheduleRoam();
  // E2E 里不跑这些外壳进程：测试要的是确定性，不能被「用户桌面上有没有全屏窗口」影响。
  if (!e2eMode) {
    watchDispose = startSystemWatch((signal) => {
      systemSignal = signal;
      applyQuiet();
    }, knockOpenedWindow);
    systemTicker = setInterval(systemTick, 60_000);
    // 挡鼠标不是对新窗口的反应，得自己盯着「多久没人理他」，一分钟看一次够用。
    blockTicker = setInterval(blockMouse, BLOCK_CHECK_MS);
  }
}

let watchDispose: (() => void) | undefined;
let systemTicker: ReturnType<typeof setInterval> | undefined;
let blockTicker: ReturnType<typeof setInterval> | undefined;

/** 心情每分钟 -1：只广播不落盘太勤，每 5 分钟才写一次文件，退出时反正会写。 */
let moodTicker: ReturnType<typeof setInterval> | undefined;
let moodBeatsSincePersist = 0;

function startMoodTicker(): void {
  if (moodTicker) clearInterval(moodTicker);
  moodTicker = setInterval(() => {
    applyMoodDecay();
    sampleMoodDay();
    broadcastStats();
    moodBeatsSincePersist += 1;
    if (moodBeatsSincePersist >= 5) {
      moodBeatsSincePersist = 0;
      void persistStats();
    }
  }, 60_000);
}

/** 每分钟记一次心情采样，日记那条曲线才画得出来；只留最近 30 天，文件不会越滚越大。 */
function sampleMoodDay(): void {
  const today = localDateKey();
  const bucket = stats.moodByDay[today] ?? { sum: 0, count: 0 };
  bucket.sum += stats.mood;
  bucket.count += 1;
  stats.moodByDay[today] = bucket;
  const keepFrom = dayKeyOffset(29);
  for (const day of Object.keys(stats.moodByDay)) {
    if (day < keepFrom) delete stats.moodByDay[day];
  }
}

if (hasSingleInstanceLock) {
  app.on('second-instance', () => {
    if (!petWindow || petWindow.isDestroyed()) return;
    showPet();
  });
  app.whenReady().then(() => {
    if (e2eMode) app.dock?.hide();
    return initialize();
  }).catch((error) => { void fatalExit('initialize-failed', error); });
} else {
  app.exit(0);
}

app.on('window-all-closed', () => { /* tray app stays alive */ });
app.on('before-quit', (event) => {
  isQuitting = true;
  typingListener.stop();
  globalShortcut.unregisterAll();
  watchDispose?.();
  watchDispose = undefined;
  if (systemTicker) clearInterval(systemTicker);
  systemTicker = undefined;
  if (blockTicker) clearInterval(blockTicker);
  blockTicker = undefined;
  clearFocusTimers();
  for (const timer of dropTimers) clearTimeout(timer);
  dropTimers = [];
  if (dropAnim) clearInterval(dropAnim);
  dropAnim = undefined;
  for (const timer of reminderTimers.values()) clearTimeout(timer);
  reminderTimers.clear();
  if (quitPersisting || !stats) return;
  event.preventDefault();
  quitPersisting = true;
  void persistStats()
    .catch((error) => logger?.write('error', 'persist-stats-on-quit-failed', { message: error instanceof Error ? error.message : String(error) }))
    .finally(() => app.exit(0));
});
app.on('render-process-gone', (_event, webContents, details) => {
  if (isQuitting || details.reason === 'clean-exit' || details.reason === 'killed') return;
  if (['crashed', 'oom', 'integrity-failure'].includes(details.reason)) {
    // 桌宠渲染进程崩了只重建它自己：进程挂掉就整只退出，用户看到的是「软件自己关了」。
    if (webContents === petWindow?.webContents && recoverPetRenderer()) return;
    void fatalExit('render-process-gone', new Error(details.reason), { webContentsId: webContents.id, exitCode: details.exitCode });
  } else {
    void logger?.write('warn', 'render-process-gone', { webContentsId: webContents.id, reason: details.reason, exitCode: details.exitCode });
  }
});

// 崩溃重建最多三分钟三次，防止素材坏了之后无限崩溃-重启打转。
const petRecoveries: number[] = [];
function recoverPetRenderer(): boolean {
  const now = Date.now();
  while (petRecoveries.length > 0 && now - petRecoveries[0]! > 3 * 60_000) petRecoveries.shift();
  if (petRecoveries.length >= 3) return false;
  petRecoveries.push(now);
  void logger?.write('warn', 'pet-renderer-recovering', { attempt: petRecoveries.length });
  if (petWindow && !petWindow.isDestroyed()) petWindow.webContents.reload();
  return true;
}

process.on('uncaughtException', (error) => {
  void fatalExit('uncaught-exception', error, { stack: error.stack });
});
process.on('unhandledRejection', (reason) => {
  const error = reason instanceof Error ? reason : new Error(String(reason));
  void fatalExit('unhandled-rejection', error, { stack: error.stack });
});





