/** 示例风格：3:4 小红书竖屏（1080×1440）+ 暖陶土色板 + 纯白轻投影卡 + 顶部胶囊进度条 + 贴图姿势包角色 */
export default {
  base: import.meta.url,
  configured: true,
  name: "手账竖屏示例（3:4）",
  aspect: "3:4",
  paper: "dots",
  headerStyle: "crumb",
  crumb: "第 1 步",
  cardStyle: "soft",
  chapterStyle: "pills",
  sketch: { roughness: 0.9, radius: 16 },
  colors: {
    bg: "#FBF6EF",
    ink: "#3A2F2A",
    accent: "#C4623D",
    accentT: "#F9E7DF",
    highlight: "#E0AE42",
    danger: "#B93D3D",
    dangerT: "#F9E2E2",
    ok: "#4F825A",
    okT: "#E5F0E7",
  },
  character: "./demo-sprite-char.js",
  // zones 留空即自动套用 3:4 默认留白区（右下竖框画中画 x:700 y:780 w:340 h:400，字幕区 y≥1190）
};
