/**
 * 你的个人风格：第一次使用前和 AI 一起定好，以后每期直接沿用。
 * 改完抽帧看一眼：node scripts/snap.mjs clips/风格预览.html 4.5 --zones
 *
 * 确认风格并填好下面各项后，把 configured 改成 true，才能渲染正式片段。
 * （只跑草稿 --draft、风格预览、角色测试不受限制。）
 */
export default {
  base: import.meta.url,          // 别删：用来找到下面 character / fonts 的相对路径

  // 风格确认开关：完成第 2 步个人视觉定制后改成 true（未改前 render.mjs 会拦截正式渲染）
  configured: false,

  name: "我的风格",

  // 0. 画幅："16:9" 横屏 1920×1080（默认） | "3:4" 小红书竖屏 1080×1440 | "9:16" 全屏竖屏 1080×1920
  aspect: "16:9",

  // 1. 纸感底纹："plain" 纯色 | "dots" 极淡点阵 | "grid" 极淡方格 | "lines" 极淡横线
  paper: "plain",
  // 可选：底纹颜色，不填默认极淡墨灰
  // paperColor: "rgba(47,46,43,0.11)",

  // 2. 标题版式：
  //    "left-clean" 左对齐清爽版（左侧细色条 + 大标题，无面包屑）
  //    "center"     居中极简版（居中大标题 + 短强调线）
  //    "bar"        顶部色带版（顶部细色条 + 胶囊小标 + 左对齐标题）
  //    "crumb"      系列面包屑版（左上小字 + 左对齐标题，适合系列栏目）
  headerStyle: "left-clean",

  // 顶部小字（仅在 "bar" / "crumb" / "center" 版式下需要；不需要留空 "" 即可）
  crumb: "",

  // 3. 卡片质感与进度条样式：
  //    cardStyle:    "sketch" 笔记细边卡（默认） | "soft" 纯白圆角轻投影卡（竖屏小屏更清爽）
  //    chapterStyle: null 自动（横屏圆点 / 竖屏顶部胶囊） | "dots" 手绘圆点 | "pills" 顶部通栏胶囊 | "bar" 顶边细演进条
  cardStyle: "sketch",
  chapterStyle: null,

  // 4. 手绘质感：
  //    roughness 手绘抖动度：0.6 偏利落干净 | 1.0 标准手绘 | 1.5 偏随性涂鸦
  //    radius    卡片圆角：4 偏方正 | 10 中等 | 18 偏圆润
  sketch: {
    roughness: 1.0,
    radius: 10,
  },

  // 5. 整套配色（建议整组替换，不要只改一个主色）：
  //    下面四套是互不撞脸的参考配方，选一套再微调，或者按你的账号主色重新配整套：
  //
  //    【A · 林间鼠尾草（清新知识 / 生活 / 效率）】
  //      bg: "#FAF7F2", ink: "#2C302E", accent: "#2E7D6B", accentT: "#E2F0EC",
  //      highlight: "#D4A441", danger: "#C85A4B", dangerT: "#FBEAE7", ok: "#2E7D6B", okT: "#E2F0EC"
  //
  //    【B · 暖陶土手账（成长 / 读书 / 美食 / 日常）】
  //      bg: "#FBF6EF", ink: "#3A2F2A", accent: "#C4623D", accentT: "#F9E7DF",
  //      highlight: "#E0AE42", danger: "#B93D3D", dangerT: "#F9E2E2", ok: "#4F825A", okT: "#E5F0E7"
  //
  //    【C · 雾霾靛青（商业 / 职场 / 逻辑分析）】
  //      bg: "#F7F8FA", ink: "#252B36", accent: "#3B5B8C", accentT: "#E3EAF4",
  //      highlight: "#C99A3B", danger: "#C64B4B", dangerT: "#F8E5E5", ok: "#2F7D6A", okT: "#E1EFEA"
  //
  //    【D · 石墨莓果（观点 / 测评 / 审美创作）】
  //      bg: "#FFFFFF", ink: "#2B2226", accent: "#B54873", accentT: "#F6E3EC",
  //      highlight: "#D69E36", danger: "#C94444", dangerT: "#F9E4E4", ok: "#3D8067", okT: "#E2F0EA"
  colors: {
    bg: "#FAF7F2",
    ink: "#2C302E",
    accent: "#2E7D6B",
    accentT: "#E2F0EC",
    highlight: "#D4A441",
    danger: "#C85A4B",
    dangerT: "#FBEAE7",
    ok: "#2E7D6B",
    okT: "#E2F0EC",
  },

  // 6. 小角色（三选一，不能直接用占位方块出正片）：
  //    - 原创 SVG 角色：按 references/character-design.md 写好后改成 "./characters/my-character.js"
  //    - Q 版 PNG 贴图姿势包：按 references/character-design.md 生成 4–6 张透明底姿势图，建 "./characters/my-avatar.js"（type: "sprites"）
  //    - 不用角色（纯手绘图文模式）：改成 null
  character: "placeholder",

  // 7. 字体（可选）。默认 Geist（英文）+ Noto Sans SC（中文），已自带且可商用。
  //    想换字体（比如圆体 / 宋体以拉开气质）：把 .ttf / .woff2 放进 fonts/，确认允许商用后取消下面注释：
  // fonts: [{ family: "My Font", url: "./fonts/MyFont.ttf" }],
  // font: '"My Font","Noto Sans SC",sans-serif',

  // 8. 音效总音量（默认 0.62，最响峰值约 -17dB，垫在人声下面）。嫌小可调到 0.8–1.0
  sfxGain: 0.62,

  // 9. 留白区（不填则自动按上面的 aspect 套用默认留白区；想改位置或关闭某块时取消注释）：
  //    16:9 横屏参考：
  //      - 右下角圆形小头像：{ x: 1500, y: 660, w: 420, h: 420 }
  //      - 右下角矩形画中画：{ x: 1300, y: 600, w: 620, h: 480 }
  //      - 底部字幕区：{ y: 860 }
  //    3:4 竖屏参考（默认已启用）：
  //      - 右下角竖框画中画：{ x: 700, y: 780, w: 340, h: 400 }，字幕区：{ y: 1190 }
  //    9:16 竖屏参考（默认头像区为 null，避免撞右侧点赞栏；字幕区 y: 1500，右侧平台按钮区自动避让）：
  //      - 需要画中画可放左下角：{ x: 40, y: 1120, w: 300, h: 360 }
  //    全屏 B-roll（不留头像小窗）：avatar: null
  // zones: {
  //   avatar: { x: 1500, y: 660, w: 420, h: 420 },
  //   subtitle: { y: 860 },
  // },
};
