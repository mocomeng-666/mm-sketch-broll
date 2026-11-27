// 环境检查：看看做 B-roll 需要的东西装好了没有，用大白话告诉你缺什么、怎么补。
//   node scripts/check-env.mjs
// 需要：Node.js 18+、ffmpeg（带 libx264）、Playwright + Chromium 浏览器。
// 全部通过时退出码 0；有缺的时候退出码 1，并在最后列出「下一步」。
import { spawnSync } from "child_process";
import { existsSync } from "fs";
import { join } from "path";
import os from "os";
import { loadPlaywright, launchBrowser, FFMPEG, findRoot } from "./lib.mjs";

const plat = os.platform(); // darwin / win32 / linux
const OS = plat === "darwin" ? "Mac" : plat === "win32" ? "Windows" : "Linux";
const rows = [], todo = [];
const ok = (name, msg) => rows.push(`✅ ${name}：${msg}`);
const no = (name, msg, fix) => { rows.push(`❌ ${name}：${msg}`); todo.push(...[].concat(fix)); };
const warn = (name, msg, fix) => { rows.push(`⚠️ ${name}：${msg}`); if (fix) todo.push(...[].concat(fix)); };

console.log(`\n🔍 正在检查做 B-roll 的环境（${OS}）…\n`);

// 1. Node.js
const major = +process.versions.node.split(".")[0];
if (major >= 18) ok("Node.js", `已安装 v${process.versions.node}（用来运行渲染脚本）`);
else no("Node.js", `版本太旧（v${process.versions.node}），需要 18 或更新`, "安装新版 Node.js：打开 https://nodejs.org 下载 LTS 版安装，装完重开终端");

// 2. npm（安装 Playwright 要用）
const npm = spawnSync(plat === "win32" ? "npm.cmd" : "npm", ["-v"], { encoding: "utf8", shell: plat === "win32" });
if (npm.status === 0) ok("npm", `可以用 v${npm.stdout.trim()}（用来安装 Playwright）`);
else warn("npm", "没找到。它一般跟 Node.js 一起装好，没有的话装不了 Playwright", "重新安装 Node.js（官网 LTS 版自带 npm）");

// 3. ffmpeg
const ff = spawnSync(FFMPEG, ["-hide_banner", "-encoders"], { encoding: "utf8" });
if (ff.status !== 0 || ff.error) {
  const fix = { Mac: "装 ffmpeg：有 Homebrew 的话运行 brew install ffmpeg（没有 Homebrew 就先按 https://brew.sh 装好它）",
    Windows: "装 ffmpeg：运行 winget install Gyan.FFmpeg，装完关掉终端重新打开",
    Linux: "装 ffmpeg：运行 sudo apt install ffmpeg（或你系统的包管理器）" }[OS];
  no("ffmpeg", "没找到（用来把一帧帧画面合成视频、加上音效）", fix);
} else if (!/libx264/.test(ff.stdout)) {
  no("ffmpeg", "装了，但不支持 H.264 编码（缺 libx264），出不了 mp4", "换一个完整版 ffmpeg（Mac: brew install ffmpeg；Windows: winget install Gyan.FFmpeg）");
} else {
  const v = spawnSync(FFMPEG, ["-version"], { encoding: "utf8" }).stdout.split("\n")[0].split(" ").slice(0, 3).join(" ");
  ok("ffmpeg", `已安装（${v}），支持 H.264`);
}

// 4. 项目文件夹
const root = findRoot(join(process.cwd(), "x.html"));
const hasEngine = existsSync(join(root, "engine", "engine.js"));
const hasPkg = existsSync(join(root, "package.json"));
if (hasEngine) ok("B-roll 项目文件夹", `找到了（${root}）`);
else warn("B-roll 项目文件夹", "当前文件夹里没有 engine/，还没建项目", "建项目：node <skill 文件夹>/scripts/init-project.mjs <你的项目文件夹>");

// 5. Playwright
const p = loadPlaywright();
if (!p) {
  no("Playwright", "没装（用来在后台打开动画网页、一帧一帧截图）",
    [hasPkg ? "在项目文件夹里运行：npm install" : "在项目文件夹里运行：npm install playwright", "再运行：npx playwright install chromium（下载浏览器，约 150MB，需要几分钟）"]);
} else {
  ok("Playwright", `已安装（${p.name}）`);
  // 6. 浏览器
  const b = await launchBrowser(p.pw, { quiet: true });
  if (!b) no("Chromium 浏览器", "打不开（Playwright 装了，但它用的浏览器还没下载）", "在项目文件夹里运行：npx playwright install chromium");
  else {
    try {
      const pg = await b.newPage();
      const r = await pg.evaluate(async () => { const ac = new OfflineAudioContext(1, 4800, 48000); await ac.startRendering(); return typeof document.fonts; });
      ok("Chromium 浏览器", `可以用（${b._label}），能渲染画面和音效`);
    } catch (e) { no("Chromium 浏览器", "能打开，但测试失败：" + e.message, "运行：npx playwright install chromium"); }
    await b.close();
  }
}

console.log(rows.join("\n"));
if (todo.length) {
  console.log("\n还差几步 👇（可以直接把这段话发给 AI，让它帮你一步步装）");
  [...new Set(todo)].forEach((t, i) => console.log(`  ${i + 1}. ${t}`));
  console.log("\n装完后再运行一次：node scripts/check-env.mjs");
  process.exit(1);
} else {
  console.log("\n🎉 全部就绪，可以开始做 B-roll 了！");
}
