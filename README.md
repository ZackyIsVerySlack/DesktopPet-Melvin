# Melvin 修炼手册

一只住你桌面右下角的桌面宠物：胖胖的新加坡人 Melvin，黑背心、深灰短裤、人字拖，说话带浓重新加坡腔。会跑、会举铁、会吃东西、会贴边躲起来，心情差了会躺地上抱怨，你划词按快捷键它还会念给你听。

## 下载

| 系统 | 安装包 | 怎么装 |
| --- | --- | --- |
| **Windows 10/11（x64）** | [`MelvinHandbook-<版本>-x64-Setup.exe`](https://github.com/ZackyIsVerySlack/DesktopPet-Melvin/releases/latest) | 双击安装，装完自己出现在桌面右下角 |
| **macOS Apple Silicon（M 系列）** | [`MelvinHandbook-<版本>-arm64.dmg`](https://github.com/ZackyIsVerySlack/DesktopPet-Melvin/releases/latest) | 打开 dmg 把 Melvin 拖进「应用程序」，首次启动右键 → 打开 |
| **macOS Intel** | [`MelvinHandbook-<版本>-x64.dmg`](https://github.com/ZackyIsVerySlack/DesktopPet-Melvin/releases/latest) | 同上 |

上面两个链接都直接落到 [Releases 的 Assets](https://github.com/ZackyIsVerySlack/DesktopPet-Melvin/releases) 列表，历史版本也在那里。

安装包没做代码签名：Windows 上 SmartScreen 会拦一次（「更多信息 → 仍要运行」），macOS 上第一次要右键「打开」而不是双击。

## 能做什么

- **戳一下**：随机来一段动作＋专属台词；同一个动作不会连着演两遍。
- **拖动**：按住左键满 2 秒才把人「拎」起来——双脚离地、领口被提住，松手只落一点点，摔坐两秒后站起来求饶。
- **贴边隐藏**：拖到屏幕边缘会缩进去躲着，鼠标碰一下才探头。藏好之后不会自己跑出来。
- **自由活动**：没人管它时会跑来跑去、举铁、吃东西，还会出声；鼠标一动它就停。
- **敲新窗口**：好久没人理他时，桌面冒出个新窗口他就跑到那扇窗右下角，朝左敲两下（「Knock knock！新 window 开 liao」），那扇窗跟着敲击节奏一直抖到动画结束。15 秒冷却，全屏应用不碰；关掉自由活动就不做。
- **挡鼠标**：同样久没人理他，他会跑到指针上张开双臂站住，喊你陪他玩（「mouse 都被我挡 liao」），赖 20 秒再让开。
- **专注模式**：25 / 5 / 45 分钟三档，开始和结束各有一句台词，期间它安静待在旁边。
- **系统吐槽**：CPU 烤太热、内存快满、电量见底、磁盘快爆，它会自己开口数落你。
- **全屏自动安静**：检测到全屏应用/游戏/视频就把自己藏起来，退出全屏自动回来；不想要可在小屋关掉。
- **陪伴日记 + 心情值**：小屋里有最近 30 天心情柱，心情低于 20 会躺地上抱怨。

## 小屋

右键托盘图标或桌宠 →「打开小屋」：

- 动作与配音清单：每个动作一条台词原文，带「演示」按钮，可在桌宠窗口真演一遍。
- 每个动作能单独静音 / 恢复，静音后它不会再演这个动作。
- 设置：大小四档、置顶、点击穿透、界面中英切换、贴边吸附、自由活动、全屏自动安静、系统吐槽。

数据和设置在 `%APPDATA%\Melvin修炼手册\`（macOS 为 `~/Library/Application Support/Melvin修炼手册/`）：`settings.json`、`pet-stats.json`、`reminders.json`、`logs/app.jsonl`。

## 配音

全部来自本人 27 秒录音的单参考克隆，提示词只要求「照本人音色、音高、口音、语速、语气，不美化、不播音腔」。音频不进仓库的音频目录，直接内联成 base64 打进桌宠页：

1. 原始录音放 `../work/voice-raw/<key>.wav`，key 与 `voice.ts` 的 VoiceKey 一一对应。
2. `node ../work/tinyload.cjs` → 16k 单声道、剪首尾静音、统一增益。
3. `node ../work/inline-voice.cjs` → 生成 `src/renderer/shared/voice-data.ts`。
4. `node ../work/make-pet-html.cjs` → 把桌宠窗口要用的台词注入 `src/renderer/pet/index.html`（不要手改这个文件）。


## 开发

```bash
npm install
npm run check            # tsc + spec / asset / UI / experience 全套门禁
npm run dev              # 源码模式起桌宠与两个副窗口
npm run package:win      # 免安装目录
npm run make:win         # Windows 安装包
```

macOS 的 dmg 只能用真 Mac 打（`make-mac` 会在非 darwin 主机上直接拒绝），所以由 `.github/workflows/mac-dmg.yml` 在 macOS runner 上构建：推 `v*` tag 时自动生成 dmg 并挂到同一个 Release，也可以手动 `workflow_dispatch`。

## 目录

```
src/main.ts                 主进程：三窗口（桌宠 / 小屋 / 提醒）、托盘、右键菜单、设置与统计
src/main/system-watch.ts    全屏检测、新窗口枚举与电池/负载采样（Windows PowerShell）
src/main/window-knock.ts    让新出现的窗口左右抖两下（Win32 SetWindowPos，一次性进程）
src/preload.ts              contextBridge 暴露 petAPI
src/renderer/pet/           桌宠窗口；index.html 由配音注入脚本生成，勿手改
src/renderer/dashboard/     小屋：设置、动作台词清单、专注面板、陪伴日记
src/renderer/shared/        cultivation（三班与修为）、voice（台词）、i18n（中英文案）
src/assets/pet/             31 组状态分镜（含 held / fell / knock / knock-left / block），每帧 768×768
pet-spec.json               应用规格：名称、交互、状态机、窗口尺寸、触发器
tools/                      门禁与打包脚本、帧生成脚本、CDP 验收脚本
```
