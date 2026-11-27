/**
 * 占位角色：一个画着两只眼睛的手绘圆角小方块。
 * 它只是用来跑通流程的「替身」——请照着 references/character-design.md 设计你自己的角色，
 * 再按这个文件的格式写一份 characters/my-character.js，在 style.js 里换掉它。
 *
 * 角色定义格式（引擎 character() 读取）：
 *   w, h      角色格子大小（像素）。脚底在 y = h，水平中心 x = w / 2。建议 80–120。
 *   sitDrop   坐下时身体下沉多少（通常 = 腿长）
 *   note      旁边的小字（可省略）。你自己的角色请删掉这一行
 *   parts     各个部件：SVG 字符串，或 (g, kit) => {…} 函数（kit.shape / kit.line 能画手绘线）
 *     body       身体（必需）
 *     eyes / eyesClosed     睁眼 / 闭眼（眨眼、睡着时切换）
 *     mouth / smile         平时的嘴 / 笑（开心、欢呼时切换）
 *     legsA / legsB / legsSit   站立&走路第 1 帧 / 走路第 2 帧 / 坐下
 *     armsIdle              平时的手（做其他手部动作时自动隐藏）
 *     armScratch            挠头（一只手举到头侧）
 *     armPoint              指向前方
 *     armsUp                欢呼（双手举起）
 *     armsCarry             双手举过头顶托着东西（配合 holding()）
 */
const INK = "#37352F";
const W = 96, H = 96, TOP = 10, BOT = 78;   // 身体从 y=10 到 y=78，下面是腿
const stroke = (d, w = 4) => `<path d="${d}" stroke="${INK}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;

export default {
  name: "占位小方块",
  w: W, h: H,
  sitDrop: 14,
  note: "替换成你的角色",
  parts: {
    body: (g, k) => k.shape(g, "path", [k.roundRect(10, TOP, 76, BOT - TOP, 18)], { fill: "#F1F1EF", stroke: INK, w: 3.5, r: 0.9 }),
    eyes: `<circle cx="36" cy="38" r="5.5" fill="${INK}"/><circle cx="62" cy="38" r="5.5" fill="${INK}"/>`,
    eyesClosed: stroke("M30 39 L42 39 M56 39 L68 39", 3.5),
    mouth: stroke("M43 56 L55 56", 3.5),
    smile: stroke("M40 53 Q49 63 58 53", 3.5),
    legsA: stroke("M36 78 L34 94 M60 78 L62 94"),
    legsB: stroke("M36 78 L28 92 M60 78 L68 92"),
    legsSit: stroke("M30 80 L22 82 M66 80 L74 82"),
    armsIdle: stroke("M10 52 L2 64 M86 52 L94 64"),
    armScratch: stroke("M10 52 L2 64 M86 50 L100 36 L92 14"),
    armPoint: stroke("M10 52 L2 64 M86 48 L116 46"),
    armsUp: stroke("M10 46 L-6 24 M86 46 L102 24"),
    armsCarry: stroke("M12 40 L14 2 M84 40 L82 2"),
  },
};
