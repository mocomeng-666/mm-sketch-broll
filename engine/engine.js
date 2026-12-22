/**
 * mm-sketch-broll 引擎：极简手绘笔记风 B-roll（浅色纸感底 + rough.js 手绘线 + 只放关键词）+ 可选原创小角色 + 8-bit 合成音效。
 *
 * 核心约定
 *  - 画面全部由 seek(t) 决定：CSS 动画全部暂停后按时间定帧，JS 动画在 render(t) 里按时间算，
 *    所以浏览器预览和逐帧渲染出来的视频完全一致。
 *  - 一个片段 = 一个 html 文件，调用 clip({ style, title, dur, build }) 。build(S) 里用下面的组件搭画面。
 *  - 个人风格（主色、小角色、顶部小字、字体、留白区）都在 style.js 里，由 clip({ style }) 传进来。
 *  - 留白区（默认）：右下角口播头像区 x≥1500 且 y≥660（420×420）什么都不放；
 *    底部字幕区 y≥860 整条不放文字 / 卡片 / 图标 / 角色。主要内容放在 y≈180–840。
 *
 * 速查文档：references/engine-api.md
 */
import rough from "./vendor/rough.esm.js";

const NS = "http://www.w3.org/2000/svg";

/* ───────── 配色：基础低饱和色板，全部可在 style.js 的 colors 里整套覆盖 ───────── */
export const C = {
  bg: "#FFFFFF", ink: "#2F2E2B", ink2: "#706E69", ink3: "#A29F98", line: "rgba(47,46,43,.16)", gray: "#F2F1EE",
  blue: "#3B6EA5", blueT: "#E4EDF6", green: "#2E7D6B", greenT: "#E2F0EC", orange: "#C86D2D", orangeT: "#F9EBDF",
  red: "#C94A4A", redT: "#F9E5E5", yellow: "#C49532", yellowT: "#FBF2DC", pink: "#B85B85", pinkT: "#F5E4EC",
  purple: "#7A5FA0", purpleT: "#ECE6F4",
  accent: "#2E7D6B", accentT: "#E2F0EC",   // 主色 / 主色浅底：style.colors 里改
  highlight: "#C49532",                    // 荧光笔下划线默认色
  danger: "#C94A4A", dangerT: "#F9E5E5",   // 警告 / 盖章 / 划掉默认色
  ok: "#2E7D6B", okT: "#E2F0EC",           // 完成 / 打勾默认色
};
export let FONT = '"Geist","Noto Sans SC",sans-serif';
export let MONO = '"Geist Mono","Noto Sans SC",monospace';
/** 画幅预设：16:9 横屏（默认）/ 3:4 小红书竖屏 / 9:16 全屏竖屏（抖音/视频号/小红书全屏） */
export const ASPECTS = {
  "16:9": {
    w: 1920, h: 1080,
    zones: { avatar: { x: 1500, y: 660, w: 420, h: 420 }, subtitle: { y: 860 }, platformRight: null, platformBottom: null },
    safe: { contentTop: 180, contentBottom: 840, groundY: 780 },
  },
  "3:4": {
    w: 1080, h: 1440,
    zones: { avatar: { x: 700, y: 780, w: 340, h: 400 }, subtitle: { y: 1190 }, platformRight: null, platformBottom: null },
    safe: { contentTop: 230, contentBottom: 840, groundY: 1130 },
  },
  "9:16": {
    w: 1080, h: 1920,
    zones: {
      avatar: null,
      subtitle: { y: 1500 },
      platformRight: { x: 920, y: 900, w: 160, h: 600 },
      platformBottom: { y: 1620 },
    },
    safe: { contentTop: 260, contentBottom: 1180, groundY: 1450 },
  },
};
/** 当前画布尺寸与安全区（clip 时按 style.aspect 写入） */
export const CANVAS = { w: 1920, h: 1080, aspect: "16:9", isVertical: false, safe: { ...ASPECTS["16:9"].safe } };
/** 留白区（style.zones 可改，设为 null 表示不留该区）。avatar：口播头像区；subtitle：字幕区上沿 y；platformRight / platformBottom：9:16 平台按钮与文案区 */
export const ZONES = { avatar: { x: 1500, y: 660, w: 420, h: 420 }, subtitle: { y: 860 }, platformRight: null, platformBottom: null };
/** 当前风格（clip 时写入），组件里可以读 STYLE.aspect / STYLE.cardStyle / STYLE.chapterStyle / STYLE.crumb / STYLE.character / STYLE.paper / STYLE.headerStyle / STYLE.sketch 等 */
export const STYLE = {
  aspect: "16:9",
  crumb: "",
  character: null,
  characterRef: null,
  configured: true,
  paper: "plain",
  paperColor: "",
  headerStyle: "left-clean",
  cardStyle: "sketch",
  chapterStyle: null,
  sketch: { roughness: 1.0, radius: 10 },
};

/* ───────── 基础 ───────── */
export function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) if (attrs[k] !== undefined) e.setAttribute(k, attrs[k]);
  parent && parent.appendChild(e);
  return e;
}
const EASE = { out: "cubic-bezier(.2,.8,.3,1)", inout: "cubic-bezier(.65,0,.35,1)", lin: "linear", pop: "cubic-bezier(.3,1.4,.5,1)" };
/** 给元素挂一串 CSS 动画：[[名字, 开始秒, 时长, 缓动, 次数]]。第一段 both（开始前停在第一帧），后面的 forwards。
 *  可用名字（engine.css）：fadeIn fadeOut dim half rise pop stamp draw pulse shake blink flowDash spin */
export function anim(e, list) {
  e.classList.add("tb");
  e.style.animation = list.map(([n, at, d = 0.5, ez = "out", it = 1], i) =>
    `${n} ${d}s ${EASE[ez] ?? ez} ${at}s ${it} ${i ? "forwards" : "both"}`).join(",");
  return e;
}
const ANIM = { fade: "fadeIn", rise: "rise", pop: "pop", stamp: "stamp" };
/** 一个会在 at 秒出现的组（a = fade / rise / pop / stamp）；out 给了就在 out 秒淡出 */
export function grp(parent, at, a = "fade", out, d) {
  const g = el("g", {}, parent);
  if (at !== undefined) {
    const list = [[ANIM[a] ?? a, at, d ?? (a === "pop" ? 0.45 : 0.5), "out"]];
    if (out !== undefined) list.push(["fadeOut", out, 0.4]);
    anim(g, list);
  }
  return g;
}
/** 文字。(x,y) 是文字中心线；anchor = start / middle / end */
export function txt(parent, x, y, s, { size = 34, weight = 600, fill = C.ink, anchor = "middle", family = FONT, at, a = "fade", out, ls } = {}) {
  const e = el("text", { x, y, "font-size": size, "font-weight": weight, fill, "text-anchor": anchor, "dominant-baseline": "central", style: `font-family:${family}${ls ? `;letter-spacing:${ls}` : ""}` }, parent);
  e.textContent = s;
  if (at !== undefined) { const l = [[ANIM[a] ?? a, at, 0.5]]; if (out !== undefined) l.push(["fadeOut", out, 0.4]); anim(e, l); }
  return e;
}
/** 粗略估字宽（中文按 1em，ASCII 按 0.56em / 等宽 0.6em） */
export function textW(s, size, mono = false) {
  let w = 0;
  for (const ch of s) w += /[\u0000-ÿ]/.test(ch) ? (mono ? 0.6 : 0.56) : 1;
  return w * size;
}

/* ───────── 手绘线条（rough.js，固定 seed，保证每一帧画出来都一样） ───────── */
const gen = rough.generator();
let SEED = 11;
/** 手绘线：d 是 SVG path，at 秒起笔、dur 秒画完。dash 给了就是虚线（整体淡入） */
export function line(parent, d, color = C.ink, at = 0, dur = 0.7, w = 4, { rough: r = 1.1, dash, ez = "inout", opacity } = {}) {
  const rr = r * (STYLE.sketch?.roughness ?? 1);
  const ps = gen.toPaths(gen.path(d, { stroke: color, strokeWidth: w, roughness: rr, bowing: 1.2, seed: SEED++ }));
  const g = el("g", opacity !== undefined ? { opacity } : {}, parent);
  ps.forEach((p) => {
    const e = el("path", { d: p.d, stroke: color, "stroke-width": p.strokeWidth, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round", pathLength: 1 }, g);
    if (dash) { e.setAttribute("stroke-dasharray", dash); e.removeAttribute("pathLength"); }
    else { e.setAttribute("stroke-dasharray", "1 1"); anim(e, [["draw", at, dur, ez]]); }
  });
  if (dash) anim(g, [["fadeIn", at, dur]]);
  return g;
}
/** 实心手绘形状：kind = rect [x,y,w,h] / circle [cx,cy,直径] / ellipse [cx,cy,w,h] / path [d]。返回组（不带动画） */
export function shape(parent, kind, args, { fill = "#fff", stroke = C.ink, w = 2.5, r = 1, fillStyle = "solid" } = {}) {
  const rr = r * (STYLE.sketch?.roughness ?? 1);
  const o = { fill, stroke, strokeWidth: w, roughness: rr, fillStyle, seed: SEED++ };
  const dw = kind === "rect" ? gen.rectangle(...args, o) : kind === "circle" ? gen.circle(...args, o)
    : kind === "ellipse" ? gen.ellipse(...args, o) : gen.path(args[0], o);
  const g = el("g", {}, parent);
  gen.toPaths(dw).forEach((p) => el("path", { d: p.d, stroke: p.stroke, "stroke-width": p.strokeWidth, fill: p.fill || "none", "stroke-linejoin": "round" }, g));
  return g;
}
/** 圆角矩形的 path（给 shape(…, "path", [roundRect(...)]) 用） */
export function roundRect(x, y, w, h, r = 16) {
  return `M${x + r} ${y} L${x + w - r} ${y} Q${x + w} ${y} ${x + w} ${y + r} L${x + w} ${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} L${x + r} ${y + h} Q${x} ${y + h} ${x} ${y + h - r} L${x} ${y + r} Q${x} ${y} ${x + r} ${y} Z`;
}
/** 箭头头部 */
export function arrowHead(parent, x, y, ang, color = C.ink, at = 0, size = 22, w = 4) {
  const a1 = ang + Math.PI * 0.82, a2 = ang - Math.PI * 0.82;
  return line(parent, `M${x + Math.cos(a1) * size} ${y + Math.sin(a1) * size} L${x} ${y} L${x + Math.cos(a2) * size} ${y + Math.sin(a2) * size}`, color, at, 0.25, w);
}
/** 手绘箭头：从 (x1,y1) 画到 (x2,y2)，at 秒起笔；bend 给了就是弯的（控制点偏移像素） */
export function arrow(parent, x1, y1, x2, y2, color = C.ink, at = 0, { dur = 0.5, w = 4, size = 22, bend = 0, dash } = {}) {
  const g = el("g", {}, parent);
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, L = Math.hypot(x2 - x1, y2 - y1) || 1;
  const cx = mx - ((y2 - y1) / L) * bend, cy = my + ((x2 - x1) / L) * bend;
  line(g, bend ? `M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}` : `M${x1} ${y1} L${x2} ${y2}`, color, at, dur, w, { dash });
  arrowHead(g, x2, y2, Math.atan2(y2 - (bend ? cy : y1), x2 - (bend ? cx : x1)), color, at + dur * 0.85, size, w);
  return g;
}
/** 关键词下面画一道荧光笔下划线（默认用 C.highlight，半透明、粗） */
export function underline(parent, x1, y, x2, at = 0, color = C.highlight, { w = 12, dur = 0.45, opacity = 0.55 } = {}) {
  return line(parent, `M${x1} ${y} L${x2} ${y - 3}`, color, at, dur, w, { rough: 0.8, opacity });
}
/** 手绘圈：围住某处（从左上方起笔，收尾略超出一点，像随手圈的） */
export function ring(parent, cx, cy, rx, ry, color = C.danger, at = 0, dur = 0.5, w = 4.5) {
  const pts = [];
  for (let i = 0; i <= 56; i++) { const u = i / 56, th = -2.6 + u * 2.18 * Math.PI, k = 1 + 0.07 * u; pts.push(`${(cx + Math.cos(th) * rx * k).toFixed(1)} ${(cy + Math.sin(th) * ry * k).toFixed(1)}`); }
  return line(parent, "M" + pts.join(" L"), color, at, dur, w, { rough: 0.5 });
}
/** 手绘 ✕ */
export function cross(parent, cx, cy, s, at, color = C.danger, w = 7) {
  const g = el("g", {}, parent);
  line(g, `M${cx - s} ${cy - s} L${cx + s} ${cy + s}`, color, at, 0.2, w);
  line(g, `M${cx + s} ${cy - s} L${cx - s} ${cy + s}`, color, at + 0.2, 0.2, w);
  return g;
}
/** 划掉一行字：从 x1 到 x2，y 是文字中心线 */
export function strike(parent, x1, y, x2, at, color = C.danger, w = 6) { return line(parent, `M${x1} ${y + 5} L${x2} ${y - 5}`, color, at, 0.3, w); }
/** 手绘 ✓ */
export function checkMark(parent, cx, cy, s, at, color = C.ok, w = 7) { return line(parent, `M${cx - s} ${cy} L${cx - s * 0.3} ${cy + s * 0.7} L${cx + s} ${cy - s * 0.8}`, color, at, 0.35, w); }

/* ───────── 页面组件 ───────── */
/** 顶部标题区：按 style.headerStyle 渲染四种版式：
 *  - "left-clean"（默认）：左侧细色条 + 左对齐大标题，清爽无面包屑
 *  - "center"：居中大标题 + 底部短强调线（若传 crumb 则居中显示在上方）
 *  - "bar"：顶部通栏细强调条 + 胶囊小标 + 左对齐大标题
 *  - "crumb"：左上灰字面包屑 + 左对齐大标题（系列栏目用）
 */
export function header(S, title, at = 0.15, crumb = S.crumb ?? STYLE.crumb, opts = {}) {
  const mode = opts.headerStyle ?? STYLE.headerStyle ?? "left-clean";
  const W = CANVAS.w, cx = W / 2, vert = CANVAS.isVertical;
  const mx = opts.x ?? (vert ? 52 : 80);
  const dy = opts.yOffset ?? (CANVAS.aspect === "9:16" ? 168 : vert ? 84 : 0);
  const ts = opts.size ?? (vert ? 64 : 58);
  const cs = vert ? 32 : 22;
  if (mode === "center") {
    if (crumb) txt(S.svg, cx, dy + (vert ? 46 : 54), crumb, { size: cs, weight: 700, fill: C.ink2, anchor: "middle", at });
    const t = txt(S.svg, cx, dy + (crumb ? (vert ? 114 : 112) : 98), title, { size: ts, weight: 800, anchor: "middle", at: at + 0.12, a: "rise" });
    const g = grp(S.svg, at + 0.25, "pop");
    el("rect", { x: cx - 44, y: dy + (crumb ? (vert ? 162 : 152) : 144), width: 88, height: 6, rx: 3, fill: C.accent }, g);
    return t;
  }
  if (mode === "bar") {
    if (!vert) {
      const bar = grp(S.svg, at, "fade");
      el("rect", { x: 0, y: 0, width: W, height: 10, fill: C.accent }, bar);
    }
    if (crumb) {
      const bw = textW(crumb, cs) + 36, bh = vert ? 48 : 40;
      const pill = grp(S.svg, at + 0.05, "fade");
      box(pill, mx, dy + 30, bw, bh, { fill: C.accentT, stroke: "none", rx: bh / 2, shadow: false });
      txt(pill, mx + bw / 2, dy + 30 + bh / 2 + 1, crumb, { size: cs, weight: 700, fill: C.accent });
    }
    return txt(S.svg, mx, dy + (crumb ? (vert ? 132 : 138) : 108), title, { size: ts, weight: 800, anchor: "start", at: at + 0.15, a: "rise" });
  }
  if (mode === "crumb") {
    if (crumb) txt(S.svg, mx, dy + 36, crumb, { size: vert ? 32 : 26, weight: 700, fill: vert ? C.accent : C.ink2, anchor: "start", at });
    return txt(S.svg, mx, dy + (crumb ? (vert ? 106 : 142) : 96), title, { size: vert ? 66 : 60, weight: 800, anchor: "start", at: at + 0.15, a: "rise" });
  }
  // left-clean
  const g = grp(S.svg, at, "rise");
  el("rect", { x: mx, y: dy + (vert ? 64 : 68), width: 8, height: vert ? 66 : 64, rx: 4, fill: C.accent }, g);
  return txt(S.svg, mx + 26, dy + (vert ? 98 : 102), title, { size: ts, weight: 800, anchor: "start", at: at + 0.1, a: "rise" });
}
/** 笔记风小卡：支持 style.cardStyle = "sketch"（细边卡，默认）或 "soft"（纯白圆角 + 轻投影） */
export function box(parent, x, y, w, h, { fill = "#fff", stroke, rx, sw = 2, shadow } = {}) {
  const isSoft = STYLE.cardStyle === "soft";
  const r = rx ?? (isSoft ? Math.max(14, STYLE.sketch?.radius ?? 14) : STYLE.sketch?.radius ?? 10);
  const useShadow = shadow ?? (isSoft && fill === "#fff");
  const st = stroke ?? (useShadow ? "rgba(47,46,43,0.06)" : C.line);
  const attrs = { x, y, width: w, height: h, rx: r, fill, stroke: st, "stroke-width": useShadow ? 1 : sw };
  if (useShadow) attrs.filter = "url(#soft-shadow)";
  return el("rect", attrs, parent);
}
/** 关键词标签：(x,y) 是中心 */
export function label(parent, x, y, s, at, { size = 28, fill = "#fff", color = C.ink, out, weight = 500 } = {}) {
  const w = textW(s, size) + 40, h = size * 2;
  const g = grp(parent, at, "rise", out);
  box(g, x - w / 2, y - h / 2, w, h, { fill, stroke: fill === "#fff" ? C.line : "none" });
  txt(g, x, y + 1, s, { size, weight, fill: color });
  return g;
}
/** 「英文 + 中文」双语标签（英文用等宽字），(x,y) 是中心 */
export function tag(parent, x, y, en, zh, at, color = C.accent, { size = 28, out } = {}) {
  const ew = textW(en, size, true), zw = textW(zh, size), pad = 22, gap = 14, w = ew + gap + zw + pad * 2, h = size * 2.2;
  const g = grp(parent, at, "pop", out);
  box(g, x - w / 2, y - h / 2, w, h, { fill: C.gray, stroke: "none", rx: 6 });
  txt(g, x - w / 2 + pad, y + 1, en, { size, weight: 500, fill: color, anchor: "start", family: MONO });
  txt(g, x - w / 2 + pad + ew + gap, y + 1, zh, { size, weight: 600, anchor: "start" });
  return g;
}
/** 名字卡：浅底色块 + 左侧色点 + 名字（人物 / 工具 / 角色名都行）。(x,y) 是中心；返回 {g,x,y,w,h,color,fill,name} */
export function nameCard(parent, x, y, name, at, { color = C.accent, fill = C.accentT, size = 32, w, h = 84, a = "pop", out } = {}) {
  w = w ?? Math.max(220, textW(name, size) + 92);
  const g = grp(parent, at, a, out);
  box(g, x - w / 2, y - h / 2, w, h, { fill, stroke: "none", rx: 12 });
  el("circle", { cx: x - w / 2 + 34, cy: y, r: 9, fill: color }, g);
  txt(g, x - w / 2 + 56, y + 1, name, { size, weight: 700, fill: color, anchor: "start" });
  return { g, x, y, w, h, name, color, fill };
}
/** 把一张名字卡「点亮」：同位置盖一张实色卡（白字），at 秒弹出，out 秒淡出 */
export function lightUp(parent, card, at, { out, size = 32 } = {}) {
  const { x, y, w, h, color, name } = card;
  const g = grp(parent, at, "pop", out);
  box(g, x - w / 2, y - h / 2, w, h, { fill: color, stroke: "none", rx: 12 });
  el("circle", { cx: x - w / 2 + 34, cy: y, r: 9, fill: "#fff" }, g);
  txt(g, x - w / 2 + 56, y + 1, name, { size, weight: 700, fill: "#fff", anchor: "start" });
  return g;
}
/** 手绘圆点节点（流程图 / 时间线上的点） */
export function node(parent, x, y, at, color = C.ink, fill = C.yellowT, r = 29) {
  const g = grp(parent, at, "pop");
  shape(g, "circle", [x, y, r * 2], { fill, stroke: color, w: 4, r: 1.2 });
  return g;
}
/** 盖章大字（stamp 动画自带 -8° 倾斜） */
export function stampBox(parent, cx, cy, s, at, { size = 64, color = C.danger, fill = C.dangerT, pad = 28, sw = 6, out } = {}) {
  const g = grp(parent, at, "stamp", out);
  const w = textW(s, size) + pad * 2, h = size * 1.55;
  box(g, cx - w / 2, cy - h / 2, w, h, { fill, stroke: color, rx: 14, sw });
  txt(g, cx, cy + 2, s, { size, weight: 900, fill: color });
  return g;
}
/** 对话气泡：side="me"（主色浅底，x 是右边缘）/ "ai"（灰底，x 是左边缘）；s 可以是多行数组。返回 {g,x,y,w,h} */
export function bubble(parent, x, y, s, { side = "me", at, out, size = 26, a = "rise", fill, color = C.ink, weight = 500 } = {}) {
  const lines = Array.isArray(s) ? s : [s];
  const w = Math.max(...lines.map((l) => textW(l, size))) + 40, lh = size * 1.45, h = lines.length * lh + 24;
  const bx = side === "me" ? x - w : x;
  const g = at !== undefined ? grp(parent, at, a, out) : el("g", {}, parent);
  box(g, bx, y, w, h, { fill: fill ?? (side === "me" ? C.accentT : C.gray), stroke: "none", rx: 18 });
  lines.forEach((l, i) => txt(g, bx + 20, y + 12 + lh * (i + 0.5), l, { size, weight, fill: color, anchor: "start" }));
  return { g, x: bx, y, w, h };
}

/* ───────── 随时间变化的东西（逐字打出 / 数字跳动 / 进度条） ───────── */
/** keys=[[秒, 值]…] 分段线性插值（两端外停住） */
export function interp(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) { const [a, va] = keys[i - 1], [b, vb] = keys[i]; if (t <= b) return va + ((vb - va) * (t - a)) / (b - a); }
  return keys[keys.length - 1][1];
}
/** 往 S 里挂一个「每帧调用」的函数：render(t)。所有 JS 驱动的动画都靠它，seek(t) 时统一调用 */
export function onFrame(S, render) { S.frames.push({ render }); }
/** 随时间变化的文字：keys 插值后交给 fmt(v) 转成字符串（计时器、计数器…） */
export function ticker(S, e, keys, fmt = (v) => String(Math.round(v))) {
  onFrame(S, (t) => { e.textContent = fmt(interp(keys, t)); });
  return e;
}
/** 数字跳动：t0→t1 从 from 跳到 to（每跳一下轻点一声）。返回文字元素 */
export function countUp(S, parent, x, y, from, to, t0, t1, { fmt = (v) => String(Math.round(v)), size = 72, weight = 800, fill = C.accent, anchor = "middle", family = MONO, at = t0, sound = true } = {}) {
  const e = txt(parent, x, y, fmt(from), { size, weight, fill, anchor, family, at });
  ticker(S, e, [[t0, from], [t1, to]], fmt);
  if (sound) for (let t = t0; t < t1; t += 0.12) S.cue(t, "tick");
  return e;
}
/** 逐字打出的一行字（带闪烁光标，每两个字一声轻点） */
export function typeLine(S, parent, x, y, s, at, { cps = 14, size = 30, weight = 600, fill = C.ink, anchor = "start", family = FONT, caret = true, sound = true } = {}) {
  const chars = [...s], e = txt(parent, x, y, "", { size, weight, fill, anchor, family }), dur = chars.length / cps;
  if (sound) for (let i = 0; i < chars.length; i += 2) S.cue(at + i / cps, "tick");
  onFrame(S, (t) => {
    const k = t < at ? 0 : Math.min(chars.length, Math.floor((t - at) * cps) + 1);
    const cur = caret && t >= at && t < at + dur + 0.6 && Math.floor(t * 2.5) % 2 === 0;
    e.textContent = chars.slice(0, k).join("") + (cur ? "▍" : "");
  });
  return e;
}
/** 一格一格往前爬的进度条：times 是每格亮起的秒数（可少于 n 格 = 没走完）。pct=true 时右侧显示百分比 */
export function cellBar(S, parent, x, y, w, h, n, times, { at, out, color = C.accent, pct = true, sound = "tick" } = {}) {
  const g = at !== undefined ? grp(parent, at, "fade", out) : el("g", {}, parent);
  box(g, x, y, w, h, { fill: "#fff", stroke: C.ink, rx: 10, sw: 3 });
  const pad = 7, cw = (w - pad * 2) / n;
  times.slice(0, n).forEach((t, i) => {
    const c = el("rect", { x: x + pad + i * cw + 2, y: y + pad, width: cw - 4, height: h - pad * 2, rx: 4, fill: color }, g);
    anim(c, [["fadeIn", t, 0.15, "lin"]]);
    if (sound) S.cue(t, sound);
  });
  if (pct) {
    const p = txt(g, x + w + 20, y + h / 2, "0%", { size: Math.round(h * 0.55), weight: 700, fill: C.ink2, anchor: "start", family: MONO });
    onFrame(S, (t) => { const k = times.filter((s) => s <= t).length; p.textContent = `${Math.round((k / n) * 100)}%`; });
  }
  return g;
}
/** 余量条：keys=[[秒, 0–1]…] 随时间升降（低于 25% 变红）；label 写在左上，右侧显示百分比 */
export function levelBar(S, parent, x, y, w, h, keys, { at, out, color = C.green, low = C.red, label: lab, size = 26, pct = true } = {}) {
  const g = at !== undefined ? grp(parent, at, "fade", out) : el("g", {}, parent);
  if (lab) txt(g, x, y - size * 0.95, lab, { size, weight: 700, anchor: "start" });
  box(g, x, y, w, h, { fill: "#fff", stroke: C.ink, rx: 10, sw: 3 });
  const bar = el("rect", { x: x + 6, y: y + 6, height: h - 12, rx: 5, width: 0, fill: color }, g);
  const p = pct ? txt(g, x + w + 18, y + h / 2, "", { size: Math.round(h * 0.6), weight: 700, fill: C.ink2, anchor: "start", family: MONO }) : null;
  onFrame(S, (t) => {
    const v = Math.max(0, Math.min(1, interp(keys, t)));
    bar.setAttribute("width", Math.max(0, (w - 12) * v)); bar.setAttribute("fill", v < 0.25 ? low : color);
    if (p) p.textContent = `${Math.round(v * 100)}%`;
  });
  return g;
}

/* ───────── 章节进度条（长视频的贯穿元素，支持三种样式） ─────────
 * chapterBar(S, { items, style, cur, done, spans, at, lightAt, right, top, gap, pad, h, sfx })
 *  style:
 *    - "dots"  （横屏默认）：标题右侧手绘圆点节点，当前亮起、讲完打 ✓
 *    - "pills" （竖屏默认）：顶部通栏等宽胶囊条（如「1 看来路 / 2 看主页 / 3 看内容」），支持当前格平滑填充进度
 *    - "bar"   ：极简屏幕最顶边演进细条 + 分段模块名，最省竖屏顶部空间，随时间从左往右平滑推进
 *  items: ["看土", "浇透", "倒水"] 或 [{ icon: "1", name: "看土" }, …]
 *  cur: 当前第几章（从 1 开始），lightAt 秒亮起；0 = 都不亮
 *  done: 已讲完的章节（默认 cur 之前的全部）
 *  spans: 可选，[[t0,t1], …] 指定每一章的平滑演进时间段（pills / bar 模式下自动随时间平滑填充）
 * 返回 { g, nodes, light(k,t), check(k,t), progress(k,t0,t1) }
 */
export function chapterBar(S, { items, style: mode, cur = 1, done, spans, at = 0.3, lightAt, right, top, gap, pad, h, sfx = true } = {}) {
  const its = items.map((it) => (typeof it === "string" ? { name: it } : it));
  const n = its.length;
  done = done ?? its.map((_, i) => i + 1).filter((k) => k < cur);
  const kind = mode ?? STYLE.chapterStyle ?? (CANVAS.isVertical ? "pills" : "dots");
  const root = grp(S.svg, at, "fade");

  /* ── 样式 2：顶部通栏胶囊条（pills） ── */
  if (kind === "pills") {
    const P = pad ?? (CANVAS.isVertical ? 32 : 80);
    const T = top ?? (CANVAS.aspect === "9:16" ? 112 : 24);
    const H = h ?? (CANVAS.isVertical ? 46 : 42);
    const G = gap ?? 12;
    const pw = (CANVAS.w - P * 2 - G * (n - 1)) / n;
    const rx = H / 2;
    const fz = Math.min(CANVAS.isVertical ? 24 : 22, Math.floor((pw - 24) / Math.max(4, Math.max(...its.map((it) => (it.label ?? `${it.icon ?? ""} ${it.name}`).length)))));
    const fillRects = [];
    const nodes = its.map((it, i) => {
      const x = P + i * (pw + G), fx = el("g", {}, root);
      const cid = "pillc" + UID++;
      const cp = el("clipPath", { id: cid }, fx);
      el("rect", { x, y: T, width: pw, height: H, rx }, cp);
      el("rect", { x, y: T, width: pw, height: H, rx, fill: "rgba(47,46,43,0.42)" }, fx);
      const prog = el("rect", { x, y: T, width: done.includes(i + 1) ? pw : 0, height: H, fill: C.accent, "clip-path": `url(#${cid})` }, fx);
      const labelStr = it.label ?? (it.icon ? `${it.icon} ${it.name}` : `${i + 1} ${it.name}`);
      txt(fx, x + pw / 2, T + H / 2 + 1, labelStr, { size: Math.max(18, fz), weight: 700, fill: "#fff" });
      fillRects.push(prog);
      return { x: x + pw / 2, y: T + H / 2, w: pw, h: H, fx };
    });
    const state = its.map((_, i) => ({
      doneAt: done.includes(i + 1) ? -Infinity : Infinity,
      litAt: Infinity,
      span: spans?.[i] ?? null,
    }));
    onFrame(S, (t) => {
      for (let i = 0; i < n; i++) {
        const st = state[i];
        let frac = 0;
        if (t >= st.doneAt) frac = 1;
        else if (st.span) {
          const [t0, t1] = st.span;
          frac = t < t0 ? 0 : t >= t1 ? 1 : cl((t - t0) / Math.max(1e-6, t1 - t0));
        } else if (t >= st.litAt) {
          frac = cl((t - st.litAt) / 0.35);
        }
        fillRects[i].setAttribute("width", (pw * frac).toFixed(2));
      }
    });
    const api = {
      g: root, nodes,
      light(k, t) {
        if (state[k - 1]) state[k - 1].litAt = Math.min(state[k - 1].litAt, t);
        if (sfx && t > 0) S.cue(t, "ding");
        return api;
      },
      check(k, t) {
        if (state[k - 1]) state[k - 1].doneAt = Math.min(state[k - 1].doneAt, t);
        if (sfx && t > 0) S.cue(t, "check");
        return api;
      },
      progress(k, t0, t1) {
        if (state[k - 1]) state[k - 1].span = [t0, t1];
        return api;
      },
    };
    if (cur && !spans?.[cur - 1]) api.light(cur, lightAt ?? at);
    return api;
  }

  /* ── 样式 3：屏幕最顶边演进进度条（bar） ── */
  if (kind === "bar") {
    const P = pad ?? (CANVAS.isVertical ? 32 : 80);
    const T = top ?? (CANVAS.aspect === "9:16" ? 112 : 18);
    const W = CANVAS.w - P * 2;
    const TH = h ?? 10;
    const segW = W / n;
    el("rect", { x: P, y: T, width: W, height: TH, rx: TH / 2, fill: "rgba(47,46,43,0.12)" }, root);
    const fillBar = el("rect", { x: P, y: T, width: 0, height: TH, rx: TH / 2, fill: C.accent }, root);
    for (let i = 1; i < n; i++) el("line", { x1: P + i * segW, y1: T, x2: P + i * segW, y2: T + TH, stroke: C.bg, "stroke-width": 3 }, root);
    const labels = [];
    const nodes = its.map((it, i) => {
      const cx = P + (i + 0.5) * segW, fx = el("g", {}, root);
      const labelStr = it.label ?? (it.icon ? `${it.icon} ${it.name}` : `${i + 1} ${it.name}`);
      const te = txt(fx, cx, T + TH + 24, labelStr, { size: CANVAS.isVertical ? 22 : 20, weight: 600, fill: C.ink3 });
      labels.push(te);
      return { x: cx, y: T + TH / 2, fx };
    });
    const state = its.map((_, i) => ({
      doneAt: done.includes(i + 1) ? -Infinity : Infinity,
      litAt: Infinity,
      span: spans?.[i] ?? null,
    }));
    onFrame(S, (t) => {
      let totalFrac = 0;
      for (let i = 0; i < n; i++) {
        const st = state[i];
        let segFrac = 0, active = false, isDone = t >= st.doneAt;
        if (isDone) segFrac = 1;
        else if (st.span) {
          const [t0, t1] = st.span;
          if (t >= t0) { segFrac = cl((t - t0) / Math.max(1e-6, t1 - t0)); active = t < t1; isDone = t >= t1; }
        } else if (t >= st.litAt) {
          segFrac = 1; active = true;
        }
        totalFrac = Math.max(totalFrac, (i + segFrac) / n);
        labels[i].setAttribute("fill", active ? C.accent : isDone ? C.ink2 : C.ink3);
        labels[i].setAttribute("font-weight", active ? "800" : isDone ? "700" : "500");
      }
      fillBar.setAttribute("width", (W * cl(totalFrac)).toFixed(2));
    });
    const api = {
      g: root, nodes,
      light(k, t) {
        if (state[k - 1]) state[k - 1].litAt = Math.min(state[k - 1].litAt, t);
        if (sfx && t > 0) S.cue(t, "ding");
        return api;
      },
      check(k, t) {
        if (state[k - 1]) state[k - 1].doneAt = Math.min(state[k - 1].doneAt, t);
        if (sfx && t > 0) S.cue(t, "check");
        return api;
      },
      progress(k, t0, t1) {
        if (state[k - 1]) state[k - 1].span = [t0, t1];
        return api;
      },
    };
    if (cur && !spans?.[cur - 1]) api.light(cur, lightAt ?? at);
    return api;
  }

  /* ── 样式 1：原有手绘圆点式（dots，横屏默认） ── */
  const RGT = right ?? (CANVAS.w - 80);
  const TOP = top ?? 34;
  const GAP = gap ?? 150;
  const R = 26, xs = its.map((_, i) => RGT - 60 - (n - 1 - i) * GAP), cy = TOP + R + 4;
  for (let i = 0; i < n - 1; i++) el("path", { d: `M${xs[i] + R + 10} ${cy} L${xs[i + 1] - R - 10} ${cy}`, stroke: C.ink3, "stroke-width": 3, "stroke-dasharray": "4 9", "stroke-linecap": "round", fill: "none" }, root);
  function token(p, i, { fill = "#fff", stroke = C.ink3, num = C.ink3, lab = C.ink3, op = 1, mark }) {
    const x = xs[i], g = el("g", { opacity: op }, p);
    shape(g, "circle", [x, cy, R * 2], { fill, stroke, w: 3, r: 0.8 });
    txt(g, x, cy + 1, mark ?? its[i].icon ?? String(i + 1), { size: mark ? 28 : 26, weight: 800, fill: num, family: its[i].icon && !mark ? FONT : MONO });
    txt(g, x, cy + R + 26, its[i].name, { size: 22, weight: 700, fill: lab });
    return g;
  }
  const LIT = { fill: C.accentT, stroke: C.accent, num: C.accent, lab: C.accent };
  const DONE = { fill: C.ok, stroke: C.ok, num: "#fff", lab: C.ok, mark: "✓" };
  const nodes = xs.map((x, i) => {
    const fx = el("g", {}, root);
    token(fx, i, done.includes(i + 1) ? DONE : { op: 0.6 });
    return { x, y: cy, fx };
  });
  const lit = {};
  const api = {
    g: root, nodes,
    light(k, t) {
      const g = el("g", {}, nodes[k - 1].fx); token(g, k - 1, LIT); anim(g, [["pop", t, 0.45]]); lit[k] = { g, t };
      if (sfx) { S.cue(t, "pop"); S.cue(t + 0.12, "ding"); }
      return api;
    },
    check(k, t) {
      if (lit[k]) anim(lit[k].g, [["pop", lit[k].t, 0.45], ["fadeOut", t, 0.3]]);
      const g = el("g", {}, nodes[k - 1].fx); token(g, k - 1, DONE); anim(g, [["pop", t, 0.45]]);
      if (sfx) S.cue(t, "check");
      return api;
    },
    progress(k, t0) { return api.light(k, t0); },
  };
  if (cur) api.light(cur, lightAt ?? at + 0.5);
  return api;
}

/* ───────── 小角色：不说话的「替身演员」 ─────────
 * 角色外观来自一个「角色定义」（engine/characters/placeholder.js 是占位示例，你的角色照着它写）：
 *   { name, w, h, sitDrop, note, parts: { body, eyes, eyesClosed, mouth, smile, legsA, legsB, armScratch, armPoint, armsUp, armsCarry } }
 *   - 坐标系：角色画在 0..w × 0..h 的格子里，脚底在 y=h，(w/2, h) 就是 keys 里的 (x, y)。
 *   - 每个部件可以是 SVG 字符串，也可以是函数 (g, kit) => {…}（kit 里有 shape/line/el/roundRect/C，可画手绘线）。
 *   - body 必须有；其他部件缺了就跳过（比如没有 legsB，走路时就只上下颠）。
 *
 * character(S, { keys, acts, hops, show, look, scale, steps })
 *  keys: [{ t:[t0,t1], x, y, via:"walk"|"jump"|[[c1x,c1y],[c2x,c2y]], face?, h? }]，第一项是入场位置（t 写 [入场秒, 入场秒]）
 *        via:"walk" 走过去（自动脚步声）；"jump" 跳过去（h = 跳多高）；两个控制点 = 沿曲线飞过去
 *  acts: [[t0, t1, { pose:"scratch"|"point"|"cheer"|"carry"|"sit", happy, q, sleepy, zz, face }]]
 *        scratch 挠头（头上冒「?」）= 出问题 / 困惑；cheer 举手欢呼 = 解决了；sit 坐下等；carry 双手举着东西（配合 holding）
 *        happy 笑；q 只冒「?」；sleepy 闭眼；zz 头上冒「Z z」；face 1 朝右 / -1 朝左
 *  hops: [[t, "✦"?]]   原地蹦一下（可带一个小字 / 符号）
 *  show: [入场秒, 退场秒?]   入场弹出，退场淡出
 *  look: 角色定义（默认用 style.character，没设置就用占位角色）；scale: 整体缩放；note:false 不显示角色旁的小字
 *  返回 m：m.root 是角色的 SVG 组，m.w / m.h 是角色格子大小
 */
const lerp = (a, b, u) => a + (b - a) * u, cl = (u) => Math.max(0, Math.min(1, u));
const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const bez = (p0, p1, p2, p3, u) => { const v = 1 - u; return v * v * v * p0 + 3 * v * v * u * p1 + 3 * v * u * u * p2 + u * u * u * p3; };
function part(parent, p) {
  const g = el("g", {}, parent);
  if (!p) return null;
  if (typeof p === "function") p(g, { shape, line, el, roundRect, C, txt });
  else g.innerHTML = p;
  return g;
}
function drawBulb(parent, cx, cy, k = 1) {
  const g = el("g", {}, parent);
  el("circle", { cx, cy: cy - 10 * k, r: 16 * k, fill: "#FDE68A", stroke: C.ink, "stroke-width": 2.6 * k }, g);
  el("path", { d: `M${cx - 8 * k} ${cy + 2 * k} L${cx + 8 * k} ${cy + 2 * k} L${cx + 6 * k} ${cy + 10 * k} L${cx - 6 * k} ${cy + 10 * k} Z`, fill: "#E5E3DD", stroke: C.ink, "stroke-width": 2.2 * k, "stroke-linejoin": "round" }, g);
  [[-26, -12, -34, -14], [-18, -30, -24, -37], [0, -34, 0, -43], [18, -30, 24, -37], [26, -12, 34, -14]].forEach(([x1, y1, x2, y2]) =>
    el("line", { x1: cx + x1 * k, y1: cy + y1 * k, x2: cx + x2 * k, y2: cy + y2 * k, stroke: C.highlight, "stroke-width": 3 * k, "stroke-linecap": "round" }, g));
  return g;
}
export function character(S, { keys, acts = [], hops = [], show = [0], steps = true, look, scale = 1, note = true }) {
  const L = look ?? STYLE.character;
  const isSprites = L && L.type === "sprites";
  if (!L || (!isSprites && (!L.parts || !L.parts.body)) || (isSprites && (!L.poses || !L.poses.idle))) {
    throw new Error("character(): 当前 style.js 没有配置有效的小角色（character 为 null，或贴图角色缺少 poses.idle）。纯图文模式请不要调用 character()；需要角色请在 style.js 里指向你的角色文件。");
  }
  const W = L.w ?? (isSprites ? 180 : 96), H = L.h ?? (isSprites ? 210 : 96), k = W / 96;
  const root = el("g", { opacity: 0 }, S.svg);
  const flip = el("g", {}, root);
  let legA, legB, legSit, eyesOpen, eyesShut, mouth, smile, armIdle, armScratch, armPoint, armsUp, armsCarry;
  const spriteImgs = {};
  if (isSprites) {
    const urls = L._urls ?? L.poses;
    for (const [poseName, href] of Object.entries(urls)) {
      if (!href) continue;
      spriteImgs[poseName] = el("image", { href, x: 0, y: 0, width: W, height: H, preserveAspectRatio: "xMidYMax meet", style: "display:none" }, flip);
    }
  } else {
    const P = L.parts;
    legA = part(flip, P.legsA); legB = part(flip, P.legsB); legSit = part(flip, P.legsSit);
    part(flip, P.body);
    eyesOpen = part(flip, P.eyes); eyesShut = part(flip, P.eyesClosed);
    mouth = part(flip, P.mouth); smile = part(flip, P.smile);
    armIdle = part(flip, P.armsIdle);
    armScratch = part(flip, P.armScratch); armPoint = part(flip, P.armPoint);
    armsUp = part(flip, P.armsUp); armsCarry = part(flip, P.armsCarry);
  }
  const fx = { family: FONT, anchor: "middle" };
  const fxK = isSprites ? Math.max(1, W / 130) : k;
  const q = txt(root, W / 2 + 34 * fxK, -26 * fxK, "?", { size: 52 * fxK, weight: 800, fill: C.orange, ...fx });
  const spark = txt(root, W / 2, -30 * fxK, "", { size: 32 * fxK, weight: 700, fill: C.orange, ...fx });
  const bulb = drawBulb(root, W / 2, -26 * fxK, fxK);
  const zz = el("g", {}, root);
  txt(zz, W / 2 + 24 * fxK, -20 * fxK, "z", { size: 24 * fxK, weight: 800, fill: C.blue, family: MONO, anchor: "middle" });
  txt(zz, W / 2 + 44 * fxK, -38 * fxK, "Z", { size: 34 * fxK, weight: 800, fill: C.blue, family: MONO, anchor: "middle" });
  if (L.note && note) {
    const ng = el("g", {}, root);
    el("path", { d: `M${W + 6} ${H * 0.25} L${W + 26} ${H * 0.1}`, stroke: C.ink3, "stroke-width": 2, "stroke-dasharray": "4 5", fill: "none" }, ng);
    txt(ng, W + 30, H * 0.05, L.note, { size: 20, weight: 600, fill: C.ink2, anchor: "start" });
  }
  const show_ = (e, v) => e && (e.style.display = v ? "" : "none");
  const sitDrop = L.sitDrop ?? (isSprites ? 0 : H * 0.12);
  const flipDef = L.flipDefault ?? 1;

  if (steps) keys.forEach((kk, i) => { if (i && (kk.via ?? "walk") === "walk" && !Array.isArray(kk.via)) for (let t = kk.t[0]; t < kk.t[1] - 0.03; t += 0.17) S.cue(t, "step"); });

  function pos(t) {
    let p = { x: keys[0].x, y: keys[0].y, moving: false, face: keys[0].face ?? 1, lift: 0 };
    for (let i = 1; i < keys.length; i++) {
      const kk = keys[i], pr = keys[i - 1], [t0, t1] = kk.t;
      if (t < t0) break;
      const u = t >= t1 ? 1 : ease(cl((t - t0) / Math.max(1e-6, t1 - t0)));
      const via = kk.via ?? "walk";
      let x, y, lift = 0;
      if (Array.isArray(via)) { x = bez(pr.x, via[0][0], via[1][0], kk.x, u); y = bez(pr.y, via[0][1], via[1][1], kk.y, u); }
      else { x = lerp(pr.x, kk.x, u); y = lerp(pr.y, kk.y, u); if (via === "jump") lift = Math.sin(Math.PI * u) * (kk.h ?? 70); }
      const face = kk.face ?? (kk.x < pr.x ? -1 : kk.x > pr.x ? 1 : p.face);
      p = { x, y, lift, moving: t < t1 && via === "walk", face };
    }
    return p;
  }
  const m = {
    root, look: L, w: W, h: H,
    render(t) {
      if (t < show[0] || (show[1] !== undefined && t > show[1] + 0.3)) { root.setAttribute("opacity", 0); return; }
      const p = pos(t);
      const inU = cl((t - show[0]) / 0.35), sc = inU < 1 ? 0.4 + 0.6 * Math.sin(inU * Math.PI / 2) * (1 + 0.15 * Math.sin(inU * Math.PI)) : 1;
      const outA = show[1] !== undefined ? 1 - cl((t - show[1]) / 0.3) : 1;
      root.setAttribute("opacity", Math.min(cl(inU * 2), outA));
      let st = {};
      for (const [a, b, s] of acts) if (t >= a && t < b) st = { ...st, ...s };
      let hop = 0, sp = null;
      for (const [h0, s] of hops) { const u = (t - h0) / 0.34; if (u >= 0 && u <= 1) hop = Math.sin(Math.PI * u) * 22; if (t >= h0 && t < h0 + 0.75 && s) sp = s; }
      const bob = p.moving ? -Math.abs(Math.sin(t * 14)) * 4 : 0;
      const sit = st.pose === "sit" ? sitDrop : 0;
      const cheerBob = isSprites && st.pose === "cheer" ? -Math.abs(Math.sin(t * 9)) * 6 : 0;
      const tilt = isSprites && st.pose === "scratch" ? Math.sin(t * 6) * 2.5 : 0;
      root.setAttribute("transform", `translate(${p.x.toFixed(2)} ${(p.y + bob + cheerBob - hop - p.lift + sit * scale).toFixed(2)}) rotate(${tilt.toFixed(2)}) scale(${(sc * scale).toFixed(4)}) translate(${-W / 2} ${-H})`);
      const face = st.face ?? p.face;
      flip.setAttribute("transform", face * flipDef < 0 ? `translate(${W} 0) scale(-1 1)` : "");
      if (isSprites) {
        const want = st.pose && spriteImgs[st.pose] ? st.pose : "idle";
        for (const [nm, im] of Object.entries(spriteImgs)) show_(im, nm === want);
      } else {
        const step = Math.floor(t * 8) % 2 === 0;
        const sitting = st.pose === "sit";
        show_(legA, !sitting && (!p.moving || step || !legB)); show_(legB, !sitting && p.moving && !step);
        show_(legSit, sitting);
        const blink = st.sleepy || t % 3.2 > 3.05;
        show_(eyesOpen, !blink || !eyesShut); show_(eyesShut, blink);
        const happy = st.happy || !!sp || st.pose === "cheer" || st.pose === "idea";
        show_(smile, happy || !mouth); show_(mouth, !happy || !smile);
        const anyArm = ["scratch", "point", "cheer", "carry"].includes(st.pose);
        show_(armIdle, !anyArm);
        show_(armScratch, st.pose === "scratch");
        if (st.pose === "scratch" && armScratch) armScratch.setAttribute("transform", `translate(0 ${Math.floor(t * 6) % 2 ? 0 : -5 * k})`);
        show_(armPoint, st.pose === "point");
        show_(armsUp, st.pose === "cheer");
        if (st.pose === "cheer" && armsUp) armsUp.setAttribute("transform", `translate(0 ${Math.floor(t * 5) % 2 ? 0 : -5 * k})`);
        show_(armsCarry, st.pose === "carry");
      }
      show_(zz, !!st.zz);
      if (st.zz) { const u = (t % 1.6) / 1.6; zz.setAttribute("transform", `translate(${u * 14} ${-u * 30})`); zz.setAttribute("opacity", Math.min(1, u * 4, (1 - u) * 3)); }
      show_(bulb, !!(st.bulb || st.pose === "idea"));
      show_(q, (st.pose === "scratch" && !st.noQ) || !!st.q);
      show_(spark, !!sp); if (sp) spark.textContent = sp;
    },
  };
  S.frames.push(m);
  S.actors.push(m);
  return m;
}

/** 角色手里拿的东西：跟着角色 m 一起动，只在 spans=[[t0,t1],…] 时间段里显示。
 *  draw(g) 用角色自身坐标画（头顶中心是 (m.w/2, 0)，往上是负数）。配合 acts 里的 pose:"carry" 用 */
export function holding(S, m, spans, draw) {
  const g = el("g", {}, S.svg);
  draw(g);
  S.frames.push({ render(t) {
    g.style.display = spans.some(([a, b]) => t >= a && t < b) ? "" : "none";
    g.setAttribute("transform", m.root.getAttribute("transform") || "");
    g.setAttribute("opacity", m.root.getAttribute("opacity") ?? 1);
  } });
  return g;
}

/* ───────── 地洞：角色掉坑 / 跳出坑 ─────────
 * const P = pit(S, cx, gy, { at, w, out, sign })   // 手绘地洞，坑口中心 (cx,gy)；gy 就是地面线（建议 ≤ 800）
 * 掉进去：把 P.fall(t) 返回的 keys / acts 拼进 character：
 *   const f = P.fall(8.4);  character(S, { keys: [...前面的走位, ...f.keys], acts: [...前面的动作, ...f.acts] })
 *   角色先站在坑边地面上（y=gy），t 秒起跳，落进坑里只露上半截，接着挠头，配「咻—咚」音效和「咚！」小字。
 * 跳出来：const c = P.climb(t, { to:[x, gy] })，同样把 c.keys / c.acts / c.hops 拼进去（欢呼一下 + 「✦」）。
 * 一开场角色就在坑里：keys 第一项写 { t:[0,0], x:P.x, y:P.inY }，再调 P.climb(...)。
 * 坑口前沿会自动盖在角色身上（build 之后引擎把它挪到最上层），pit() / character() 谁先创建都行。
 */
let UID = 0;
export function pit(S, cx, gy, { at = 0, w = 210, out, sign, sfx = true, depth } = {}) {
  const rx = w / 2, ry = Math.round(w * 0.12), inY = gy + ry + (depth ?? 24);
  const back = grp(S.svg, at, "pop", out); S.under.push(back);
  if (sfx && at > 0) S.cue(at, "pop");
  shape(back, "ellipse", [cx, gy, w, ry * 2], { fill: "#4A4640", stroke: C.ink, w: 3.5, r: 0.9 });
  [[-1, 0.62], [1, 0.7], [-1, 1.02], [1, 1.08]].forEach(([s, kk], i) => el("path", { d: `M${cx + s * rx * kk} ${gy + (i < 2 ? -ry * 0.9 : ry * 0.5)} l${s * 16} ${i < 2 ? -6 : 5}`, stroke: C.ink2, "stroke-width": 3, "stroke-linecap": "round", fill: "none" }, back));
  if (sign) {
    const sx = cx - rx - 58, g = el("g", {}, back);
    el("line", { x1: sx, y1: gy - 64, x2: sx, y2: gy + 4, stroke: "#8B6B4A", "stroke-width": 6, "stroke-linecap": "round" }, g);
    const sw = textW(sign, 26) + 28;
    shape(g, "rect", [sx - sw / 2, gy - 112, sw, 50], { fill: C.yellowT, stroke: C.ink, w: 2.5, r: 0.8 });
    txt(g, sx, gy - 86, sign, { size: 26, weight: 800 });
  }
  // 坑口前沿：坑口下半圈以下的地面（底色 + 底纹）+ 同一条手绘下沿，只在角色在坑里时显示
  const front = el("g", { style: "display:none" }, S.svg); S.top.push(front);
  const maskD = `M${cx - rx - 6} ${gy + 1} A${rx + 6} ${ry + 1} 0 0 0 ${cx + rx + 6} ${gy + 1} L${cx + rx + 6} ${inY + 12} L${cx - rx - 6} ${inY + 12} Z`;
  el("path", { d: maskD, fill: C.bg }, front);
  if (STYLE.paper && STYLE.paper !== "plain") el("path", { d: maskD, fill: "url(#bg-paper)" }, front);
  const cid = "pitc" + UID++;
  const cp = el("clipPath", { id: cid }, front); el("rect", { x: cx - rx - 20, y: gy, width: w + 40, height: ry + 20 }, cp);
  const rim = el("g", { "clip-path": `url(#${cid})` }, front);
  [...back.firstChild.children].forEach((p) => { if (p.getAttribute("fill") === "none") rim.appendChild(p.cloneNode()); });
  const wins = [];
  onFrame(S, (t) => {
    const gone = out !== undefined && t > out + 0.4;
    front.style.display = !gone && wins.some(([a, b]) => t >= a && t < b) ? "" : "none";
  });
  const P = {
    x: cx, y: gy, rx, ry, inY, back, front,
    fall(t0, { dur = 0.6, h = 90, scratch, boom = "咚！", boomFor = 1.1 } = {}) {
      const land = t0 + dur;
      wins.push([t0, Infinity]);
      if (sfx) { S.cue(t0, "hop"); S.cue(t0 + 0.1, "fall", dur - 0.1); S.cue(land, "thud"); }
      const dust = grp(S.svg, land, "fade", land + 0.6, 0.1); S.top.push(dust);
      [[-1, 0], [1, 0], [-0.6, -1], [0.6, -1]].forEach(([s, kk]) => {
        const c = el("circle", { cx: cx + s * (rx + 6), cy: gy - 8 + kk * 16, r: 12 - Math.abs(kk) * 3, fill: "#E3E1DC" }, dust);
        anim(c, [["pop", land, 0.35]]);
      });
      if (boom) { const b = txt(S.svg, cx + rx + 40, gy - 92, boom, { size: 40, weight: 900, fill: C.orange }); anim(b, [["pop", land, 0.35], ["fadeOut", land + boomFor, 0.4]]); S.top.push(b); }
      const [s0, s1] = scratch ?? [land + 0.25, land + 2.2];
      return { keys: [{ t: [t0, land], x: cx, y: inY, via: "jump", h }], acts: [[t0, s0, {}], [s0, s1, { pose: "scratch" }]], hops: [] };
    },
    climb(t0, { to = [cx + rx + 90, gy], dur = 0.6, h = 130, cheer = 0.9 } = {}) {
      const end = t0 + dur, open = wins.find((w0) => w0[1] === Infinity);
      if (open) open[1] = end; else wins.push([-Infinity, end]);
      if (sfx) { S.cue(t0, "hop"); S.cue(t0 + 0.05, "up", dur); S.cue(end + 0.05, "sparkle"); }
      return { keys: [{ t: [t0, end], x: to[0], y: to[1], via: "jump", h }], acts: [[end, end + cheer, { pose: "cheer" }]], hops: [[end + 0.05, "✦"]] };
    },
    /** 角色在 [t0,t1) 这段时间一直待在坑里（不掉也不跳），只负责盖上坑口前沿 */
    stay(t0 = -Infinity, t1 = Infinity) { wins.push([t0, t1]); return P; },
  };
  return P;
}

/* ───────── 音效：代码合成的 8-bit 小音效（无版权问题），音量压低垫在人声下面（峰值约 -17dB） ─────────
 * 总音量 SFX_GAIN 默认 0.62（最响的「咚」峰值约 -17dB）；style.sfxGain 可改，嫌小就调到 0.8–1.0 */
let AC = null, OUT = null, SFX_GAIN = 0.62;
function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function tone(t, f, dur, { type = "square", vol = 0.08, to = null, a = 0.005 } = {}) {
  const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  env(g, t, a, vol, dur); o.connect(g).connect(OUT); o.start(t); o.stop(t + a + dur + 0.05);
}
let NSEED = 1;
const rnd = () => ((NSEED = (NSEED * 16807) % 2147483647) / 2147483647) * 2 - 1;
function noise(t, dur, { vol = 0.04, freq = 2600, to = null, q = 1.2, wobble = 0 } = {}) {
  const n = Math.ceil(AC.sampleRate * dur), b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) { const tr = wobble ? 0.6 + 0.4 * Math.sin((i / AC.sampleRate) * 2 * Math.PI * wobble) : 1; d[i] = rnd() * tr; }
  const src = AC.createBufferSource(); src.buffer = b;
  const f = AC.createBiquadFilter(); f.type = "bandpass"; f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur); f.Q.value = q;
  const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, dur / 3));
  g.gain.setValueAtTime(vol, t + Math.max(0.03, dur - 0.06)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(OUT); src.start(t); src.stop(t + dur + 0.02);
}
/** 用法：S.cue(秒, "名字", 时长?)。时长只对 pencil / up / down / whoosh / fall 有用 */
export const SFX = {
  pencil: (t, d = 0.6) => noise(t, d, { vol: 0.03, freq: 3200, wobble: 9 }),            // 铅笔画线：沙沙
  pop: (t) => tone(t, 520, 0.07, { type: "sine", vol: 0.1, to: 880 }),                     // 弹出：啵
  save: (t) => { tone(t, 988, 0.06, { vol: 0.055 }); tone(t + 0.07, 1319, 0.12, { vol: 0.055 }); }, // 收进去 / 保存：叮叮
  step: (t) => tone(t, 180, 0.025, { type: "triangle", vol: 0.045 }),                       // 小碎步
  up: (t, d = 0.7) => tone(t, 330, d, { vol: 0.04, to: 780 }),                              // 往上滑
  down: (t, d = 0.6) => tone(t, 700, d, { vol: 0.04, to: 300 }),                            // 往下滑
  success: (t) => [523, 659, 784, 1047].forEach((f, i) => tone(t + i * 0.07, f, 0.14, { type: "triangle", vol: 0.065 })), // 成功和弦
  fail: (t) => { tone(t, 466, 0.16, { vol: 0.055 }); tone(t + 0.18, 349, 0.26, { vol: 0.055 }); }, // 哔—呜
  huh: (t) => tone(t, 300, 0.22, { type: "sine", vol: 0.09, to: 620 }),                     // 嗯？
  scratch: (t) => noise(t, 0.07, { vol: 0.03, freq: 1800 }),                                // 唰
  hop: (t) => tone(t, 280, 0.14, { type: "sine", vol: 0.085, to: 640 }),                    // 咻
  ding: (t) => tone(t, 1568, 0.35, { type: "triangle", vol: 0.065, a: 0.003 }),             // 叮～
  tick: (t) => tone(t, 1200, 0.018, { type: "square", vol: 0.018 }),                        // 打字轻点
  stamp: (t) => { tone(t, 150, 0.22, { type: "sine", vol: 0.16, to: 55 }); noise(t, 0.09, { vol: 0.05, freq: 900 }); }, // 盖章：咚
  whoosh: (t, d = 1.2) => noise(t, d, { vol: 0.035, freq: 500, to: 3200, q: 0.8 }),         // 呼——
  error: (t) => { tone(t, 220, 0.12, { vol: 0.045 }); tone(t + 0.14, 165, 0.22, { vol: 0.045 }); }, // 出错
  sparkle: (t) => [1319, 1760, 2093].forEach((f, i) => tone(t + i * 0.06, f, 0.12, { type: "triangle", vol: 0.045 })), // 闪一下
  check: (t) => { tone(t, 880, 0.05, { type: "triangle", vol: 0.06 }); tone(t + 0.06, 1175, 0.12, { type: "triangle", vol: 0.06 }); }, // 打勾
  fall: (t, d = 0.55) => tone(t, 1050, d, { vol: 0.045, to: 170 }),                          // 往下掉：咻——
  thud: (t) => { tone(t, 140, 0.3, { type: "sine", vol: 0.2, to: 42 }); tone(t, 98, 0.09, { vol: 0.05, to: 60 }); noise(t, 0.14, { vol: 0.07, freq: 420, q: 0.9 }); }, // 落地：咚
};
function schedule(cues, base, from = 0) {
  NSEED = 1;
  cues.forEach(([t, n, d]) => { if (t >= from && SFX[n]) SFX[n](base + (t - from), d); });
}
async function renderAudio(cues, dur) {
  const sr = 48000;
  AC = new OfflineAudioContext(1, Math.ceil(sr * (dur + 0.5)), sr);
  OUT = AC.createGain(); OUT.gain.value = SFX_GAIN; OUT.connect(AC.destination);
  schedule(cues, 0.0);
  const buf = await AC.startRendering();
  const ch = buf.getChannelData(0), n = Math.ceil(sr * dur);
  const bytes = new Uint8Array(44 + n * 2), dv = new DataView(bytes.buffer);
  const w4 = (o, s) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
  w4(0, "RIFF"); dv.setUint32(4, 36 + n * 2, true); w4(8, "WAVE"); w4(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w4(36, "data"); dv.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, ch[i] ?? 0)) * 32767, true);
  let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  AC = null;
  return btoa(bin);
}

/* ───────── 片段入口 ─────────
 * clip({ style, title, sub, dur, crumb, assets, build })
 *  style: style.js 导出的个人风格；title/sub: 预览页标题和说明；dur: 片段总秒数（含结尾约 1 秒定格）
 *  crumb: 这一段单独换顶部小字（不填用 style.crumb）；assets: 要预加载的图片路径数组
 *  ?render=1 时只出画面（给渲染脚本用）；?zones=1 时把留白区虚线框也画出来（抽帧检查用）
 */
/** 读角色定义：null / "none" = 无角色纯图文模式；"placeholder" = 引擎自带占位角色；对象 = 直接使用（含 type:"sprites" 贴图包）；其他字符串 = 相对 style.js 的模块路径 */
export async function loadCharacter(ref, base = document.baseURI) {
  if (!ref || ref === "none") return null;
  let L, charBase = base;
  if (typeof ref === "object") {
    L = { ...ref };
    charBase = L.base ?? base;
  } else {
    const url = ref === "placeholder" ? new URL("./characters/placeholder.js", import.meta.url) : new URL(ref, base);
    L = { ...(await import(url.href)).default };
    charBase = L.base ?? url.href;
  }
  if (L.type === "sprites" && L.poses) {
    L._urls = {};
    for (const [k, u] of Object.entries(L.poses)) {
      if (u) L._urls[k] = new URL(u, charBase).href;
    }
    L._allUrls = Object.values(L._urls);
  }
  return L;
}
function addDefs(svg) {
  const defs = el("defs", {}, svg);
  const f = el("filter", { id: "soft-shadow", x: "-10%", y: "-10%", width: "120%", height: "130%" }, defs);
  el("feDropShadow", { dx: 0, dy: 6, stdDeviation: 10, "flood-color": "#2F2E2B", "flood-opacity": "0.08" }, f);
  return defs;
}
function addPaper(svg, defs, paper, color) {
  if (!paper || paper === "plain") return;
  const pc = color || "rgba(47,46,43,0.11)";
  if (paper === "dots") {
    const pat = el("pattern", { id: "bg-paper", width: 36, height: 36, patternUnits: "userSpaceOnUse" }, defs);
    el("circle", { cx: 18, cy: 18, r: 1.5, fill: pc }, pat);
  } else if (paper === "grid") {
    const pat = el("pattern", { id: "bg-paper", width: 40, height: 40, patternUnits: "userSpaceOnUse" }, defs);
    el("path", { d: "M 40 0 L 0 0 0 40", fill: "none", stroke: pc, "stroke-width": 1 }, pat);
  } else if (paper === "lines") {
    const pat = el("pattern", { id: "bg-paper", width: 48, height: 48, patternUnits: "userSpaceOnUse" }, defs);
    el("line", { x1: 0, y1: 47.5, x2: 48, y2: 47.5, stroke: pc, "stroke-width": 1 }, pat);
  }
  el("rect", { width: CANVAS.w, height: CANVAS.h, fill: "url(#bg-paper)" }, svg);
}
async function applyStyle(style = {}) {
  const aspect = style.aspect && ASPECTS[style.aspect] ? style.aspect : "16:9";
  const preset = ASPECTS[aspect];
  CANVAS.w = preset.w; CANVAS.h = preset.h; CANVAS.aspect = aspect; CANVAS.isVertical = preset.h > preset.w;
  CANVAS.safe = { ...preset.safe };
  ZONES.avatar = preset.zones.avatar ? { ...preset.zones.avatar } : null;
  ZONES.subtitle = preset.zones.subtitle ? { ...preset.zones.subtitle } : null;
  ZONES.platformRight = preset.zones.platformRight ? { ...preset.zones.platformRight } : null;
  ZONES.platformBottom = preset.zones.platformBottom ? { ...preset.zones.platformBottom } : null;

  const cols = style.colors ?? {};
  Object.assign(C, cols);
  if (cols.red && !cols.danger) C.danger = cols.red;
  if (cols.redT && !cols.dangerT) C.dangerT = cols.redT;
  if (cols.green && !cols.ok) C.ok = cols.green;
  if (cols.greenT && !cols.okT) C.okT = cols.greenT;
  if (cols.yellow && !cols.highlight) C.highlight = cols.yellow;
  if (style.font) FONT = style.font;
  if (style.mono) MONO = style.mono;
  if (style.zones) {
    if ("avatar" in style.zones) ZONES.avatar = style.zones.avatar ? { ...(ZONES.avatar ?? {}), ...style.zones.avatar } : null;
    if ("subtitle" in style.zones) ZONES.subtitle = style.zones.subtitle ? { ...(ZONES.subtitle ?? {}), ...style.zones.subtitle } : null;
    if ("platformRight" in style.zones) ZONES.platformRight = style.zones.platformRight ? { ...(ZONES.platformRight ?? {}), ...style.zones.platformRight } : null;
    if ("platformBottom" in style.zones) ZONES.platformBottom = style.zones.platformBottom ? { ...(ZONES.platformBottom ?? {}), ...style.zones.platformBottom } : null;
  }
  STYLE.aspect = aspect;
  STYLE.crumb = style.crumb ?? "";
  STYLE.name = style.name ?? "";
  STYLE.configured = style.configured !== false;
  STYLE.paper = style.paper ?? "plain";
  STYLE.paperColor = style.paperColor ?? "";
  STYLE.headerStyle = style.headerStyle ?? "left-clean";
  STYLE.cardStyle = style.cardStyle ?? "sketch";
  STYLE.chapterStyle = style.chapterStyle ?? null;
  STYLE.sketch = { roughness: 1.0, radius: 10, ...(style.sketch ?? {}) };
  if (typeof style.sfxGain === "number") SFX_GAIN = style.sfxGain;
  const charRef = "character" in style ? style.character : "placeholder";
  STYLE.characterRef = charRef;
  STYLE.character = await loadCharacter(charRef, style.base);
}
export async function clip(opts) {
  try { await clip_(opts); }
  catch (e) {
    window.CLIP_ERROR = String(e && e.stack || e);
    const p = document.createElement("pre"); p.style.cssText = "color:#E03E3E;white-space:pre-wrap;padding:16px;font:14px monospace";
    p.textContent = "片段出错了：\n" + window.CLIP_ERROR; document.body.prepend(p);
    throw e;
  }
}
async function clip_({ style, title, sub = "", dur, build, crumb, assets = [] }) {
  const qs = new URLSearchParams(location.search), render = qs.has("render"), transparent = qs.has("transparent");
  await applyStyle(style);
  const W = CANVAS.w, H = CANVAS.h;
  document.title = title;
  document.body.className = render ? (transparent ? "render transparent" : "render") : "preview";
  if (render) document.body.style.background = transparent ? "transparent" : C.bg;
  for (const f of style?.fonts ?? []) { try { const ff = new FontFace(f.family, `url(${new URL(f.url, style.base ?? document.baseURI).href})`, { weight: f.weight ?? "100 900" }); document.fonts.add(await ff.load()); } catch (e) { console.warn("字体加载失败", f, e); } }
  await document.fonts.load('600 40px "Noto Sans SC"'); await document.fonts.load('500 30px "Geist Mono"'); await document.fonts.load('600 30px "Geist"');
  await document.fonts.ready;
  const allAssets = [...assets, ...(STYLE.character?._allUrls ?? [])];
  if (allAssets.length) await preload(allAssets);

  const stage = document.createElement("div"); stage.id = "stage";
  stage.style.width = `${W}px`; stage.style.height = `${H}px`;
  stage.style.background = transparent ? "transparent" : C.bg;
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H }, stage);
  const defs = addDefs(svg);
  if (!transparent) {
    el("rect", { width: W, height: H, fill: C.bg }, svg);
    addPaper(svg, defs, STYLE.paper, STYLE.paperColor);
  }
  document.body.append(stage);   // 先挂上页面，build 里才能量字宽
  const cues = [];
  const S = { svg, w: W, h: H, dur, frames: [], actors: [], crumb, top: [], under: [], cue: (t, n, d) => cues.push([t, n, d]) };
  await build(S);
  // under 里的层（地洞背面）挪到所有角色下面，top 里的层（地洞前沿）挪到最上面
  const firstA = S.actors[0]?.root;
  S.under.forEach((e) => (firstA ? svg.insertBefore(e, firstA) : svg.appendChild(e)));
  S.top.forEach((e) => svg.appendChild(e));
  cues.sort((a, b) => a[0] - b[0]);

  // 留白区虚线框：预览里点按钮显示；?render=1 时永远不画（?zones=1 抽帧检查时可以画出来）
  const Z = ZONES, A = Z.avatar, PR = Z.platformRight, PB = Z.platformBottom;
  const zone = el("g", { style: "display:none" }, svg);
  if (Z.subtitle) {
    el("rect", { x: 0, y: Z.subtitle.y, width: W, height: H - Z.subtitle.y, fill: "rgba(217,115,13,0.06)" }, zone);
    el("rect", { x: 3, y: Z.subtitle.y + 3, width: W - 6, height: H - Z.subtitle.y - 6, fill: "none", stroke: C.orange, "stroke-width": 4, "stroke-dasharray": "14 12" }, zone);
    txt(zone, 24, Z.subtitle.y + 36, "字幕区", { size: 24, fill: C.orange, anchor: "start" });
  }
  if (PB && (!Z.subtitle || PB.y < Z.subtitle.y)) {
    el("rect", { x: 0, y: PB.y, width: W, height: H - PB.y, fill: "rgba(201,74,74,0.05)" }, zone);
    el("rect", { x: 3, y: PB.y + 3, width: W - 6, height: H - PB.y - 6, fill: "none", stroke: C.red, "stroke-width": 3, "stroke-dasharray": "10 10" }, zone);
    txt(zone, 24, PB.y + 32, "底部平台文案区", { size: 22, fill: C.red, anchor: "start" });
  }
  if (PR && PR.w > 0 && PR.h > 0) {
    el("rect", { x: PR.x, y: PR.y, width: PR.w, height: PR.h, fill: "rgba(201,74,74,0.06)", stroke: C.red, "stroke-width": 3, "stroke-dasharray": "10 10" }, zone);
    txt(zone, PR.x + PR.w / 2, PR.y + PR.h / 2, "平台按钮", { size: 22, fill: C.red });
  }
  if (A && A.w > 0 && A.h > 0) {
    el("rect", { x: A.x, y: A.y, width: A.w, height: A.h, fill: "rgba(47,128,237,0.05)", stroke: C.blue, "stroke-width": 4, "stroke-dasharray": "14 12" }, zone);
    txt(zone, A.x + A.w / 2, A.y + A.h / 2 - 10, "口播头像区", { size: CANVAS.isVertical ? 26 : 30, fill: C.blue });
  }
  if (render && qs.has("zones")) zone.style.display = "";

  function seek(t) {
    document.getAnimations().forEach((a) => { a.pause(); a.currentTime = t * 1000; });
    S.frames.forEach((m) => m.render(t));
  }
  const isPlaceholderCharacter = S.actors.length > 0 && S.actors.some((a) => a.look?.name === "占位小方块" || STYLE.characterRef === "placeholder");
  window.CLIP = {
    dur,
    w: W,
    h: H,
    aspect: CANVAS.aspect,
    seek,
    renderAudio: () => renderAudio(cues, dur),
    cues,
    zones: JSON.parse(JSON.stringify(ZONES)),
    title,
    bg: C.bg,
    paper: STYLE.paper,
    configured: STYLE.configured,
    isPlaceholderCharacter,
  };

  if (render) { seek(0); window.CLIP.ready = true; return; }

  // 预览界面
  const wrap = document.createElement("div"); wrap.className = CANVAS.isVertical ? "wrap vertical" : "wrap";
  wrap.innerHTML = `<h1 class="ttl"></h1><p class="sub"></p><div class="frame"></div>
  <div class="bar"><button id="play">▶ 播放（带音效）</button><input id="scrub" type="range" min="0" max="${dur}" step="0.01" value="0"><span class="time" id="time"></span>
  <button id="zone">◯ 显示留白区</button><button id="mute">🔊 音效开</button></div>`;
  wrap.querySelector(".ttl").textContent = title; wrap.querySelector(".sub").textContent = sub;
  document.body.append(wrap);
  const frame = wrap.querySelector(".frame");
  frame.style.aspectRatio = `${W} / ${H}`;
  frame.append(stage);
  const fit = () => (stage.style.transform = `scale(${frame.clientWidth / W})`);
  new ResizeObserver(fit).observe(frame); fit();
  const $ = (id) => wrap.querySelector("#" + id);
  let t = 0, playing = false, t0 = 0, p0 = 0, sound = true, live = null;
  const show = () => { seek(t); $("scrub").value = t; $("time").textContent = `${t.toFixed(1)} / ${dur}s`; };
  function stopAudio() { if (live) { live.close(); live = null; } }
  function play() {
    if (t >= dur - 0.05) t = 0;
    playing = true; p0 = performance.now(); t0 = t; $("play").textContent = "⏸ 暂停";
    stopAudio();
    if (sound) { live = AC = new AudioContext(); OUT = AC.createGain(); OUT.gain.value = SFX_GAIN; OUT.connect(AC.destination); schedule(cues, AC.currentTime + 0.05, t); AC = null; }
    requestAnimationFrame(loop);
  }
  function pause() { playing = false; $("play").textContent = "▶ 播放（带音效）"; stopAudio(); }
  function loop(now) { if (!playing) return; t = Math.min(dur, t0 + (now - p0) / 1000); show(); if (t >= dur) pause(); else requestAnimationFrame(loop); }
  $("play").onclick = () => (playing ? pause() : play());
  $("scrub").oninput = (e) => { pause(); t = +e.target.value; show(); };
  $("zone").onclick = (e) => { const on = zone.style.display === "none"; zone.style.display = on ? "" : "none"; e.target.textContent = on ? "◯ 隐藏留白区" : "◯ 显示留白区"; };
  $("mute").onclick = (e) => { sound = !sound; e.target.textContent = sound ? "🔊 音效开" : "🔇 音效关"; if (playing) { pause(); play(); } };
  show();
}

/* ───────── 真实素材：相片卡（截图）/ 录屏窗口 / 打码 ───────── */
/** 预加载图片，保证逐帧渲染时第一帧就有图 */
export function preload(urls) {
  return Promise.all(urls.map((u) => new Promise((r) => { const i = new Image(); i.onload = i.onerror = () => r(); i.src = u; })));
}
/** 相片卡：白边相片 + 说明 + 署名。photo(parent, {x,y,w,h,src,cap,credit,rot,at,out,a,fit}) —— x,y 是图片区左上角 */
export function photo(parent, { x, y, w, h, src, cap, credit, rot = 0, at, out, a = "pop", fit = "slice", pad = 12 }) {
  const g = grp(parent, at, a, out, a === "pop" ? 0.55 : undefined);
  const inner = el("g", { transform: `rotate(${rot} ${x + w / 2} ${y + h / 2})` }, g);
  const capH = cap ? 54 : 0;
  el("rect", { x: x - pad + 6, y: y - pad + 9, width: w + pad * 2, height: h + pad * 2 + capH, rx: 6, fill: "rgba(55,53,47,.12)" }, inner);
  el("rect", { x: x - pad, y: y - pad, width: w + pad * 2, height: h + pad * 2 + capH, rx: 6, fill: "#fff", stroke: "rgba(55,53,47,.18)", "stroke-width": 1.5 }, inner);
  const id = "ph" + UID++;
  const cp = el("clipPath", { id }, inner); el("rect", { x, y, width: w, height: h, rx: 3 }, cp);
  el("image", { href: src, x, y, width: w, height: h, preserveAspectRatio: `xMidYMid ${fit}`, "clip-path": `url(#${id})` }, inner);
  if (cap) txt(inner, x + w / 2, y + h + pad + 22, cap, { size: 26, weight: 600, fill: C.ink2 });
  if (credit) txt(g, x + w + pad, y + h + pad + capH + 22, credit, { size: 15, weight: 500, fill: C.ink3, anchor: "end" });
  g.inner = inner;
  return g;
}
/** 打码：在 (x,y,w,h) 盖一块马赛克（灰色小格子）。用在截图里的头像 / 昵称 / 账号上；最好原图也先打码 */
export function redact(parent, x, y, w, h, { cell = 12, at, out } = {}) {
  const g = at !== undefined ? grp(parent, at, "fade", out, 0.2) : el("g", {}, parent);
  const shades = ["#C9C6C0", "#D6D3CD", "#BDB9B2", "#E0DDD8", "#CFCBC5"];
  let s = 7;
  for (let yy = y; yy < y + h; yy += cell) for (let xx = x; xx < x + w; xx += cell) {
    s = (s * 31 + 17) % 97;
    el("rect", { x: xx, y: yy, width: Math.min(cell, x + w - xx), height: Math.min(cell, y + h - yy), fill: shades[s % shades.length] }, g);
  }
  return g;
}
/** 「示意」角标：不是真实截图 / 数据的地方贴上它 */
export function demoTag(parent, x, y, at, { text = "示意", out } = {}) {
  return label(parent, x, y, text, at, { size: 20, fill: C.gray, color: C.ink2, weight: 700, out });
}
/** 应用窗口卡：白底圆角 + 灰色标题栏（三个小圆点），内容区从 y+54 开始 */
export function win(parent, x, y, w, h, title = "", { at, out, a = "pop" } = {}) {
  const g = at !== undefined ? grp(parent, at, a, out) : el("g", {}, parent);
  el("rect", { x: x + 6, y: y + 9, width: w, height: h, rx: 14, fill: "rgba(55,53,47,.10)" }, g);
  el("rect", { x, y, width: w, height: h, rx: 14, fill: "#fff", stroke: "rgba(55,53,47,.22)", "stroke-width": 2 }, g);
  el("path", { d: `M${x} ${y + 14} a14 14 0 0 1 14 -14 h${w - 28} a14 14 0 0 1 14 14 v40 h${-w} z`, fill: C.gray }, g);
  ["#FF5F57", "#FEBC2E", "#28C840"].forEach((c, i) => el("circle", { cx: x + 26 + i * 22, cy: y + 27, r: 7, fill: c }, g));
  if (title) txt(g, x + w / 2, y + 28, title, { size: 22, weight: 600, fill: C.ink2 });
  return g;
}
/** 预载录屏抽帧（dir/0001.jpg …，用 ffmpeg 抽：见 references/engine-api.md），逐帧渲染时按 seek(t) 取帧 */
export function loadFrames(dir, n) {
  return Promise.all(Array.from({ length: n }, (_, i) => new Promise((r) => { const im = new Image(); im.onload = () => r(im); im.onerror = () => r(null); im.src = `${dir}/${String(i + 1).padStart(4, "0")}.jpg`; })));
}
/** 录屏卡：白边相片框 + canvas 按片段时间画帧。vmap=[[片段秒, 录屏秒]…]（分段线性，两端外停住 = 首帧 / 末帧定格） */
export function videoCard(S, parent, { x, y, w, h, frames, fps = 30, vmap, cap, at, out, a = "pop", pad = 12, radius = 8, rot = 0 }) {
  const g = grp(parent, at, a, out, a === "pop" ? 0.55 : undefined);
  const inner = el("g", { transform: `rotate(${rot} ${x + w / 2} ${y + h / 2})` }, g);
  const capH = cap ? 54 : 0;
  el("rect", { x: x - pad + 6, y: y - pad + 9, width: w + pad * 2, height: h + pad * 2 + capH, rx: 6, fill: "rgba(55,53,47,.12)" }, inner);
  el("rect", { x: x - pad, y: y - pad, width: w + pad * 2, height: h + pad * 2 + capH, rx: 6, fill: "#fff", stroke: "rgba(55,53,47,.18)", "stroke-width": 1.5 }, inner);
  const fo = el("foreignObject", { x, y, width: w, height: h }, inner);
  const ok = frames.find(Boolean), cv = document.createElement("canvas");
  cv.width = ok ? ok.naturalWidth : w * 2; cv.height = ok ? ok.naturalHeight : h * 2;
  Object.assign(cv.style, { width: w + "px", height: h + "px", display: "block", borderRadius: radius + "px" });
  fo.appendChild(cv);
  if (cap) txt(inner, x + w / 2, y + h + pad + 22, cap, { size: 26, weight: 600, fill: C.ink2 });
  const ctx = cv.getContext("2d"); let last = -1;
  onFrame(S, (t) => {
    const i = Math.max(0, Math.min(frames.length - 1, Math.round(interp(vmap ?? [[0, 0], [1, 1]], t) * fps)));
    if (i !== last && frames[i]) { ctx.drawImage(frames[i], 0, 0, cv.width, cv.height); last = i; }
  });
  return g;
}

/* ───────── 常用小道具（手绘） ───────── */
/** 手绘云朵，(cx,cy) 为中心，宽 w，高约 0.6w */
export function cloud(parent, cx, cy, w, { fill = "#fff", stroke = C.ink, sw = 3, at, a = "pop", out, text, size = 30, color = C.accent } = {}) {
  const h = w * 0.6, o = { x: cx, y: cy + h * 0.08 }, yb = cy + h * 0.38;
  const cs = [[-0.29 * w, 0.12 * h, 0.34 * h], [-0.1 * w, -0.12 * h, 0.44 * h], [0.14 * w, -0.2 * h, 0.46 * h], [0.3 * w, 0.08 * h, 0.34 * h], [0, 0.18 * h, 0.3 * h]];
  const pts = [];
  for (let i = 0; i < 96; i++) {
    const th = (i / 96) * Math.PI * 2, dx = Math.cos(th), dy = Math.sin(th);
    let best = 0;
    for (const [ccx, ccy, r] of cs) {
      const fx = o.x - (cx + ccx), fy = o.y - (cy + ccy), b = fx * dx + fy * dy, c = fx * fx + fy * fy - r * r, disc = b * b - c;
      if (disc >= 0) best = Math.max(best, -b + Math.sqrt(disc));
    }
    let x = o.x + dx * best, y = o.y + dy * best;
    if (y > yb) { const s = (yb - o.y) / dy; x = o.x + dx * s; y = yb; }
    pts.push(`${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  const g = at !== undefined ? grp(parent, at, a, out) : el("g", {}, parent);
  shape(g, "path", ["M" + pts.join(" L") + " Z"], { fill, stroke, w: sw, r: 0.6 });
  if (text) txt(g, cx, cy + h * 0.1, text, { size, weight: 700, fill: color });
  return g;
}
/** 手绘文件夹（左上角带标签页）。(cx,cy) 为中心。返回 {g,x,y,w,h} */
export function folder(parent, cx, cy, w, h, { fill = C.yellowT, sw = 3, label: lab, size = 34, at, a = "pop", out } = {}) {
  const x = cx - w / 2, y = cy - h / 2, tw = Math.min(w * 0.4, 170), th = Math.min(h * 0.18, 40);
  const g = at !== undefined ? grp(parent, at, a, out) : el("g", {}, parent);
  shape(g, "path", [`M${x} ${y} L${x + tw} ${y} L${x + tw + th} ${y + th} L${x + w} ${y + th} L${x + w} ${y + h} L${x} ${y + h} Z`], { fill, stroke: C.ink, w: sw, r: 0.7 });
  if (lab) txt(g, x + 24, y + th + size * 0.95, lab, { size, weight: 700, anchor: "start" });
  return { g, x, y, w, h };
}
/** 小文件夹（以 (0,0) 为中心），给「拿着 / 丢出去 / 飞进去」用 */
export function miniFolder(p, fill = C.yellowT, w = 76, h = 52) {
  const x = -w / 2, y = -h / 2, tw = w * 0.42, th = h * 0.22;
  shape(p, "path", [`M${x} ${y} L${x + tw} ${y} L${x + tw + th} ${y + th} L${x + w} ${y + th} L${x + w} ${y + h} L${x} ${y + h} Z`], { fill, stroke: C.ink, w: 2.5, r: 0.6 });
  return p;
}
/** 文件小图标：折角纸 + 几道灰线，top 是上沿；ext 写在下方（如 ".md"） */
export function doc(parent, cx, top, { w = 60, h = 80, fill = "#fff", ext, extSize = 18, at, a = "pop", out } = {}) {
  const g = at !== undefined ? grp(parent, at, a, out) : el("g", {}, parent);
  const x = cx - w / 2, f = w * 0.27;
  shape(g, "path", [`M${x} ${top} L${x + w - f} ${top} L${x + w} ${top + f} L${x + w} ${top + h} L${x} ${top + h} Z`], { fill, stroke: C.ink, w: 2.5, r: 0.7 });
  [0.36, 0.52, 0.68, 0.82].forEach((dy, j) => el("rect", { x: x + w * 0.2, y: top + h * dy, width: w * (j === 3 ? 0.36 : 0.6), height: 4.5, rx: 2.2, fill: "#D3D1CB" }, g));
  if (ext) txt(g, cx, top + h + extSize, ext, { size: extSize, weight: 600, fill: C.ink2, family: MONO });
  return g;
}
/** 文件图标 + 左下角格式色签（W / PDF / P / X / MD） */
export const FILEK = { W: { c: C.blue, t: "W" }, PDF: { c: C.red, t: "PDF" }, P: { c: C.orange, t: "P" }, X: { c: C.green, t: "X" }, MD: { c: C.ink, t: "MD" } };
export function fileIcon(parent, cx, top, kind, { w = 90, h = 116, at, a = "pop", out, ext } = {}) {
  const g = doc(parent, cx, top, { w, h, at, a, out, ext });
  const k = FILEK[kind] ?? { c: C.ink, t: kind }, bs = Math.round(w * 0.26), bw = Math.max(w * 0.5, textW(k.t, bs) + 16), bh = bs * 1.5;
  box(g, cx - w / 2 - 8, top + h * 0.56, bw, bh, { fill: k.c, stroke: "none", rx: 6 });
  txt(g, cx - w / 2 - 8 + bw / 2, top + h * 0.56 + bh / 2 + 1, k.t, { size: bs, weight: 800, fill: "#fff" });
  return g;
}
/** 手绘时钟：spin=[t0,t1] 期间指针飞转（rps = 分针每秒转几圈） */
export function clock(S, parent, cx, cy, r, { at, out, spin, rps = 1.4, sound = true } = {}) {
  const g = at !== undefined ? grp(parent, at, "pop", out) : el("g", {}, parent);
  shape(g, "circle", [cx, cy, r * 2], { fill: "#fff", stroke: C.ink, w: 4, r: 0.9 });
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, r0 = r * (i % 3 ? 0.8 : 0.72); el("line", { x1: cx + Math.cos(a) * r0, y1: cy + Math.sin(a) * r0, x2: cx + Math.cos(a) * r * 0.88, y2: cy + Math.sin(a) * r * 0.88, stroke: C.ink, "stroke-width": i % 3 ? 3 : 5, "stroke-linecap": "round" }, g); }
  const hh = el("line", { x1: cx, y1: cy, x2: cx, y2: cy - r * 0.45, stroke: C.ink, "stroke-width": 8, "stroke-linecap": "round" }, g);
  const mm = el("line", { x1: cx, y1: cy, x2: cx, y2: cy - r * 0.7, stroke: C.red, "stroke-width": 5, "stroke-linecap": "round" }, g);
  el("circle", { cx, cy, r: 7, fill: C.ink }, g);
  const [t0, t1] = spin ?? [0, 0];
  if (spin && sound) for (let t = t0; t < t1; t += 0.25) S.cue(t, "tick");
  onFrame(S, (t) => {
    const u = Math.max(0, Math.min(t, t1) - t0), e0 = Math.min(u, 0.4) ** 2 / 0.8 + Math.max(0, u - 0.4);
    const ma = 60 + e0 * rps * 360, ha = 300 + e0 * rps * 30;
    mm.setAttribute("transform", `rotate(${ma} ${cx} ${cy})`); hh.setAttribute("transform", `rotate(${ha} ${cx} ${cy})`);
  });
  return g;
}

/* ───────── 进阶 ───────── */
let KFN = 0;
/** 往页面插一条临时 @keyframes，返回名字（配合 anim() / animV() 用） */
export function kf(body) { const n = "kf" + KFN++; const s = document.createElement("style"); s.textContent = `@keyframes ${n}{${body}}`; document.head.appendChild(s); return n; }
/** 同 anim()，但 transform 以画面坐标（左上角为原点）计算，适合整组「缩到一边 / 飞到角落」 */
export function animV(e, list) { anim(e, list); e.style.transformBox = "view-box"; e.style.transformOrigin = "0 0"; return e; }
/** 让组 g 沿弧线从 from 飞到 to（t0 起，dur 秒，弧高 arc），之前隐藏、之后停在终点（hideAfter 秒后隐藏）。g 的内容以 (0,0) 为中心画 */
export function flyArc(S, g, from, to, t0, { dur = 0.55, arc = 120, spin = 0, hideBefore = true, hideAfter, scale = [1, 1] } = {}) {
  onFrame(S, (t) => {
    const vis = (!hideBefore || t >= t0) && (hideAfter === undefined || t < hideAfter);
    g.style.display = vis ? "" : "none"; if (!vis) return;
    const u = Math.max(0, Math.min(1, (t - t0) / dur)), e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    const x = from[0] + (to[0] - from[0]) * e, y = from[1] + (to[1] - from[1]) * e - Math.sin(Math.PI * e) * arc, sc = scale[0] + (scale[1] - scale[0]) * e;
    g.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(spin * e).toFixed(1)}) scale(${sc.toFixed(3)})`);
  });
  return g;
}
