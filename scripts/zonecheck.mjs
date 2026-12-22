// 留白区逐帧检查：读渲染好的「无声版」视频，逐帧看头像区和字幕区里有没有东西进去。
//   node scripts/zonecheck.mjs out/01_开场_无声.mp4 [更多…]
//   node scripts/zonecheck.mjs clips/01_开场.html          （自动找 out/01_开场_无声.mp4）
// 留白区位置、背景色和纸纹从渲染时写下的 out/<名字>_info.json 里读（也就是 style.js 里的配置）。
// 支持关闭头像区（zones.avatar = null）或字幕区（zones.subtitle = null），也支持暖纸白 / 点阵 / 方格等非纯白底色。
import { spawnSync } from "child_process";
import { existsSync, readFileSync, mkdirSync } from "fs";
import { basename, dirname, join, resolve } from "path";
import { findRoot, FFMPEG } from "./lib.mjs";

const files = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!files.length) { console.log("用法：node scripts/zonecheck.mjs out/01_开场_无声.mp4 [更多…]"); process.exit(1); }
if (spawnSync(FFMPEG, ["-version"]).status !== 0) { console.error("✗ 找不到 ffmpeg。→ 先运行 node scripts/check-env.mjs"); process.exit(2); }

const DEF = { avatar: { x: 1500, y: 660, w: 420, h: 420 }, subtitle: { y: 860 } };
const INSET = 3;            // 区域往里缩 3 像素，避开压缩带来的边缘渗色

/** 把 #RRGGBB 或 #RGB 转为 BT.709 TV-range YUV（与 render.mjs 的编码参数一致） */
function hexToYuv709(hex = "#FFFFFF") {
  let h = String(hex).trim().replace(/^#/, "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const chan = (s) => { const v = parseInt(s, 16); return Number.isNaN(v) ? 255 : v; };
  const r = chan(h.slice(0, 2));
  const g = chan(h.slice(2, 4));
  const b = chan(h.slice(4, 6));
  const Y = 16 + (0.2126 * r + 0.7152 * g + 0.0722 * b) * (219 / 255);
  const U = 128 + (-0.114572 * r - 0.385428 * g + 0.5 * b) * (224 / 255);
  const V = 128 + (0.5 * r - 0.454153 * g - 0.045847 * b) * (224 / 255);
  return { Y, U, V };
}

function locate(f) {
  if (f.endsWith(".html")) {
    const root = findRoot(f), name = basename(f, ".html");
    return { video: join(root, "out", `${name}_无声.mp4`), info: join(root, "out", `${name}_info.json`), name };
  }
  const name = basename(f).replace(/_(无声|带音效)\.mp4$/, "").replace(/\.mp4$/, "");
  return { video: f, info: join(dirname(f), `${name}_info.json`), name };
}

function stats(video, x, y, w, h) {
  const r = spawnSync(FFMPEG, ["-hide_banner", "-nostats", "-i", video, "-vf",
    `crop=${w}:${h}:${x}:${y},signalstats,metadata=print:file=-`, "-an", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(r.stderr.split("\n").slice(-4).join("\n"));
  const frames = []; let cur = null;
  for (const ln of r.stdout.split("\n")) {
    let m;
    if ((m = ln.match(/pts_time:([\d.]+)/))) { cur = { t: +m[1] }; frames.push(cur); }
    else if (cur && (m = ln.match(/lavfi\.signalstats\.(YMIN|YMAX|UMIN|UMAX|VMIN|VMAX)=([\d.]+)/))) cur[m[1]] = +m[2];
  }
  return frames;
}
function ranges(ts) {
  const out = []; for (const t of ts) { const l = out[out.length - 1]; if (l && t - l[1] < 0.05) l[1] = t; else out.push([t, t]); }
  return out.map(([a, b]) => (a === b ? `${a.toFixed(2)}s` : `${a.toFixed(2)}–${b.toFixed(2)}s`));
}

let bad = 0;
for (const f of files) {
  const { video, info, name } = locate(f);
  if (!existsSync(video)) { console.error(`✗ 找不到视频：${video}（先渲染：node scripts/render.mjs …）`); bad++; continue; }
  const meta = existsSync(info) ? JSON.parse(readFileSync(info, "utf8")) : {};
  const W = meta.w || 1920, H = meta.h || 1080, aspect = meta.aspect || "16:9";
  const Z = meta.zones ? {
    avatar: "avatar" in meta.zones ? meta.zones.avatar : DEF.avatar,
    subtitle: "subtitle" in meta.zones ? meta.zones.subtitle : DEF.subtitle,
    platformRight: meta.zones.platformRight ?? null,
    platformBottom: meta.zones.platformBottom ?? null,
  } : DEF;
  const bg = meta.bg || "#FFFFFF";
  const paper = meta.paper || "plain";
  const base = hexToYuv709(bg);
  // 纯色背景允许亮度比底色低 15 级；带纸张底纹（dots/grid/lines）时，极淡纹线约暗 20–26 级，放宽到 34 级；色度相对底色偏移不超过 8
  const yDrop = paper === "plain" ? 15 : 34;
  const yMinLim = Math.max(16, base.Y - yDrop);
  const uvLim = 8;

  const areas = [];
  const addRect = (label, R) => {
    if (!R || !(R.w > INSET * 2 && R.h > INSET * 2)) return;
    const x = Math.max(0, R.x + INSET), y = Math.max(0, R.y + INSET);
    const w = Math.min(W, R.x + R.w) - x - INSET, h = Math.min(H, R.y + R.h) - y - INSET;
    if (w > 4 && h > 4) areas.push([label, x, y, w, h]);
  };
  addRect("头像区", Z.avatar);
  if (Z.subtitle && typeof Z.subtitle.y === "number" && Z.subtitle.y < H - INSET * 2) {
    const sy = Z.subtitle.y;
    areas.push(["字幕区", INSET, sy + INSET, W - INSET * 2, H - sy - INSET * 2]);
  }
  addRect("右侧平台按钮区", Z.platformRight);
  if (Z.platformBottom && typeof Z.platformBottom.y === "number" && Z.platformBottom.y < H - INSET * 2) {
    if (!Z.subtitle || Z.platformBottom.y < Z.subtitle.y) {
      const py = Z.platformBottom.y;
      areas.push(["底部平台文案区", INSET, py + INSET, W - INSET * 2, H - py - INSET * 2]);
    }
  }
  const cleanAreas = areas.map(([n, x, y, w, h]) => [n, x & ~1, y & ~1, w & ~1, h & ~1]);
  console.log(`▶ ${name}（${aspect} ${W}×${H} · 底色 ${bg}${paper !== "plain" ? ` / ${paper}` : ""}）`);
  if (!cleanAreas.length) { console.log("  - 未设置留白区，跳过检查"); continue; }
  if (!Z.avatar) console.log("  - 头像区已关闭（跳过）");
  if (!Z.subtitle) console.log("  - 字幕区已关闭（跳过）");

  for (const [zn, x, y, w, h] of cleanAreas) {
    const fr = stats(video, x, y, w, h);
    const hit = fr.filter((s) =>
      s.YMIN < yMinLim ||
      Math.max(base.U - s.UMIN, s.UMAX - base.U, base.V - s.VMIN, s.VMAX - base.V) > uvLim
    );
    if (!hit.length) { console.log(`  ✓ ${zn}干净（${fr.length} 帧全部检查）`); continue; }
    bad++;
    const worst = hit.reduce((a, b) => (b.YMIN < a.YMIN ? b : a));
    const shotDir = join(dirname(resolve(video)), "zonecheck"); mkdirSync(shotDir, { recursive: true });
    const shot = join(shotDir, `${name}_${zn}_${worst.t.toFixed(2)}s.png`);
    spawnSync(FFMPEG, ["-y", "-loglevel", "error", "-ss", String(worst.t), "-i", video, "-frames:v", "1",
      "-vf", `drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=red@0.9:t=4`, shot]);
    console.log(`  ✗ ${zn}有东西进入：${hit.length} 帧，时间 ${ranges(hit.map((s) => s.t)).slice(0, 8).join("、")}${hit.length > 8 ? " …" : ""}`);
    console.log(`    问题帧截图：${shot}`);
  }
}
console.log(bad ? "\n结果：有问题，按上面的时间去片段里把元素挪出留白区，再重新渲染。" : "\n结果：全部干净 ✓");
process.exit(bad ? 1 : 0);
