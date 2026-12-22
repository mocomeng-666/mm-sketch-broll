// 逐帧渲染 B-roll 片段（支持 16:9 / 3:4 / 9:16，按 style.aspect 自动适配分辨率）。
//   node scripts/render.mjs clips/01_开场.html [clips/02_xxx.html …] [--draft] [--jobs 2] [--alpha] [--out out]
// 每段输出：out/<名字>_带音效.mp4、out/<名字>_无声.mp4（30fps），以及 out/<名字>_info.json（分辨率、时长、留白区，给 zonecheck 用）。
// 清晰度：默认按 2 倍像素截无损 PNG，再用 lanczos 缩回目标分辨率（超采样抗锯齿），x264 CRF 10，yuv420p BT.709。
// --draft：1 倍像素、CRF 18，快很多，只用来自己看手感。
// --jobs N：同时渲染 N 段（默认 1，多核电脑批处理时可设为 2 或 3 提速）。
// --alpha：导出透明底 ProRes 4444（out/<名字>_透明.mov），用于给真人 A-roll 叠加贯穿进度条。
import { spawn, spawnSync } from "child_process";
import { writeFileSync, mkdirSync, rmSync, existsSync } from "fs";
import { basename, join, resolve } from "path";
import { needPlaywright, launchBrowser, findRoot, serve, openClip, seekFrame, FFMPEG } from "./lib.mjs";

const args = process.argv.slice(2);
const draft = args.includes("--draft");
const alpha = args.includes("--alpha") || args.includes("--transparent");
const allowDefault = args.includes("--allow-default");
const oi = args.indexOf("--out");
const ji = args.indexOf("--jobs") >= 0 ? args.indexOf("--jobs") : args.indexOf("-j");
const skipIdx = new Set([oi >= 0 ? oi + 1 : -1, ji >= 0 ? ji + 1 : -1]);
const files = args.filter((a, i) => !a.startsWith("--") && a !== "-j" && !skipIdx.has(i));
if (!files.length) { console.log("用法：node scripts/render.mjs clips/01_开场.html [更多…] [--draft] [--jobs 2] [--alpha] [--out out]"); process.exit(1); }
for (const f of files) if (!existsSync(f)) { console.error(`✗ 找不到文件：${f}`); process.exit(1); }
if (spawnSync(FFMPEG, ["-version"]).status !== 0) { console.error("✗ 找不到 ffmpeg。→ 先运行 node scripts/check-env.mjs，按提示安装。"); process.exit(2); }

const FPS = 30, SCALE = draft ? 1 : 2, CRF = draft ? "18" : "10";
const jobsReq = ji >= 0 ? parseInt(args[ji + 1], 10) : 1;
const JOBS = Math.max(1, Math.min(files.length, Number.isFinite(jobsReq) && jobsReq > 0 ? jobsReq : 1));
const root = findRoot(files[0]);
const OUT = resolve(oi >= 0 ? args[oi + 1] : join(root, "out"));
mkdirSync(OUT, { recursive: true });

const pw = needPlaywright();
const browser = await launchBrowser(pw);
if (!browser) process.exit(2);
const srv = await serve(root);
let failed = 0;
if (JOBS > 1) console.log(`⚡ 并发模式：同时渲染 ${JOBS} 段（共 ${files.length} 段）`);

async function renderOne(file) {
  const name = basename(file, ".html");
  let page, errs, w, h;
  try {
    ({ page, errs, w, h } = await openClip(browser, srv, file, { scale: SCALE, query: alpha ? "?render=1&transparent=1" : "?render=1" }));
  } catch (e) { console.error(`✗ ${name}：${e.message}`); failed++; return; }
  if (errs.length) {
    console.error(`✗ ${name}：页面或资源加载出错（已中止渲染，避免输出缺图成片）：\n  ` + errs.join("\n  "));
    failed++; await page.close(); return;
  }
  const { dur, aspect, zones, bg, paper, configured, isPlaceholderCharacter } = await page.evaluate(() => ({
    dur: CLIP.dur,
    aspect: CLIP.aspect || "16:9",
    zones: CLIP.zones,
    bg: CLIP.bg,
    paper: CLIP.paper,
    configured: CLIP.configured,
    isPlaceholderCharacter: CLIP.isPlaceholderCharacter,
  }));
  const isUtility = /^(风格预览|角色测试|_模板|_进度条透明覆盖|character-test|watering-plants|vertical-3x4|progress-overlay)$/.test(name);
  if (!draft && !alpha && !allowDefault && !isUtility) {
    if (configured === false) {
      console.error(`✗ ${name}：还没完成个人风格配置（style.js 里 configured 仍是 false）。\n→ 请先完成第 2 步：选定你的画幅、底色纸感、配色方案、标题版式、留白区和角色，确认后把 style.js 里的 configured 改成 true 再正式渲染。`);
      failed++; await page.close(); return;
    }
    if (isPlaceholderCharacter) {
      console.error(`✗ ${name}：正式片段不能直接使用引擎自带的「占位小方块」角色。\n→ 请先按 references/character-design.md 设计你自己的角色（SVG 或贴图姿势包）并写入 style.js，或者把 style.js 里的 character 改成 null（纯手绘图文模式，片段里不放角色）。`);
      failed++; await page.close(); return;
    }
  }
  const n = Math.round(dur * FPS);
  const t0 = Date.now();

  if (alpha) {
    const mov = join(OUT, `${name}_透明.mov`);
    console.log(`▶ ${name}（${aspect} ${w}×${h} 透明叠加层）：${dur}s，${n} 帧${draft ? "（草稿画质）" : ""}`);
    const enc = spawn(FFMPEG, ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "png", "-i", "-",
      "-vf", `scale=${w}:${h}:flags=lanczos`, "-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", "-r", String(FPS), mov],
      { stdio: ["pipe", "inherit", "inherit"] });
    for (let i = 0; i < n; i++) {
      await seekFrame(page, i / FPS);
      const buf = await page.screenshot({ type: "png", omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } });
      if (!enc.stdin.write(buf)) await new Promise((r) => enc.stdin.once("drain", r));
      if (i % 150 === 0) console.log(`   ${name} ${i}/${n}  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    }
    enc.stdin.end();
    const code = await new Promise((r) => enc.on("close", r));
    if (code !== 0) { console.error(`✗ ${name}：透明视频编码失败`); failed++; await page.close(); return; }
    console.log(`✓ ${name}  用时 ${((Date.now() - t0) / 1000).toFixed(0)}s\n   ${mov}`);
    await page.close();
    return;
  }

  const silent = join(OUT, `${name}_无声.mp4`), withSfx = join(OUT, `${name}_带音效.mp4`), wav = join(OUT, `${name}.wav`);
  console.log(`▶ ${name}（${aspect} ${w}×${h}）：${dur}s，${n} 帧${draft ? "（草稿画质）" : ""}`);

  const enc = spawn(FFMPEG, ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "png", "-i", "-",
    "-vf", `scale=${w}:${h}:flags=lanczos:out_range=tv,format=yuv420p`, "-c:v", "libx264", "-preset", draft ? "veryfast" : "slow", "-tune", "animation", "-crf", CRF,
    "-x264-params", "aq-mode=3", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-r", String(FPS), "-movflags", "+faststart", silent],
    { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = 0; i < n; i++) {
    await seekFrame(page, i / FPS);
    const buf = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: w, height: h } });
    if (!enc.stdin.write(buf)) await new Promise((r) => enc.stdin.once("drain", r));
    if (i % 150 === 0) console.log(`   ${name} ${i}/${n}  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  }
  enc.stdin.end();
  const code = await new Promise((r) => enc.on("close", r));
  if (code !== 0) { console.error(`✗ ${name}：视频编码失败`); failed++; await page.close(); return; }

  const b64 = await page.evaluate(() => CLIP.renderAudio());
  writeFileSync(wav, Buffer.from(b64, "base64"));
  const mux = spawnSync(FFMPEG, ["-y", "-loglevel", "error", "-i", silent, "-i", wav, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", withSfx], { stdio: "inherit" });
  if (mux.status !== 0) { console.log("   ⚠ 合成音轨失败（无声版不受影响）"); failed++; }
  rmSync(wav, { force: true });
  writeFileSync(join(OUT, `${name}_info.json`), JSON.stringify({ name, dur, fps: FPS, w, h, aspect, zones, bg, paper, source: file }, null, 2));
  console.log(`✓ ${name}  用时 ${((Date.now() - t0) / 1000).toFixed(0)}s\n   ${withSfx}\n   ${silent}`);
  await page.close();
}

const queue = [...files];
await Promise.all(Array.from({ length: JOBS }, async () => {
  while (queue.length) await renderOne(queue.shift());
}));
await browser.close();
await srv.close();
process.exit(failed ? 1 : 0);
