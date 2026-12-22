// 抽帧检查：把片段在指定秒数的画面存成图片，AI 和你都能直接看。
//   node scripts/snap.mjs clips/01_开场.html 1.5 4 8.2 [--zones] [--out out/snap]
//   --zones：把留白区（头像区 / 字幕区）虚线框也画上去，方便看有没有东西压进去
// 不写秒数时，自动每 2 秒抽一张。图片在 out/snap/<名字>/t_<秒>.png
import { mkdirSync, existsSync } from "fs";
import { basename, join, resolve } from "path";
import { needPlaywright, launchBrowser, findRoot, serve, openClip, seekFrame } from "./lib.mjs";

const args = process.argv.slice(2);
const zones = args.includes("--zones");
const alpha = args.includes("--alpha") || args.includes("--transparent");
const oi = args.indexOf("--out");
const rest = args.filter((a, i) => !a.startsWith("--") && (oi < 0 || i !== oi + 1));
const [file, ...ts] = rest;
if (!file || !existsSync(file)) { console.log("用法：node scripts/snap.mjs clips/01_开场.html 1.5 4 8.2 [--zones] [--alpha]"); process.exit(1); }

const root = findRoot(file), name = basename(file, ".html");
const out = resolve(oi >= 0 ? args[oi + 1] : join(root, "out", "snap", name));
mkdirSync(out, { recursive: true });
const pw = needPlaywright();
const browser = await launchBrowser(pw);
if (!browser) process.exit(2);
const srv = await serve(root);
try {
  const q = `?render=1${zones ? "&zones=1" : ""}${alpha ? "&transparent=1" : ""}`;
  const { page, errs, w, h } = await openClip(browser, srv, file, { query: q });
  const dur = await page.evaluate(() => CLIP.dur);
  const times = ts.length ? ts.map(Number) : Array.from({ length: Math.floor(dur / 2) + 1 }, (_, i) => i * 2);
  for (const t of times) {
    await seekFrame(page, Math.min(t, dur));
    const p = join(out, `t_${t.toFixed(2)}.png`);
    await page.screenshot({ path: p, omitBackground: alpha, clip: { x: 0, y: 0, width: w, height: h } });
    console.log("  " + p);
  }
  if (errs.length) {
    console.error("✗ 页面或资源报错：\n  " + errs.join("\n  "));
    process.exitCode = 1;
  } else {
    console.log(`✓ ${times.length} 张，页面没有报错`);
  }
} catch (e) { console.error("✗ " + e.message); process.exitCode = 1; }
await browser.close();
await srv.close();
