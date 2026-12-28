# Melvin修炼手册（Melvin Training Handbook）

新加坡人 Melvin 的桌面宠物：像素立绘（大头、黑背心、深灰短裤、人字拖），普通话带浓重新加坡腔，英文走 Singlish，全部配音来自本人录音克隆。

## 玩法

| 时段 | 能力值 | 场景 | 小游戏 |
| --- | --- | --- | --- |
| 06:00–14:00 | 食力值 | Kopitiam | 小贩中心阻击战：拿托盘把飞来的加料打下去 |
| 14:00–22:00 | 舞力值 | Zouk | 舞池对拍：按掉下来的字母 |
| 22:00–06:00 | 武力值 | Gym | 举铁冲刺：滑块进绿区按空格记一次 rep |

- 每满一小时，当前班次的能力值 +1；桌宠窗口在墙上整点念「Oi 我 level up 了 liao」。
- 赢了小游戏反而能力值 −1（金币照拿），能力值掉到 0 会被关进小黑屋面壁一小时。
- 玩家赢了他会跪地求饶，玩家输了他开嘲讽（Dustbin 那句、小垃圾那句、a small lie 那句都在池子里随机出）。
- 时装商城 12 件新加坡味装备，穿脱都走「换行头」配音；买下就永远穿在桌面那只身上。1.4.0 起是真穿：按 13 个动作各自的头/躯干/左右拳/脚骨架（扫 65 张分镜算出来的）定位，兵器握在右拳上、蟹钳包住拳头、衣服套躯干、鞋踩脚上，动作一换重新贴，不再是浮在画面上的贴纸。
- 穿搭存在 `wardrobe.json`，小屋一改桌面立刻换，重开也还穿着；清过缓存时会按落盘的那套尽量穿回去。
- 三个特训按钮与换行头按钮各有一条独立配音（traineat / traindance / traingym / equip）。
- 桌面上的那只也会出声：右键菜单里点特训 / 换行头 / 面壁 / 嘲讽，它自己念对应那句并显示同一句字幕；从小屋点的由小屋出声，桌宠只演动作，避免同一句叠成两轨。
- 设置里的四档大小（迷你 0.65 / 标准 0.8 / 大 1.0 / 超大 1.2）可来回切，缩放以脚底为锚点，不会把人物顶出屏幕。

## 界面语言

小屋设置里第一行「界面语言 / UI language」，中文 ⇄ English 即时切换，选择存在 localStorage，重启保留。切换只动界面文案，配音与字幕仍保留 Singlish 原味。

## 目录

```
src/main.ts              主进程：三窗口（桌宠 / 小屋 / 提醒）、托盘、右键菜单、设置与统计持久化
src/preload.ts           contextBridge 暴露 petAPI
src/renderer/pet/        桌宠窗口；index.html 由配音注入脚本生成，勿手改
src/renderer/dashboard/  小屋：能力、进度、商城、互动、设置、小游戏
src/renderer/shared/     cultivation（三班与修为）、cosmetics（像素时装）、voice（台词与播放）、i18n（中英文案表）
src/assets/pet/          13 组状态分镜，每组 4–5 帧 PNG
pet-spec.json            应用规格（名称、主题、交互、状态机、窗口尺寸）
```

## 开发与打包

```bash
npm install
npm run check        # tsc + spec/asset/UI/experience 全套校验
npm run dev          # 源码模式起桌宠与两个副窗口
npm run test:dev-smoke
npm run package:win  # 免安装目录 release/Melvin修炼手册-win32-x64-ready-to-run
npm run make:win     # NSIS 安装包 release/Melvin修炼手册-1.0.0-x64-Setup.exe
```

Windows 产物未签名，首次运行 SmartScreen 会提示「更多信息 → 仍要运行」。

## 配音流水线

配音不进仓库的音频目录，直接内联成 base64：

1. 原始录音 / TTS 结果放 `../work/voice-raw/<key>.wav`（30 条，key 与 `voice.ts` 的 VoiceKey 一一对应）。
2. `node ../work/tinyload.cjs` → 转 16k 单声道、剪首尾静音、统一增益，输出 `../work/voice-small/`。
3. `node ../work/inline-voice.cjs` → 生成 `src/renderer/shared/voice-data.ts`。
4. `node ../work/make-pet-html.cjs` → 把桌宠窗口用到的 13 条（被戳、自我介绍、整点报时、三个特训、换行头、面壁、嘲讽）注入 `src/renderer/pet/index.html`。

## 对 Electron 模板动过的两处

脚手架模板有两处真缺陷，已就地修掉并记在 `qa/template-patch-report.json`（只改这两条受保护文件的哈希，没有删除或放宽任何检查）：

1. `src/main.ts` 的 `applyPetSettings` 原来用 `setSize(size, size, true)`，在透明无边框不可缩放窗口上只能放大不能缩小（实测 264 缩回 176 不动），改成 `setBounds` 并以脚底为锚点。
2. `src/renderer/pet/index.ts` 原来只把互动当气泡转发，桌宠窗口没有配音通道；改成把动作广播给内联音频的模板脚本，模板认领时取消原气泡，保证字幕和声音同一句。

改配音后不要手改 `src/renderer/pet/index.html`，跑第 4 步重新生成。

音色依据本人 27 秒录音做单参考克隆（`../work/ref-melvin-27s.wav`），提示词只要求「照本人音色、音高、口音、语速、语气，不美化、不播音腔」，加任何情绪修饰都会跑味。

