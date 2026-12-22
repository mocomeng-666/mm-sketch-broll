/**
 * 示例：PNG / SVG 贴图姿势包角色（type: "sprites"）
 * 正式使用时，把下面的路径换成你自己用生图工具生成的 4–6 张透明底 Q 版姿势 PNG 即可。
 * 引擎会自动预加载、按时间切换姿势，并叠加弹性入场、蹦跳、头顶问号 / 灯泡 / Z z 等动效。
 */
export default {
  name: "示例小茶杯（贴图包）",
  type: "sprites",
  base: import.meta.url,
  w: 170,
  h: 190,
  flipDefault: 1,
  poses: {
    idle: "./assets/demo-sprites/idle.svg",
    point: "./assets/demo-sprites/point.svg",
    scratch: "./assets/demo-sprites/scratch.svg",
    cheer: "./assets/demo-sprites/idea.svg",
    idea: "./assets/demo-sprites/idea.svg",
  },
};
