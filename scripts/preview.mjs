// 在浏览器里预览片段（可以拖进度条、听音效、看留白区）。
//   node scripts/preview.mjs [clips/01_开场.html]
// 会开一个只在本机能访问的小网页服务，并自动打开浏览器。看完在终端按 Ctrl+C 关掉即可。
// （渲染 / 抽帧 / 留白检查都不需要它，它们会自己临时开服务。）
import { spawn } from "child_process";
import { existsSync, readdirSync } from "fs";
import { join, resolve } from "path";
import os from "os";
import { findRoot, serve } from "./lib.mjs";

const file = process.argv[2];
const root = file ? findRoot(file) : findRoot(join(process.cwd(), "x.html"));
const srv = await serve(root);
const clips = existsSync(join(root, "clips")) ? readdirSync(join(root, "clips")).filter((f) => f.endsWith(".html")).sort() : [];
const firstClip = clips.find((c) => !c.startsWith("_")) ?? clips[0];
let target = file && existsSync(file) ? srv.url(file) : (firstClip ? srv.url(join(root, "clips", firstClip)) : srv.base);
console.log(`\n预览服务已打开（只有这台电脑能访问）：\n  ${target}\n  列表页：${srv.base}\n`);
if (clips.length) { console.log("所有片段："); clips.forEach((c) => console.log("  " + srv.url(join(root, "clips", c)))); }
console.log("\n看完在这个终端按 Ctrl+C 关闭。");
const opener = os.platform() === "darwin" ? ["open", [target]] : os.platform() === "win32" ? ["cmd", ["/c", "start", "", target]] : ["xdg-open", [target]];
try { spawn(opener[0], opener[1], { stdio: "ignore", detached: true }).unref(); } catch {}
