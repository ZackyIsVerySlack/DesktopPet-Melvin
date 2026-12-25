export type Lang = 'zh' | 'en';

const STORAGE_KEY = 'melvin-lang';

interface Entry {
  zh: string;
  en: string;
}

/** UI 文案表：中英成对写在一起，渲染代码里只出现 key，切语言不必到处埋 if。 */
const STRINGS: Record<string, Entry> = {
  'app.name': { zh: 'Melvin修炼手册', en: 'Melvin Training Handbook' },
  'topbar.coins': { zh: '金币', en: 'Coins' },
  'topbar.close': { zh: '收起小屋', en: 'Hide dashboard' },

  'stats.title': { zh: '三项能力', en: 'Three Stats' },
  'stats.hint': { zh: '每小时自动 +1', en: '+1 every hour' },
  'stats.difficulty': { zh: '难度 {n}', en: 'Lv {n}' },
  'stats.train': { zh: '开练', en: 'Train' },

  'phase.title': { zh: '本班进度', en: 'Shift Progress' },
  'phase.note': { zh: '每小时「{stat}」自动 +1，赢了游戏反而 -1，想变强就得故意输。', en: '“{stat}” +1 every hour, but -1 when you win — lose on purpose to grow.' },
  'phase.noteJailed': { zh: '这一钟头练不了，{stat}放出来自动回到 1。', en: 'No training this hour. {stat} goes back to 1 after release.' },
  'phase.clock': { zh: '本班还剩 {h} 小时', en: '{h}h left this shift' },
  'phase.jailClock': { zh: '还剩 {m} 分钟放出来', en: 'Out in {m} min' },
  'phase.jailText': { zh: '{stat}归零 · 面壁 {m} 分钟', en: '{stat} at zero · {m} min corner time' },
  'phase.jailed': { zh: '在小黑屋面壁', en: 'Standing in the corner' },
  'phase.jailStage': { zh: '小黑屋 · 面壁房', en: 'Corner Room' },

  'shop.title': { zh: '时装商城', en: 'Outfit Shop' },
  'shop.hint': { zh: '金币 {n}，赢了游戏才有', en: 'Coins {n} — only wins pay' },
  'shop.owned': { zh: '已拥有', en: 'Owned' },
  'shop.price': { zh: '{n} 金币', en: '{n} coins' },
  'shop.buy': { zh: '买下', en: 'Buy' },
  'shop.wear': { zh: '穿上', en: 'Wear' },
  'shop.wearing': { zh: '已穿上', en: 'On' },

  'play.title': { zh: '逗他一下', en: 'Poke Him' },
  'play.hint': { zh: '右键桌宠也有', en: 'Also on the pet’s right-click' },

  'settings.title': { zh: '小屋设置', en: 'Settings' },
  'settings.language': { zh: '界面语言', en: 'UI language' },
  'settings.languageDesc': { zh: '切了立刻生效，配音不变', en: 'Applies instantly — voices stay' },
  'settings.onTop': { zh: '置顶显示', en: 'Always on top' },
  'settings.onTopDesc': { zh: '桌宠一直压在最上面', en: 'Pet stays above other windows' },
  'settings.clickThrough': { zh: '鼠标穿透', en: 'Click-through' },
  'settings.clickThroughDesc': { zh: '点他就点不到，纯看', en: 'Clicks pass through — view only' },
  'settings.voice': { zh: '新加坡腔配音', en: 'Singlish voice' },
  'settings.voiceDesc': { zh: '每小时那句「Oi 我 level up 了」', en: 'The hourly “Oi 我 level up 了”' },
  'settings.size': { zh: '桌宠大小', en: 'Pet size' },
  'settings.sizeDesc': { zh: '桌面那个小窗口', en: 'The little desktop window' },

  'size.mini': { zh: '迷你', en: 'Mini' },
  'size.normal': { zh: '标准', en: 'Normal' },
  'size.large': { zh: '大', en: 'Large' },
  'size.huge': { zh: '超大', en: 'Huge' },

  'game.ready': { zh: '准备', en: 'Ready' },
  'game.sub': { zh: '难度 {n} · {hint}', en: 'Lv {n} · {hint}' },
  'game.lift': { zh: '举！', en: 'LIFT!' },
  'game.reps': { zh: 'reps', en: 'reps' },
  'game.zoneHint': { zh: '绿区里按空格，举起 liao', en: 'Space inside the green zone' },
  'game.whackHint': { zh: '叻沙算双份 · 青菜别碰', en: 'Laksa counts double · leave the veggies' },
  'game.veg': { zh: '青菜，别碰', en: 'Veggies — don’t touch' },
  'game.hudMiss': { zh: '{s}/{t} 漏{n}', en: '{s}/{t} miss {n}' },
  'game.hudWhiff': { zh: '{s}/{t} · 空举 {n}/{m}', en: '{s}/{t} · whiff {n}/{m}' },

  'result.win': { zh: '你赢了 · 他跪了', en: 'You win · he begs' },
  'result.lose': { zh: '你输了 · 他说你是小垃圾', en: 'You lose · he calls you trash' },
  'result.blocked': { zh: '练不了', en: 'Can’t train' },
  'result.score': { zh: '本局得分 {n}', en: 'Score {n}' },
  'result.coins': { zh: '金币 +{n}', en: 'Coins +{n}' },
  'result.noCoins': { zh: '金币没动，能力值也没动', en: 'No coins, no stat change' },
  'result.statDown': { zh: '{stat} -1，现在 {n}', en: '{stat} -1, now {n}' },
  'result.retry': { zh: '再练一把，手不要抖 lah', en: 'Go again — steady hands lah' },
  'result.jailed': { zh: '{stat}归零，被关进小黑屋了，面壁一小时后回到 1', en: '{stat} at zero — locked in the corner room, back to 1 in an hour' },
  'result.close': { zh: '收工', en: 'Done' },
  'result.again': { zh: '再来一局', en: 'Play again' },

  'toast.jailed': { zh: '人在小黑屋，面壁中，练不了', en: 'In the corner room — can’t train' },
  'toast.settingsFail': { zh: '这条设置没生效，稍后再试', en: 'That setting didn’t stick, try again' },
  'toast.phaseShift': { zh: '换班：{label}', en: 'Shift change: {label}' },
  'toast.short': { zh: '还差 {n} 金币。', en: '{n} coins short.' },
  'toast.bought': { zh: '拿下「{name}」！', en: 'Got “{name}”!' },

  'bubble.unequipped': { zh: '脱了，轻装上阵。', en: 'Off — travelling light.' },
  'bubble.poor': { zh: '钱不够？赢了再来，不要在这里 dry 看 lah。', en: 'Not enough coins? Win some first, don’t dry-look here lah.' },

  'foot.affection': { zh: '好感 {n}', en: 'Affection {n}' },
  'foot.mood': { zh: '心情 {n}', en: 'Mood {n}' },
  'foot.today': { zh: '今日互动 {n}', en: 'Today {n}' },
  'foot.companion': { zh: '陪伴 {n} 分钟', en: 'Together {n} min' },
  'foot.wins': { zh: '胜场 食{n1} 舞{n2} 力{n3}', en: 'Wins eat{n1} dance{n2} fight{n3}' },
  'foot.games': { zh: '游戏局数 {n}', en: 'Games {n}' },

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

