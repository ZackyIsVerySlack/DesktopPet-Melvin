export type Lang = 'zh' | 'en';

const STORAGE_KEY = 'melvin-lang';

interface Entry {
  zh: string;
  en: string;
}

/** UI 文案表：中英成对写在一起，渲染代码里只出现 key，切语言不必到处埋 if。 */
const STRINGS: Record<string, Entry> = {
  'app.name': { zh: 'Melvin修炼手册', en: 'Melvin Training Handbook' },
  'app.tagline': { zh: '吃、举铁、讲废话', en: 'Eat, lift, talk nonsense' },
  'topbar.close': { zh: '收起小屋', en: 'Hide dashboard' },

  'pet.title': { zh: '桌宠显示', en: 'Show the pet' },
  'pet.show': { zh: '在桌面显示 Melvin', en: 'Keep Melvin on the desktop' },
  'pet.showDesc': { zh: '关掉他就面壁藏起来', en: 'Off: he faces the wall and hides' },
  'pet.hint': { zh: '右键桌宠也有', en: 'Also on the pet’s right-click' },
  'pet.entrance': { zh: '闪亮登场', en: 'Make an entrance' },
  'pet.faceWall': { zh: '面壁隐居', en: 'Face the wall' },

  'settings.title': { zh: '小屋设置', en: 'Settings' },
  'settings.language': { zh: '界面语言', en: 'UI language' },
  'settings.languageDesc': { zh: '整个软件都跟着切，含右键菜单', en: 'Whole app, right-click menu included' },
  'settings.onTop': { zh: '置顶显示', en: 'Always on top' },
  'settings.onTopDesc': { zh: '桌宠一直压在最上面', en: 'Pet stays above other windows' },
  'settings.clickThrough': { zh: '鼠标穿透', en: 'Click-through' },
  'settings.clickThroughDesc': { zh: '点他就点不到，纯看', en: 'Clicks pass through — view only' },
  'settings.voice': { zh: '新加坡腔配音', en: 'Singlish voice' },
  'settings.voiceDesc': { zh: '每个动作一句，整点报一次钟点', en: 'One line per action, clock on the hour' },
  'settings.size': { zh: '桌宠大小', en: 'Pet size' },
  'settings.sizeDesc': { zh: '桌面那个小窗口', en: 'The little desktop window' },

  'actions.title': { zh: '动作', en: 'Actions' },
  'focus.title': { zh: '专注模式', en: 'Focus mode' },
  'focus.hint': { zh: '专注时他不吵也不跑', en: 'He stays quiet and still' },
  'focus.desc': { zh: '开始后他安静待在旁边，结束时跳起来叫你休息', en: 'He waits quietly, then jumps up when time is up' },
  'focus.length': { zh: '专注时长', en: 'Session length' },
  'focus.lengthDesc': { zh: '按番茄钟的节奏来', en: 'Pomodoro-style sessions' },
  'focus.min5': { zh: '5 分钟', en: '5 min' },
  'focus.min25': { zh: '25 分钟', en: '25 min' },
  'focus.min45': { zh: '45 分钟', en: '45 min' },
  'diary.title': { zh: '陪伴日记', en: 'Companion diary' },
  'diary.hint': { zh: '只记在这台电脑上', en: 'Stored on this PC only' },
  'diary.days': { zh: '陪伴天数', en: 'Days together' },
  'diary.companion': { zh: '累计陪伴', en: 'Total time' },
  'diary.taps': { zh: '被戳次数', en: 'Pokes' },
  'diary.lifts': { zh: '举铁次数', en: 'Lifts' },
  'diary.eats': { zh: '吃东西次数', en: 'Meals' },
  'diary.focusMax': { zh: '最长一次专注', en: 'Longest focus' },
  'diary.minutes': { zh: '{n} 分钟', en: '{n} min' },
  'diary.noData': { zh: '没记录', en: 'no data' },
  'diary.trendHint': { zh: '从今天开始每天记一次心情', en: 'Mood records daily from today' },
  'settings.autoQuiet': { zh: '全屏时自动安静', en: 'Quiet on fullscreen' },
  'settings.autoQuietDesc': { zh: '看片、开会、打游戏时他闭嘴并躲起来', en: 'He mutes and hides during fullscreen apps' },
  'settings.systemReactions': { zh: '电脑吃紧时吐槽', en: 'Comment on system load' },
  'settings.systemReactionsDesc': { zh: 'CPU 高、电量低、磁盘满时他会念叨', en: 'He speaks up when CPU, battery or disk is in trouble' },
  'actions.hourDesc': { zh: '每小时报一次钟点', en: 'Announces the clock every hour' },
  'settings.freeRoam': { zh: '自由活动', en: 'Roam freely' },
  'settings.freeRoamDesc': { zh: '打开后他会朝鼠标自己跑过去', en: 'He runs toward the cursor' },
  'actions.hint': { zh: '关掉的动作不会再出现', en: 'Off means it never shows up' },
  'voice.title': { zh: '配音', en: 'Voice lines' },
  'voice.hint': { zh: '每行是这个动作会说的话', en: 'Every line this action can say' },
  'actions.lines': { zh: '{n} 句台词', en: '{n} line(s)' },
  'actions.demo': { zh: '演示', en: 'Play' },
  'action.happy': { zh: '乐一下', en: 'Chuckle' },
  'action.waving': { zh: '打招呼挥手', en: 'Wave hello' },
  'action.jumping': { zh: '原地跳', en: 'Jump' },
  'action.failed': { zh: '垂头丧气', en: 'Sulk' },
  'action.levelup': { zh: '欢呼庆祝', en: 'Cheer' },
  'action.notify': { zh: '提醒你', en: 'Nudge you' },
  'action.peek': { zh: '贴边偷看', en: 'Peek from the edge' },
  'action.eat': { zh: '吃东西', en: 'Eating' },
  'action.lift': { zh: '举铁', en: 'Weightlifting' },
  'action.dance': { zh: '跳舞', en: 'Dancing' },
  'action.taunt': { zh: '嘲讽吐槽', en: 'Taunting' },
  'action.show-off': { zh: '闪亮登场', en: 'Make an entrance' },
  'action.jail': { zh: '面壁思过', en: 'Facing the wall' },
  'action.beg': { zh: '被放下后求饶', en: 'Begging after being put down' },
  'action.held': { zh: '被拎起来', en: 'Held up by the collar' },
  'action.fell': { zh: '被放下时摔坐', en: 'Sits down when put down' },
  'action.bored': { zh: '无聊躺地上', en: 'Lying around, bored' },
  // 尾部数字是同一个动作的第二、第三种姿势：一句台词一段专属动画，所以各要各的名字。
  'action.happy2': { zh: '被戳叉腰瞪人', en: 'Hands on hips, glaring' },
  'action.happy3': { zh: '卷袖要举铁', en: 'Rolling sleeves up' },
  'action.taunt2': { zh: '摊手耸肩', en: 'Shrugging it off' },
  'action.taunt3': { zh: '捏鼻嫌弃', en: 'Pinching his nose' },
  'action.taunt4': { zh: '抱臂摇头', en: 'Arms crossed, shaking head' },
  'action.dance2': { zh: '侧身摆手舞', en: 'Side-step shuffle' },
  'action.lift2': { zh: '秀二头肌', en: 'Flexing a bicep' },
  'action.showoff2': { zh: '整理领口', en: 'Sorting his collar' },
  'action.edge-dock': { zh: '贴边躲起来', en: 'Tuck into the edge' },
  'action.edge-peek': { zh: '被叫回来', en: 'Peek back out' },
  'action.hour': { zh: '整点报时', en: 'Clock on the hour' },

  'size.mini': { zh: '迷你', en: 'Mini' },
  'size.normal': { zh: '标准', en: 'Normal' },
  'size.large': { zh: '大', en: 'Large' },
  'size.huge': { zh: '超大', en: 'Huge' },
  'toast.settingsFail': { zh: '这条设置没生效，稍后再试', en: 'That setting didn’t stick, try again' },

  'foot.mood': { zh: '心情 {n}', en: 'Mood {n}' },
  'foot.moodLow': { zh: '心情低于 20 就躺地上', en: 'Below 20 he lies on the floor' },
  'foot.today': { zh: '今日互动 {n}', en: 'Today {n}' },
  'foot.companion': { zh: '陪伴 {n} 分钟', en: 'Together {n} min' },

  'lang.zh': { zh: '中文', en: '中文' },
  'lang.en': { zh: 'English', en: 'English' },
};

let lang: Lang = readLang();
const listeners = new Set<() => void>();

function readLang(): Lang {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'zh';
  } catch {
    return 'zh';
  }
}

export function getLang(): Lang {
  return lang;
}

export function setLang(next: Lang): void {
  if (next === lang) return;
  lang = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // 隐私模式下写不进也没关系，本次会话内照样切。
  }
  for (const listener of listeners) listener();
}

export function onLangChange(listener: () => void): void {
  listeners.add(listener);
}

/** 数据表里的中英两版文字用这个取，避免各模块自己判断语言。 */
export function pick(zh: string, en: string): string {
  return lang === 'en' ? en : zh;
}

export function t(key: string, vars?: Record<string, string | number>): string {
  const entry = STRINGS[key];
  const raw = entry ? (lang === 'en' ? entry.en : entry.zh) : key;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (match, name: string) => (vars[name] === undefined ? match : String(vars[name])));
}

/** 静态 HTML 里挂 data-i18n 的节点统一刷新，省得每个节点都在渲染函数里再指名一次。 */
export function applyStaticText(root: ParentNode = document): void {
  for (const node of Array.from(root.querySelectorAll<HTMLElement>('[data-i18n]'))) {
    const key = node.dataset.i18n;
    if (key) node.textContent = t(key);
  }
  for (const node of Array.from(root.querySelectorAll<HTMLElement>('[data-i18n-title]'))) {
    const key = node.dataset.i18nTitle;
    if (key) node.title = t(key);
  }
}




