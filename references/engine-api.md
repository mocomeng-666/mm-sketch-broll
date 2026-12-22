# 引擎 API 速查

引擎文件：`engine/engine.js`（样式 `engine/engine.css`，手绘线 `engine/vendor/rough.esm.js`，字体 `engine/fonts/`）。
支持三档画幅：`16:9`（1920×1080，默认）、`3:4`（1080×1440，小红书竖屏）、`9:16`（1080×1920，全屏竖屏），坐标原点在左上角。所有时间单位都是**秒**（片段内时间）。

---

## 片段骨架

```html
<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>01 开场</title>
<link rel="stylesheet" href="../engine/engine.css"></head>
<body><script type="module">
import { clip, C, STYLE, header, label, character /* …用到什么导入什么 */ } from "../engine/engine.js";
import style from "../style.js";

clip({
  style,                      // 个人风格（必填）
  title: "01 开场",            // 预览页标题
  sub: "对应口播 0:00.0–0:16.5（字幕 1–9）", // 预览页说明
  dur: 16.5,                  // 总时长（含结尾约 1 秒定格）
  crumb: "专题 / 第 1 集",      // 可选：这一段单独换顶部小字
  assets: ["../assets/截图.png"], // 可选：要预加载的图片
  build(S) {                  // 搭画面。S.svg 是画布，S.cue(秒, "音效") 加音效
    header(S, "标题", 0.15);
  },
});
</script></body></html>
```

- 文件放在 `clips/`，命名「两位编号_关键词.html」，比如 `03_第一件事.html`。
- `?render=1`：只出画面（渲染脚本用）。`?render=1&zones=1`：同时画出留白区虚线框（抽帧检查用）。`?render=1&transparent=1`：透明底模式（给 `--alpha` 导出透明进度条用）。
- 预览时页面下方有播放条、「显示留白区」和「音效开关」按钮。

**工作原理**：`build` 里创建的所有元素都带着「第几秒出现 / 消失」的信息。`CLIP.seek(t)` 把 CSS 动画全部暂停在第 t 秒，并调用所有 JS 动画的 `render(t)`。所以预览和逐帧渲染完全一致。**不要用 setTimeout、setInterval、requestAnimationFrame 或 Math.random 做动画**，否则渲染结果会和预览不一样。需要随时间变化的东西，用 `onFrame(S, t => …)`。

---

## style.js 风格配置项

| 字段 | 说明 |
|---|---|
| `configured` | 布尔值。完成第 2 步个人风格定制后改为 `true`；为 `false` 时 `render.mjs` 会拦截正式渲染（`--draft` 不拦截） |
| `aspect` | 画幅预设：`"16:9"`（1920×1080，默认）\| `"3:4"`（1080×1440 小红书竖屏）\| `"9:16"`（1080×1920 全屏竖屏） |
| `paper` | 纸感底纹：`"plain"`（纯色）\| `"dots"`（极淡点阵）\| `"grid"`（极淡方格）\| `"lines"`（极淡横线） |
| `paperColor` | 可选，底纹颜色，默认 `rgba(47,46,43,0.11)` |
| `headerStyle` | 标题版式：`"left-clean"`（左侧色条+大标题）\| `"center"`（居中极简）\| `"bar"`（顶部色带+胶囊小标）\| `"crumb"`（左上小字+左对齐） |
| `crumb` | 顶部小字（仅 `bar` / `crumb` / `center` 使用，不需要留空 `""`） |
| `cardStyle` | 卡片质感：`"sketch"`（细边笔记卡，默认）\| `"soft"`（纯白圆角轻投影卡，竖屏更清爽） |
| `chapterStyle` | 章节进度条默认样式：`null`（横屏 `dots` / 竖屏 `pills`）\| `"dots"` \| `"pills"` \| `"bar"` |
| `sketch` | `{ roughness, radius }`：手绘抖动系数（如 `0.6` / `1.0` / `1.5`）和卡片默认圆角（如 `4` / `10` / `18`） |
| `colors` | 覆盖 `C` 里的整套色板：`bg` `ink` `ink2` `accent` `accentT` `highlight` `danger` `dangerT` `ok` `okT` 及基础色 |
| `character` | 角色路径（SVG 角色或 `type: "sprites"` 贴图姿势包），或 `null`（纯手绘图文模式） |
| `zones` | 不填则按 `aspect` 自动套用默认安全区；可覆盖 `{ avatar, subtitle, platformRight, platformBottom }`（不需要设为 `null`） |
| `sfxGain` | 音效总音量（默认 `0.62`） |

---

## 颜色和常量

| 名字 | 说明 |
|---|---|
| `C.bg` `C.ink` `C.ink2` `C.ink3` | 画布底色 / 墨色（正文）/ 次要灰 / 浅灰 |
| `C.accent` `C.accentT` | 你的主色 / 主色浅底 |
| `C.highlight` | 荧光笔下划线默认色 |
| `C.danger` `C.dangerT` | 盖章 / 划掉 / 手绘圈默认警示色 |
| `C.ok` `C.okT` | 打勾 / 章节完成默认色 |
| `C.blue` `C.green` `C.orange` `C.red` `C.yellow` `C.pink` `C.purple` | 基础色，加 `T` 是浅底色（`C.blueT`…） |
| `C.gray` `C.line` | 灰底色块 / 细边线 |
| `FONT` `MONO` | 正文字体 / 等宽字体 |
| `CANVAS` | 当前画布信息：`CANVAS.w` `CANVAS.h` `CANVAS.aspect` `CANVAS.isVertical` `CANVAS.safe`（`contentTop` / `contentBottom` / `groundY`，在 `build(S)` 内读取） |
| `ZONES` | 留白区 `{ avatar, subtitle, platformRight, platformBottom }` |
| `STYLE` | 当前风格（`STYLE.aspect` `STYLE.cardStyle` `STYLE.chapterStyle` `STYLE.crumb` `STYLE.character` `STYLE.paper` `STYLE.headerStyle` `STYLE.sketch`） |

---

## 基础

| 函数 | 说明 |
|---|---|
| `el(tag, attrs, parent)` | 建一个 SVG 元素 |
| `grp(parent, at, a, out)` | 一个组，`at` 秒出现（`a` = `"fade"` `"rise"` `"pop"` `"stamp"`），`out` 秒淡出。`at` 不填就一直在 |
| `txt(parent, x, y, s, { size, weight, fill, anchor, family, at, a, out })` | 文字，(x,y) 是文字中心线。`anchor`: `"start"` `"middle"` `"end"` |
| `anim(e, [[名字, 开始, 时长, 缓动, 次数], …])` | 挂 CSS 动画。名字：`fadeIn` `fadeOut` `dim` `half` `rise` `pop` `stamp` `draw` `pulse` `shake` `blink` `flowDash` `spin` |
| `animV(e, list)` | 同上，但按画面坐标变换（整组缩到一边 / 飞到角落） |
| `kf("from{…}to{…}")` | 临时加一条 @keyframes，返回名字 |
| `onFrame(S, t => {…})` | 每帧调用（JS 驱动的动画都用它） |
| `interp([[秒, 值], …], t)` | 分段线性插值 |
| `textW(s, size)` | 估算文字宽度 |

## 页面组件

| 函数 | 说明 |
|---|---|
| `header(S, title, at, crumb?)` | 顶部标题区（自动按 `style.headerStyle` 渲染） |
| `label(parent, x, y, s, at, { size, fill, color, weight, out })` | 关键词标签（(x,y) 是中心） |
| `tag(parent, x, y, en, zh, at, color)` | 「英文 + 中文」双语标签 |
| `nameCard(parent, x, y, name, at, { color, fill })` | 名字卡（色点 + 名字），返回 `{g,x,y,w,h}` |
| `lightUp(parent, card, at, { out })` | 把名字卡「点亮」成实色 |
| `box(parent, x, y, w, h, { fill, stroke, rx })` | 小卡片（圆角默认跟随 `style.sketch.radius`） |
| `bubble(parent, x, y, s, { side: "me"/"ai", at })` | 对话气泡，s 可以是多行数组 |
| `stampBox(parent, cx, cy, s, at, { size, color, fill })` | 盖章大字（默认走 `C.danger` / `C.dangerT`） |
| `node(parent, x, y, at, color, fill, r)` | 手绘圆点节点 |
| `chapterBar(S, { items, cur, done, at, lightAt, right, top })` | 章节进度条（见下） |

## 手绘视觉动词

| 函数 | 说明 |
|---|---|
| `line(parent, d, color, at, dur, w, { dash })` | 手绘线（SVG path），at 秒起笔，dur 秒画完；抖动受 `style.sketch.roughness` 控制 |
| `arrow(parent, x1, y1, x2, y2, color, at, { bend, dash })` | 手绘箭头 |
| `arrowHead(parent, x, y, ang, color, at)` | 只画箭头头部 |
| `shape(parent, kind, args, { fill, stroke, w, r })` | 手绘实心形状：`"rect"` [x,y,w,h] / `"circle"` [cx,cy,直径] / `"ellipse"` [cx,cy,w,h] / `"path"` [d] |
| `roundRect(x, y, w, h, r)` | 圆角矩形路径（给 shape 的 path 用） |
| `underline(parent, x1, y, x2, at, color)` | 荧光笔下划线（默认 `C.highlight`） |
| `strike(parent, x1, y, x2, at, color)` | 划掉一行字（默认 `C.danger`） |
| `cross(parent, cx, cy, s, at, color)` | 手绘 ✕（默认 `C.danger`） |
| `checkMark(parent, cx, cy, s, at, color)` | 手绘 ✓（默认 `C.ok`） |
| `ring(parent, cx, cy, rx, ry, color, at)` | 手绘圈（圈住截图里的某处，默认 `C.danger`） |
| `typeLine(S, parent, x, y, s, at, { cps, size })` | 逐字打出（带光标和打字声） |
| `countUp(S, parent, x, y, from, to, t0, t1, { fmt, size })` | 数字跳动 |
| `ticker(S, textEl, [[秒, 值]…], fmt)` | 让一段文字按时间变（计时器等） |
| `cellBar(S, parent, x, y, w, h, n, times, { color, pct })` | 一格一格爬的进度条，times 是每格亮起的秒数 |
| `levelBar(S, parent, x, y, w, h, [[秒, 0–1]…], { label })` | 余量条（低于 25% 变红） |

## 真实素材

| 函数 | 说明 |
|---|---|
| `photo(parent, { x, y, w, h, src, cap, credit, rot, at, out })` | 相片卡（截图）。x,y 是图片左上角。返回的组有 `.inner`（打码时用） |
| `redact(parent, x, y, w, h, { at })` | 马赛克打码块 |
| `demoTag(parent, x, y, at)` | 「示意」角标 |
| `win(parent, x, y, w, h, title, { at })` | 应用窗口卡（内容区从 y+54 开始） |
| `loadFrames(dir, n)` + `videoCard(S, parent, { x, y, w, h, frames, vmap, at })` | 录屏窗口：`vmap=[[片段秒, 录屏秒], …]` |
| `preload(urls)` | 预加载图片（也可以用 clip 的 `assets`） |

录屏先只截取片段里**实际用到的那几秒**再抽成图片序列（建议 `fps=15` 或 `24`，避免把几分钟原录屏全抽成数千张图撑爆浏览器内存）：

```
ffmpeg -ss 00:00:05 -t 10 -i assets/录屏.mp4 -vf "fps=15,scale=1280:-2" -q:v 3 assets/录屏帧/%04d.jpg
```

```js
const frames = await loadFrames("../assets/录屏帧", 150);   // 在 build 外面、clip 之前 await
videoCard(S, S.svg, { x: 200, y: 240, w: 800, h: 450, frames, fps: 15, vmap: [[2, 0], [12, 10]], at: 1.5 });
```

## 小道具

`cloud(parent, cx, cy, w, { text })` 云朵 · `folder(parent, cx, cy, w, h, { label })` 文件夹 · `miniFolder(g, fill)` 小文件夹（以 0,0 为中心）· `doc(parent, cx, top, { ext })` 文件 · `fileIcon(parent, cx, top, "PDF")` 带格式签的文件 · `clock(S, parent, cx, cy, r, { spin: [t0, t1] })` 指针飞转的时钟 · `flyArc(S, g, from, to, t0)` 沿弧线飞过去

---

## 小角色（可选）

若 `style.js` 里 `character` 设为 `null`，直接走纯图文模式，不要调用 `character()`。

```js
const m = character(S, {
  show: [0.5, 20],                          // 入场秒, 退场秒（可省）
  keys: [                                   // 位置关键帧，第一项是入场位置
    { t: [0.5, 0.5], x: 300, y: 780 },
    { t: [1.0, 2.6], x: 600, y: 780 },                       // 走过去（自动脚步声）
    { t: [3.0, 3.6], x: 800, y: 780, via: "jump", h: 100 },  // 跳过去
    { t: [5.0, 6.0], x: 900, y: 600, via: [[820, 600], [880, 560]] }, // 沿曲线飞过去
  ],
  acts: [                                   // 动作时间段
    [4.0, 5.0, { pose: "scratch" }],        // 挠头 = 出问题
    [6.0, 7.0, { pose: "cheer" }],          // 欢呼 = 解决
    [7.0, 9.0, { pose: "sit", sleepy: true, zz: true }], // 坐下等
    [9.0, 10.0, { pose: "point", happy: true }],        // 指 + 笑
    [10.0, 12.0, { pose: "carry" }],        // 双手举东西（配 holding）
    [12.0, 13.0, { pose: "idea", bulb: true }],         // 想到办法（头顶亮手绘灯泡）
    [13.0, 14.0, { q: true, face: -1 }],    // 只冒问号，朝左
  ],
  hops: [[6.0, "✦"], [8.5]],                // 原地蹦一下（可带小字）
  look: undefined,                          // 可选：换一个角色定义（默认用 style.character）
  scale: 1,                                 // 可选：整体缩放
  note: true,                               // 可选：false = 不显示占位角色旁的小字
});
holding(S, m, [[10.0, 12.0]], (g) => miniFolder(el("g", { transform: `translate(${m.w / 2} -22)` }, g)));
```

- (x, y) 是角色**脚底中心**。地面线建议 y = 760–800。
- 方向：往左走自动朝左，往右走自动朝右；`face` 可以强制。
- 同一段可以有多个角色实例（比如风格预览里一排姿势）。

### 掉坑 / 跳出坑

```js
const P = pit(S, 1000, 780, { at: 7.6, w: 210, sign: "误区 1" });  // 坑口中心 (1000,780)，7.6 秒冒出来
const f = P.fall(8.4);                       // 8.4 秒起跳掉进去，落地后自动挠头
const c = P.climb(12.0, { to: [800, 780] }); // 12 秒跳出来，落到 (800,780) 欢呼
character(S, {
  keys: [{ t: [0, 0], x: 860, y: 780 }, ...f.keys, ...c.keys],
  acts: [...f.acts, ...c.acts],
  hops: [...c.hops],
});
```

- 角色在坑里时，坑口前沿会自动用当前底色 + 底纹盖住它的下半截。
- 一开场就在坑里：`keys` 第一项写 `{ t: [0, 0], x: P.x, y: P.inY }`，再 `P.climb(…)`。
- 一整段都待在坑里：`P.stay(t0, t1)`。

### 章节进度条（支持 `dots` / `pills` / `bar` 三种样式）

```js
// 1. 横屏默认：右上角手绘圆点
const bar = chapterBar(S, { items: ["看土", "浇透", "倒水"], cur: 0 });
bar.light(1, 3.8);                  // 3.8 秒第 1 个节点亮起
bar.check(1, 8.8).light(2, 8.95);   // 8.8 秒第 1 个打 ✓，第 2 个亮起

// 2. 竖屏默认（"pills" 顶部通栏胶囊）或极简顶边条（"bar"），支持每段平滑演进进度
chapterBar(S, {
  items: ["分类型", "改方法", "看结果"],
  style: "pills",                   // 或 "bar"
  cur: 0,
  spans: [[0.2, 7.4], [7.6, 12.6], [12.6, 14.2]], // 每章随时间平滑填充进度
});
```

- `items` 也可以传 `{ icon: "01", name: "看土" }` 自定义圆圈内文字（不建议填彩色 Emoji，跨平台无头渲染容易退化）。
- `cur: 2` = 开场就亮第 2 个，前面的自动带 ✓。`cur: 0` = 都不亮，自己调 `light` 或传 `spans` / `bar.progress(k, t0, t1)`。
- 单独导出透明底进度条给真人 A-roll 叠用：改好 `clips/_进度条透明覆盖.html` 后运行 `node scripts/render.mjs clips/_进度条透明覆盖.html --alpha`。

---

## 音效

`S.cue(秒, "名字", 时长?)`。时长只对 `pencil` `up` `down` `whoosh` `fall` 有用。

| 名字 | 声音 | 常配 |
|---|---|---|
| `pop` | 啵 | 元素弹出 |
| `pencil` | 沙沙 | 画线、画圈、下划线 |
| `stamp` | 咚（低） | 盖章 |
| `check` | 叮叮（短） | 打勾 |
| `ding` | 叮～ | 亮起、提示 |
| `save` | 叮叮 | 收进去、保存 |
| `success` | 上行和弦 | 解决了、欢呼 |
| `fail` | 哔—呜 | 失败 |
| `error` | 低沉两声 | 出错、警告 |
| `huh` | 嗯？ | 困惑、挠头 |
| `hop` | 咻 | 蹦、跳 |
| `step` | 小碎步 | 走路（自动加） |
| `up` / `down` | 往上 / 往下滑 | 上涨 / 下降 |
| `whoosh` | 呼—— | 飞过、倒水、传输 |
| `sparkle` | 闪一下 | 变好、出现亮点 |
| `tick` | 轻点 | 打字、计数（自动加） |
| `scratch` | 唰 | 划掉 |
| `fall` / `thud` | 咻—— / 咚 | 掉坑（pit 自动加） |

- 音效是代码合成的 8-bit 声音，没有版权问题。总音量在 style.js 的 `sfxGain` 调（默认 0.62，最响峰值约 -17dB）。
- 一句话最多一两个音效。同一时刻别叠三个以上。

---

## 脚本

| 命令 | 作用 |
|---|---|
| `node scripts/check-env.mjs` | 环境检查，缺什么说什么 |
| `node scripts/srt.mjs 口播.srt [--from 秒 --to 秒]` | 列出字幕时间、停顿；算片段内时间 |
| `node scripts/snap.mjs clips/01_x.html 1.5 4 8 [--zones]` | 抽帧成图片（out/snap/），不写秒数就每 2 秒一张 |
| `node scripts/render.mjs clips/01_x.html [更多…] [--draft] [--jobs 2] [--alpha]` | 渲染：out/<名字>_带音效.mp4 和 _无声.mp4。`--draft` 草稿画质；`--jobs N` 多段并发；`--alpha` 导出透明底 ProRes 4444 `.mov`（用于 A-roll 进度条叠加） |
| `node scripts/zonecheck.mjs out/01_x_无声.mp4 [更多…]` | 留白区逐帧检查（自动适配 16:9 / 3:4 / 9:16 分辨率、底色纸纹、头像/字幕及 9:16 平台按钮区） |
| `node scripts/preview.mjs [clips/01_x.html]` | 在浏览器里预览（Ctrl+C 关闭） |
| `node <skill>/scripts/init-project.mjs <文件夹> [--update]` | 新建项目 / 只更新引擎和脚本 |

渲染规格：2 倍超采样（3840×2160 无损截图，lanczos 缩回 1080p），30fps，x264 CRF 10，yuv420p，BT.709。音轨 AAC 192k。
