// 逐帧渲染 B-roll 片段。
//   node scripts/render.mjs clips/01_开场.html [clips/02_xxx.html …] [--draft] [--out out]
// 每段输出：out/<名字>_带音效.mp4、out/<名字>_无声.mp4（1920×1080，30fps），以及 out/<名字>_info.json（时长、留白区，给 zonecheck 用）。
// 清晰度：默认按 2 倍像素截无损 PNG（3840×2160），再用 lanczos 缩回 1080p（超采样抗锯齿），x264 CRF 10，yuv420p BT.709。
// --draft：1 倍像素、CRF 18，快很多，只用来自己看手感。
import { spawn, spawnSync } from "child_process";
import { writeFileSync, mkdirSync, rmSync, existsSync } from "fs";
import { basename, join, resolve } from "path";
import { needPlaywright, launchBrowser, findRoot, serve, openClip, seekFrame, FFMPEG } from "./lib.mjs";

const args = process.argv.slice(2);
const draft = args.includes("--draft");
const allowDefault = args.includes("--allow-default");
const oi = args.indexOf("--out");
const files = args.filter((a, i) => !a.startsWith("--") && (oi < 0 || i !== oi + 1));
if (!files.length) { console.log("用法：node scripts/render.mjs clips/01_开场.html [更多…] [--draft] [--out out]"); process.exit(1); }
for (const f of files) if (!existsSync(f)) { console.error(`✗ 找不到文件：${f}`); process.exit(1); }
if (spawnSync(FFMPEG, ["-version"]).status !== 0) { console.error("✗ 找不到 ffmpeg。→ 先运行 node scripts/check-env.mjs，按提示安装。"); process.exit(2); }

const FPS = 30, SCALE = draft ? 1 : 2, CRF = draft ? "18" : "10";
const root = findRoot(files[0]);
const OUT = resolve(oi >= 0 ? args[oi + 1] : join(root, "out"));
mkdirSync(OUT, { recursive: true });

const pw = needPlaywright();
const browser = await launchBrowser(pw);
if (!browser) process.exit(2);
const srv = await serve(root);
let failed = 0;

for (const file of files) {
  const name = basename(file, ".html");
  let page;
  try {
    ({ page } = await openClip(browser, srv, file, { scale: SCALE }));
  } catch (e) { console.error(`✗ ${name}：${e.message}`); failed++; continue; }
  const { dur, zones, bg, paper, configured, isPlaceholderCharacter } = await page.evaluate(() => ({
    dur: CLIP.dur,
    zones: CLIP.zones,
    bg: CLIP.bg,
    paper: CLIP.paper,
    configured: CLIP.configured,
    isPlaceholderCharacter: CLIP.isPlaceholderCharacter,
  }));
  const isUtility = /^(风格预览|角色测试|_模板|character-test|watering-plants)$/.test(name);
  if (!draft && !allowDefault && !isUtility) {
    if (configured === false) {
      console.error(`✗ ${name}：还没完成个人风格配置（style.js 里 configured 仍是 false）。\n→ 请先完成第 2 步：选定你的底色纸感、配色方案、标题版式、留白区和角色，确认后把 style.js 里的 configured 改成 true 再正式渲染。`);
      failed++; await page.close(); continue;
    }
    if (isPlaceholderCharacter) {
      console.error(`✗ ${name}：正式片段不能直接使用引擎自带的「占位小方块」角色。\n→ 请先按 references/character-design.md 设计你自己的角色并写入 style.js，或者把 style.js 里的 character 改成 null（纯手绘图文模式，片段里不放角色）。`);
      failed++; await page.close(); continue;
    }
  }
  const n = Math.round(dur * FPS);
  const silent = join(OUT, `${name}_无声.mp4`), withSfx = join(OUT, `${name}_带音效.mp4`), wav = join(OUT, `${name}.wav`);
  console.log(`▶ ${name}：${dur}s，${n} 帧${draft ? "（草稿画质）" : ""}`);

  const enc = spawn(FFMPEG, ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "png", "-i", "-",
    "-vf", "scale=1920:1080:flags=lanczos:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", draft ? "veryfast" : "slow", "-tune", "animation", "-crf", CRF,
    "-x264-params", "aq-mode=3", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-r", String(FPS), "-movflags", "+faststart", silent],
    { stdio: ["pipe", "inherit", "inherit"] });
  const t0 = Date.now();
  for (let i = 0; i < n; i++) {
    await seekFrame(page, i / FPS);
    const buf = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: 1920, height: 1080 } });
    if (!enc.stdin.write(buf)) await new Promise((r) => enc.stdin.once("drain", r));
    if (i % 150 === 0) console.log(`   ${name} ${i}/${n}  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  }
  enc.stdin.end();
  const code = await new Promise((r) => enc.on("close", r));
  if (code !== 0) { console.error(`✗ ${name}：视频编码失败`); failed++; await page.close(); continue; }

  const b64 = await page.evaluate(() => CLIP.renderAudio());
  writeFileSync(wav, Buffer.from(b64, "base64"));
  const mux = spawnSync(FFMPEG, ["-y", "-loglevel", "error", "-i", silent, "-i", wav, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", withSfx], { stdio: "inherit" });
  if (mux.status !== 0) { console.log("   ⚠ 合成音轨失败（无声版不受影响）"); failed++; }
  rmSync(wav, { force: true });
  writeFileSync(join(OUT, `${name}_info.json`), JSON.stringify({ name, dur, fps: FPS, zones, bg, paper, source: file }, null, 2));
  console.log(`✓ ${name}  用时 ${((Date.now() - t0) / 1000).toFixed(0)}s\n   ${withSfx}\n   ${silent}`);
  await page.close();
}
await browser.close();
await srv.close();
process.exit(failed ? 1 : 0);
