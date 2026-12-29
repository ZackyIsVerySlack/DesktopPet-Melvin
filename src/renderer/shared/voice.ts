import { VOICE_DATA, VOICE_DURATION_MS } from './voice-data';

/** 整点报时那 12 句，键名 hour1..hour12 对应 12 小时制。 */
export type HourKey = `hour${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12}`;

export type VoiceKey =
  | 'phase'
  | 'jail'
  | 'out'
  | 'win'
  | 'lose'
  | 'greet'
  | 'dancewin'
  | 'fightwin'
  | 'beg'
  | 'beg2'
  | 'bored'
  | 'taunt'
  | 'taunt2'
  | 'taunt3'
  | 'taunt4'
  | 'taunt5'
  | 'taunt6'
  | 'click1'
  | 'click2'
  | 'click3'
  | 'introA'
  | 'introB'
  | 'motto'
  | 'traindance'
  | 'traingym'
  | 'equip'
  | 'peek1'
  | 'peek2'
  | 'slang1'
  | 'slang2'
  | 'slang3'
  | 'slang4'
  | 'slang5'
  | 'slang6'
  | 'slang7'
  | 'slang8'
  | 'slang9'
  | 'slang10'
  | 'slang11'
  | 'slang12'
  | 'slang13'
  | 'slang14'
  | 'slang15'
  | 'slang16'
  | 'slang17'
  | 'slang18'
  | 'slang19'
  | 'tapao'
  | 'call'
  | 'happy'
  | 'waving'
  | 'jumping'
  | 'failed'
  | 'notify'
  | 'eat'
  | 'showoff'
  | 'focusstart'
  | 'focusdone'
  | 'syshot'
  | 'sysbat'
  | 'sysdisk'
  | 'knock'
  | 'block'
  | HourKey;

/** 配音对应的字幕；除升级那句固定的「Oi 我 level up 了」，其余都按 Singlish 的嘴法写。 */
export const VOICE_LINES: Record<VoiceKey, string> = {
  phase: '换 shift 了 lah！早上 makan，下午 dance，晚上 gym，我 Melvin 不会累 one！',
  jail: 'Aiyo，被关进小黑屋 liao…先 lepak 一个钟 lah，显。',
  out: '出来 liao！养足精神，who wants to try？Come come，不要 shy lah！',
  win: 'Steady lah！这叫实力，不是运气 one hor！',
  lose: 'Paiseh paiseh，coins 不够 lah…你去 win 多几把再来 one！',
  greet: 'Oi！Wóa sī Melvin lah！一天三班，eat 到饱、dance 到爽、gym 到赢，steady bom bibi！',
  dancewin: '看到没有？我的 move 很 power leh，auntie uncle 全部让路 lah！',
  fightwin: '一百下 finished liao！这个 muscle 是 gym 练出来 one，不是吹 hor！',
  beg: 'Aiyo aiyo，我认输 lah，我错了 leh，不要打我这个肥仔 hor！',
  beg2: 'Paiseh paiseh，大佬手下留情 lah，我认输 liao…',
  bored: 'Wah……好显啊，躺着都不想动 liao。',
  taunt: 'Dustbin 在哪里啊？这里有个小垃圾 leh～',
  taunt2: 'Come and see！This one cannot make it one lah，回家睡觉 better！',
  taunt3: 'Wah lau，liddat also can lose？你 very suagu leh，blur like sotong！',
  taunt4: '拿 basket 来 lah，这里有 rubbish 要丢 sia～',
  taunt5: 'Aiyo yaya papaya，result 一出来就 gostan liao，jialat 到笑！',
  taunt6: '你看这个，play 到我睡着 liao，really 没眼看 lah！',
  click1: 'Oi！poke 我做么？手很痒是不是？',
  click2: 'Wah lau，再戳我，我就当场举铁给你看 liao hor！',
  click3: '不要 poke 我 lah，我这个肉很贵 one，一天吃三碗饭养出来 leh！',
  introA: 'Oi！Wóa sī Melvin lah！',
  introB: '新加坡来的，Singlish 一级棒，steady！',
  motto: 'Wā gǎ lī gòn，a small lie can become a big lie in the future，记住没有？',
  traindance: 'Music on！zouk 走起，脚不要停 hor！',
  traingym: '上铁 liao！一下一下来，不要 cheat one！',
  equip: '换行头 liao！这个 look 走出去，auntie 都要回头 one！',
  peek1: '做莫？',
  peek2: 'simi sai！',
  // 新加坡本地俚语（xinjiapo.news 那篇 Singlish 指南），戳一下随机蹦一句，声音是真人录音克隆。
  slang1: 'Eh，bo jio ah！出去 chiong 没有叫我 leh！',
  slang2: 'Anything lor，你讲吃什么都行 lah。',
  slang3: 'Wah，this guy guai lan 到不行，难搞 liao。',
  slang4: 'Wah lau eh！又迟到？我等到 显 liao。',
  slang5: 'Oi，几点了？太阳都下山 liao leh。',
  slang6: 'Pai seh pai seh，我来迟 liao，不好意思 ah。',
  slang7: 'Kao pei kao bu 一整天，耳朵都痛 liao。',
  slang8: 'Last warning hor，再 kacau 我就不理你 liao。',
  slang9: 'Eee-yer，这样也敢拿出来，geli 到。',
  slang10: 'GG lah bro，deadline 明天，你还在 Slack。',
  slang11: '你笑ah？这种天气还在看电脑？',
  slang12: 'Wah steady leh，come I clap for you。',
  slang13: 'Eh，no link leh，你讲这个跟我有什么关系？',
  slang14: 'Kena pang seh again，一个人吃饭真 显。',
  slang15: 'Jialat liao，钱包忘记带，怎么 makan？',
  slang16: '显 max，每天同样 pattern，闷到。',
  slang17: 'Steady lah bro，这件事包在我身上。',
  slang18: 'Liddat also can ah？你真的很 power。',
  slang19: 'Simi sai？Simi taiji？讲清楚一点 lah！',
  // 贴边隐藏与唤回各配一句，动作和声音一起走，别让窗口默默滑走。
  tapao: '饿 liǎo，我去 Tapao Mac。',
  call: '叫我做莫？',
  // 每个动作一句专属台词：动作和台词对得上，才不像随机播报。
  happy: '哈哈哈哈！今天心情 steady lah！',
  waving: 'Oi，我在这里 lah，看到没有？',
  jumping: '跳一下！胖仔也可以很灵活 hor！',
  failed: 'Aiyo……又是我错 lah，唉。',
  notify: 'Oi，看这里 lah，有事情跟你讲。',
  eat: 'Oi，开动 liao！鸡腿先来两只，makan 到饱！',
  showoff: '闪亮登场！这个 look，auntie 都要回头 one！',
  // 2.7 的四个新场景：专注开头结尾、被丢地上、电脑吃紧。
  focusstart: 'Shhh，专注 liao！接下来不要 kacau 我，我 steady 的。',
  focusdone: '时间到 liao！起来动一下，眼睛也要休息 hor！',
  syshot: 'Wah，电脑烧到可以煎蛋 liao，慢一点 lah！',
  sysbat: '电量不够 liao，快插电，不然我要跟你一起 shut down one！',
  sysdisk: '磁盘快爆 liao，清一点垃圾 lah，我连站的地方都没有了。',
  knock: 'Knock knock！新 window 开 liao，出来见人 lah！',
  block: 'Oi，mouse 都被我挡 liao，不要 work 了 lah，陪我玩一下 leh！',
  hour1: 'Oi，已经一点了 lah！',
  hour2: 'Oi，已经二点了 lah！',
  hour3: 'Oi，已经三点了 lah！',
  hour4: 'Oi，已经四点了 lah！',
  hour5: 'Oi，已经五点了 lah！',
  hour6: 'Oi，已经六点了 lah！',
  hour7: 'Oi，已经七点了 lah！',
  hour8: 'Oi，已经八点了 lah！',
  hour9: 'Oi，已经九点了 lah！',
  hour10: 'Oi，已经十点了 lah！',
  hour11: 'Oi，已经十一点了 lah！',
  hour12: 'Oi，已经十二点了 lah！',
};

/** 动作 → 该动作能说的台词：一句台词配一段专属动画，所以每个池子只留一条。 */
export const STATE_LINES: Record<string, VoiceKey[]> = {
  happy: ['happy'],
  happy2: ['click1'],
  happy3: ['click2'],
  waving: ['waving'],
  jumping: ['jumping'],
  failed: ['failed'],
  notify: ['notify'],
  peek: ['peek1'],
  eat: ['eat'],
  lift: ['traingym'],
  lift2: ['fightwin'],
  dance: ['traindance'],
  dance2: ['dancewin'],
  taunt: ['taunt'],
  taunt2: ['taunt2'],
  taunt3: ['taunt4'],
  taunt4: ['motto'],
  'show-off': ['showoff'],
  showoff2: ['equip'],
  jail: ['jail'],
  beg: ['beg'],
  bored: ['bored'],
  knock: ['knock'],
  'knock-left': ['knock'],
  block: ['block'],
};

/** 贴边那两句不在 spec 状态里，单独给池子。 */
export const EDGE_LINES: Record<string, VoiceKey[]> = {
  'edge-dock': ['tapao'],
  'edge-peek': ['peek2'],
};

/** 动作 → 专属配音：桌宠小窗、小屋舞台、右键菜单共用这一张表，声音永远跟着动作走。 */
export const STATE_VOICE: Record<string, VoiceKey> = {
  happy: 'happy',
  happy2: 'click1',
  happy3: 'click2',
  waving: 'waving',
  jumping: 'jumping',
  failed: 'failed',
  notify: 'notify',
  peek: 'peek1',
  eat: 'eat',
  lift: 'traingym',
  lift2: 'fightwin',
  dance: 'traindance',
  dance2: 'dancewin',
  taunt: 'taunt',
  taunt2: 'taunt2',
  taunt3: 'taunt4',
  taunt4: 'motto',
  'show-off': 'showoff',
  showoff2: 'equip',
  jail: 'jail',
  beg: 'beg',
  bored: 'bored',
  knock: 'knock',
  'knock-left': 'knock',
  block: 'block',
};

/** 动作要演多久：取该动作台词里最长的那条，动画不会在声音还没说完时就收回待机。 */
export function stateVoiceDurationMs(stateId: string): number {
  const pool = STATE_LINES[stateId] ?? EDGE_LINES[stateId] ?? [];
  return pool.reduce((max, key) => Math.max(max, VOICE_DURATION_MS[key] ?? 0), 0);
}

/** 12 小时制的整点报时键；0 点归到 hour12，凌晨也能报「十二点」。 */
export function hourVoiceKey(hour: number): HourKey {
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `hour${twelve}` as HourKey;
}

/** 赢了要跪地求饶、输了要嘲讽——用户明确要求的反常结算演出。 */
export const WIN_LINES: VoiceKey[] = ['beg', 'beg2'];
/** 输了就挨一顿新加坡式嘲讽；pool 越杂越像真人嘴碎。 */
export const LOSE_LINES: VoiceKey[] = ['taunt', 'taunt2', 'taunt3', 'taunt4', 'taunt5', 'taunt6'];
/** 戳一下就随机来一句：三条被戳的抱怨排前面，后面跟一串俚语和那句「Wa kah lu kong」的说教。 */
export const CLICK_LINES: VoiceKey[] = [
  'click1', 'click2', 'click3',
  'slang1', 'slang2', 'slang3', 'slang4', 'slang5', 'slang6', 'slang7', 'slang8', 'slang9', 'slang10',
  'slang11', 'slang12', 'slang13', 'slang14', 'slang15', 'slang16', 'slang17', 'slang18', 'slang19',
  'motto',
];

export function pickLine(pool: readonly VoiceKey[]): VoiceKey {
  return pool[Math.floor(Math.random() * pool.length)] ?? pool[0]!;
}

const EXTRA_TAUNTS = [
  '练着呢，不要 kacau 我，回头一拳给你打飞。',
  '你瞅啥？再看我把你做成 satay。',
  '这屋里就我一个高手，剩下全是观众 lah。',
  '我这肚子不是胖，是内力太足 one。',
  '一小时涨一点，我这是稳扎稳打 hor。',
];

let enabled = true;
let current: HTMLAudioElement | null = null;
let lastPlayedAt = 0;

export function setVoiceEnabled(value: boolean): void {
  enabled = value;
  if (!value && current) {
    current.pause();
    current = null;
  }
}

export function isVoiceEnabled(): boolean {
  return enabled;
}

export function randomTaunt(): string {
  return EXTRA_TAUNTS[Math.floor(Math.random() * EXTRA_TAUNTS.length)] ?? EXTRA_TAUNTS[0]!;
}

/** 同一时刻只放一条，新的直接掐掉旧的，避免一小时一次的播报叠成一团。 */
export function playVoice(key: VoiceKey): void {
  if (!enabled) return;
  const source = VOICE_DATA[key];
  if (!source) return;
  const now = Date.now();
  // 600ms 太宽：连点两个按钮时第二下只出动画不出声，用户会当成没配音。只挡同一帧的重复触发。
  if (current && now - lastPlayedAt < 150) return;
  try {
    if (current) current.pause();
    const audio = new Audio(source);
    audio.volume = 0.9;
    current = audio;
    lastPlayedAt = now;
    void audio.play().catch(() => {
      // 没有音频设备或被系统拦下时静默失败，不影响玩法。
    });
  } catch {
    // data URI 解码失败同样不该打断修炼计时。
  }
}

export function voiceLineOf(key: VoiceKey): string {
  return VOICE_LINES[key];
}











