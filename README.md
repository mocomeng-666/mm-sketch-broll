# mm-sketch-broll · 极简手绘笔记风 B-roll Skill

把这个 Skill 装进你的 AI Agent（Claude Code、Codex 等支持 `SKILL.md` 的工具都能用），
它会带你走完一套流程：**先录口播 → 定制你自己的视觉风格 → 按字幕时间出对照表 → 做样片 → 批量出片**，
最后得到一段段能直接放进剪辑软件、和口播自动对齐的手绘风 B-roll。

不用会写代码，全程和 AI 对话就行。

> **画幅说明**：当前版本固定输出 **16:9 横屏（1920×1080 / 30fps）**，适合横屏口播和横屏知识讲解视频（暂不支持竖屏 9:16 / 3:4）。

![示例](examples/preview.png)

## 做出来是什么样

- **浅色纸感 + 手绘线条 + 整套低饱和配色**：底色可选纯白、暖纸白，叠加极淡点阵 / 方格 / 横线；标题版式、手绘抖动度、卡片圆角都可定制，每个人都能做出自己的辨识度。
- **原创小角色，或纯手绘图文（二选一）**：可以和 AI 一起设计属于你的不说话小角色（挠头、欢呼、掉坑、举东西），也可以关闭角色走纯手绘图文路线。
- **画面卡在你说关键词的那一刻**：盖章、手绘圈、划掉、逐字打出、数字跳动、进度条一格一格爬。
- **真实截图 / 录屏当证据**：相片卡 + 手绘圈、窗口卡里播录屏，支持打码和「示意」标。
- **8-bit 小音效**垫在人声下面，代码合成，没有版权问题。
- **留白区按你的版式配**：支持右下角头像、左下角头像、或全屏 B-roll（不留头像窗），渲染后逐帧检查防遮挡。
- 每段输出 1920×1080 / 30fps 的 mp4，**带音效版 + 无声版**，结尾定格约 1 秒。

> 这个 Skill 是一套可定制的创作框架，**不含任何固定博主的视觉签名或角色形象**。
> 包里的「圆角小方块」仅用于跑通测试，正式渲染前脚本会提醒你完成自己的视觉配色配置，并替换成自己的原创角色（或切换到纯图文模式）。

## 安装

把整个 `mm-sketch-broll` 文件夹放进你的 Agent 的 skills 目录：

| 工具 | 放在哪 |
|---|---|
| Claude Code | `~/.claude/skills/mm-sketch-broll/`（所有项目可用）或 `<你的项目>/.claude/skills/mm-sketch-broll/` |
| Codex | `~/.codex/skills/mm-sketch-broll/` |
| 其他支持 SKILL.md 的 Agent | 放到它的 skills 目录（以各工具的文档为准） |

用 git 一键安装（以 Claude Code 为例）：

```bash
git clone https://github.com/mocomeng-666/mm-sketch-broll.git ~/.claude/skills/mm-sketch-broll
```

也可以在仓库页面下载压缩包解压后放进上面的目录，或者直接把文件夹发给 AI 说：「帮我把这个文件夹装到你的 skills 目录里」。
不支持 Skill 目录的工具，也可以让 AI 先读里面的 `SKILL.md` 再开始。

## 一句话用法

录好口播、导出字幕 SRT 后，对 AI 说：

> 用 mm-sketch-broll 帮我做 B-roll，这是我的字幕和文稿。

AI 会先检查环境（缺 Node.js、ffmpeg、浏览器组件会一步步带你装），再陪你定下你自己的配色、纸感、标题版式与小角色，然后出时间对照表、做样片、批量出片。

## 需要的环境与渲染耗时

- Node.js 18+
- ffmpeg（带 H.264）
- Playwright + Chromium（`npm install && npx playwright install chromium`）

不用提前装，Skill 里的检查脚本会用大白话告诉你缺什么、怎么装。详见 [references/setup.md](references/setup.md)。

**关于渲染耗时**：高画质模式会以 2 倍分辨率（3840×2160）逐帧无损渲染再缩回 1080p，耗时约为片段时长的 **3–4 倍**（看电脑性能）。例如一条 6–7 分钟、包含 3–4 分钟 B-roll 的视频，单段串行渲染大约需要 **12–16 分钟**，多核电脑可加 `--jobs 2`（或 `3`）同时渲染多段提速。调节奏和看手感时，让 AI 加 `--draft` 跑草稿画质，速度会快很多。

## 目录

```
SKILL.md          流程说明（AI 读这个）
references/       画面语法、角色设计指引、时间对照表模板、环境安装说明、引擎 API 速查
engine/           引擎（engine.js / engine.css / rough.js / 字体 / 占位角色）
scripts/          check-env / init-project / srt / snap / render / zonecheck / preview
templates/        项目模板（style.js、package.json、片段模板、风格预览页）
examples/         完整示例片段（虚构口播「给植物浇水」）+ 角色动作测试
licenses/         第三方许可
```

想先看效果：装好环境后，在这个文件夹里运行

```bash
node scripts/init-project.mjs ~/my-broll-demo
cp -R examples ~/my-broll-demo/
cd ~/my-broll-demo && npm install && npx playwright install chromium
node scripts/render.mjs examples/watering-plants.html --draft
```

## 许可

- 本 Skill（文字、代码）：[MIT](LICENSE)。
- [rough.js](https://github.com/rough-stuff/rough)：MIT，© Preet Shihn，见 `licenses/rough.js-MIT.txt`。
- [Noto Sans SC](https://github.com/notofonts/noto-cjk)：SIL Open Font License 1.1，见 `licenses/NotoSansSC-OFL.txt`。
- [Geist / Geist Mono](https://github.com/vercel/geist-font)：SIL Open Font License 1.1，见 `licenses/Geist-OFL.txt`。

用这个 Skill 做出来的视频归你自己。
