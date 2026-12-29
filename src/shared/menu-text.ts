import type { Lang } from '../renderer/shared/i18n';

/**
 * 主进程用的文案表。渲染层那份 i18n 走 localStorage 和 DOM，主进程没有 window，
 * 只能按 settings.lang 同步取同一条语言，菜单和窗口标题才不会跟界面各说一套。
 */
const MENU: Record<string, { zh: string; en: string }> = {
  'menu.show': { zh: '🐾 显示桌宠', en: '🐾 Show pet' },
  'menu.hide': { zh: '🙈 隐藏桌宠', en: '🙈 Hide pet' },
  'menu.entrance': { zh: '✨ 闪亮登场', en: '✨ Make an entrance' },
  'menu.faceWall': { zh: '🧱 面壁隐居', en: '🧱 Face the wall and hide' },
  'menu.dashboard': { zh: '🏠 打开小屋', en: '🏠 Open his room' },
  'menu.reminder': { zh: '⏰ 添加提醒', en: '⏰ Add a reminder' },
  'menu.pocket': { zh: '📁 打开文件口袋', en: '📁 Open file pocket' },
  'menu.edgeDockOn': { zh: '🫥 贴边自动隐藏：开', en: '🫥 Auto-hide at the edge: On' },
  'menu.edgeDockOff': { zh: '🫥 贴边自动隐藏：关', en: '🫥 Auto-hide at the edge: Off' },
  'menu.clickThroughOn': { zh: '🖱️ 开启鼠标穿透', en: '🖱️ Turn click-through on' },
  'menu.clickThroughOff': { zh: '🖱️ 关闭鼠标穿透', en: '🖱️ Turn click-through off' },
  'menu.hourOn': { zh: '🔔 整点报时：开', en: '🔔 Hourly chime: On' },
'menu.hourOff': { zh: '🔕 整点报时：关', en: '🔕 Hourly chime: Off' },
'menu.roamOn': { zh: '🚶 自由活动：开', en: '🚶 Roam freely: On' },
  'menu.roamOff': { zh: '🚶 自由活动：关', en: '🚶 Roam freely: Off' },
  'menu.focusOn': { zh: '🍅 开始专注（{n} 分钟）', en: '🍅 Start focus ({n} min)' },
  'menu.focusStop': { zh: '⏹️ 结束专注', en: '⏹️ Stop focus' },
  'menu.autoQuietOn': { zh: '🤫 全屏时自动安静：开', en: '🤫 Quiet on fullscreen: On' },
  'menu.autoQuietOff': { zh: '🤫 全屏时自动安静：关', en: '🤫 Quiet on fullscreen: Off' },
  'menu.systemOn': { zh: '🩺 电脑吃紧时吐槽：开', en: '🩺 Comment on system load: On' },
  'menu.systemOff': { zh: '🩺 电脑吃紧时吐槽：关', en: '🩺 Comment on system load: Off' },
  'menu.readAloud': { zh: '🗣️ 朗读选中文字（Ctrl+Alt+R）', en: '🗣️ Read selection (Ctrl+Alt+R)' },
  'menu.quit': { zh: '🚪 退出', en: '🚪 Quit' },
  'window.dashboardTitle': { zh: '{name}的小屋', en: '{name}’s Room' },
  'window.reminderTitle': { zh: '添加提醒', en: 'Add a reminder' },
};

export function menuText(lang: Lang, key: string, vars?: Record<string, string>): string {
  const entry = MENU[key];
  if (!entry) return key;
  let raw = lang === 'en' ? entry.en : entry.zh;
  for (const [name, value] of Object.entries(vars ?? {})) raw = raw.replace(`{${name}}`, value);
  return raw;
}

