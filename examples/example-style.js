/** 示例风格：一个虚构的「植物小课堂」账号。
 * 演示用暖纸白 + 极淡点阵 + 顶部色带标题 + 林间鼠尾草绿整套配色；角色用引擎自带的占位小方块。 */
export default {
  base: import.meta.url,
  configured: true,
  name: "植物小课堂（示例）",
  paper: "dots",
  headerStyle: "bar",
  crumb: "🌱 植物小课堂  /  浇水这件小事",
  sketch: { roughness: 1.0, radius: 12 },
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
  character: "placeholder",
  zones: { avatar: { x: 1500, y: 660, w: 420, h: 420 }, subtitle: { y: 860 } },
};
