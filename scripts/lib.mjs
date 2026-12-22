// 脚本共用的小工具：找 Playwright、开浏览器、临时本地服务（脚本结束就关）、找项目根目录。
import { createRequire } from "module";
import { createServer } from "http";
import { existsSync, readdirSync, statSync, createReadStream } from "fs";
import { dirname, join, resolve, extname, sep } from "path";
import { fileURLToPath, pathToFileURL } from "url";
import os from "os";

const HERE = dirname(fileURLToPath(import.meta.url));

/** 按顺序在「当前目录 / 脚本所在项目」里找 playwright（或 playwright-core） */
export function loadPlaywright() {
  const bases = [process.cwd(), resolve(HERE, "..")];
  for (const b of bases) {
    const req = createRequire(join(b, "noop.js"));
    for (const name of ["playwright", "playwright-core"]) {
      try { return { pw: req(name), from: req.resolve(name), name }; } catch {}
    }
  }
  return null;
}

/** 在 Playwright 的浏览器缓存里找任意一个已下载好的 Chromium（版本对不上时兜底） */
function cachedChromes() {
  const roots = [process.env.PLAYWRIGHT_BROWSERS_PATH,
    join(os.homedir(), "Library/Caches/ms-playwright"), join(os.homedir(), ".cache/ms-playwright"),
    join(process.env.LOCALAPPDATA ?? join(os.homedir(), "AppData/Local"), "ms-playwright")].filter(Boolean);
  const names = ["chrome-headless-shell", "chrome-headless-shell.exe", "chrome", "chrome.exe", "Google Chrome for Testing", "Chromium"];
  const found = [];
  const walk = (d, depth) => {
    if (depth > 6 || !existsSync(d)) return;
    let list; try { list = readdirSync(d); } catch { return; }
    for (const f of list) {
      const p = join(d, f);
      let s; try { s = statSync(p); } catch { continue; }
      if (s.isFile() && names.includes(f) && (s.mode & 0o111 || f.endsWith(".exe"))) found.push(p);
      else if (s.isDirectory() && !f.endsWith(".framework") && !f.startsWith("Resources")) walk(p, depth + 1);
    }
  };
  for (const r of roots) if (existsSync(r)) for (const d of readdirSync(r).filter((x) => /^chromium/.test(x)).sort().reverse()) walk(join(r, d), 0);
  return found;
}

/** 启动无头浏览器：先用 Playwright 自带的 Chromium，不行再试本机 Chrome，再试缓存里的其他版本 */
export async function launchBrowser(pw, { quiet = false } = {}) {
  const { chromium } = pw;
  const tries = [["Playwright 自带的 Chromium", {}], ["本机的 Google Chrome", { channel: "chrome" }], ["本机的 Microsoft Edge", { channel: "msedge" }],
    ...cachedChromes().map((p) => [`缓存里的 Chromium（${p}）`, { executablePath: p }])];
  const errs = [];
  for (const [label, opt] of tries) {
    try { const b = await chromium.launch({ ...opt, args: ["--autoplay-policy=no-user-gesture-required"] }); b._label = label; return b; }
    catch (e) { errs.push(`${label}: ${String(e.message).split("\n")[0]}`); }
  }
  if (!quiet) console.error("✗ 打不开浏览器。试过：\n  " + errs.join("\n  ") + "\n→ 让 AI 运行：npx playwright install chromium");
  return null;
}

/** 从片段 html 往上找，第一个含 engine/engine.js 的目录就是项目根 */
export function findRoot(file) {
  let d = dirname(resolve(file));
  while (true) {
    if (existsSync(join(d, "engine", "engine.js"))) return d;
    const up = dirname(d); if (up === d) return process.cwd(); d = up;
  }
}

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".ttf": "font/ttf", ".otf": "font/otf", ".woff": "font/woff", ".woff2": "font/woff2", ".mp4": "video/mp4", ".wav": "audio/wav", ".mp3": "audio/mpeg" };

/** 临时本地服务（只在脚本运行期间开着）。返回 { url(file), close() } */
export function serve(root) {
  return new Promise((ok) => {
    const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const srv = createServer((req, res) => {
      try {
        const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
        if (p === "/" && !existsSync(join(root, "index.html"))) {
          const items = ["clips", "examples"].flatMap((dir) => {
            const full = join(root, dir);
            if (!existsSync(full)) return [];
            return readdirSync(full).filter((n) => n.endsWith(".html")).sort()
              .map((n) => `<li><a href="/${encodeURIComponent(dir)}/${encodeURIComponent(n)}">${esc(`${dir}/${n}`)}</a></li>`);
          });
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
          res.end(`<!doctype html><meta charset="utf-8"><title>B-roll 片段预览</title><body style="font:16px/1.8 -apple-system,sans-serif;max-width:640px;margin:48px auto;padding:0 20px;color:#2F2E2B"><h2>B-roll 片段列表</h2>${items.length ? `<ul>${items.join("")}</ul>` : "<p>clips/ 里还没有片段 html。</p>"}</body>`);
          return;
        }
        const f = resolve(join(root, p));
        if (!f.startsWith(resolve(root))) { res.writeHead(403).end(); return; }
        if (!existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end("not found: " + p); return; }
        res.writeHead(200, { "Content-Type": MIME[extname(f).toLowerCase()] ?? "application/octet-stream", "Cache-Control": "no-store" });
        createReadStream(f).pipe(res);
      } catch (e) { res.writeHead(500).end(String(e)); }
    });
    srv.listen(0, "127.0.0.1", () => {
      const base = `http://127.0.0.1:${srv.address().port}/`;
      ok({
        base,
        url: (file, q = "") => base + resolve(file).slice(resolve(root).length + 1).split(sep).map(encodeURIComponent).join("/") + q,
        close: () => new Promise((r) => srv.close(r)),
      });
    });
  });
}

/** 打开片段页面（?render=1），等引擎准备好。出错时给出页面里的报错 */
export async function openClip(browser, srv, file, { scale = 1, query = "?render=1" } = {}) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: scale });
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !/^Failed to load resource/.test(m.text())) errs.push(m.text()); });
  page.on("requestfailed", (r) => errs.push("加载失败：" + decodeURIComponent(r.url())));
  page.on("response", (r) => { if (r.status() >= 400 && !/favicon\.ico$/.test(r.url())) errs.push(`加载失败（${r.status()}）：${decodeURIComponent(r.url())}`); });
  await page.goto(srv.url(file, query));
  try {
    await page.waitForFunction(() => (window.CLIP && window.CLIP.ready) || window.CLIP_ERROR, null, { timeout: 60000 });
  } catch { throw new Error("页面 60 秒都没准备好。页面报错：\n  " + (errs.join("\n  ") || "（无）")); }
  const bad = await page.evaluate(() => window.CLIP_ERROR);
  if (bad) throw new Error("片段代码出错：\n" + bad + (errs.length ? "\n其他报错：\n  " + errs.join("\n  ") : ""));
  const { w, h } = await page.evaluate(() => ({ w: CLIP.w || 1920, h: CLIP.h || 1080 }));
  if (w !== 1920 || h !== 1080) await page.setViewportSize({ width: w, height: h });
  return { page, errs, w, h };
}

export async function seekFrame(page, t) {
  await page.evaluate((t) => new Promise((r) => { CLIP.seek(t); requestAnimationFrame(() => requestAnimationFrame(r)); }), t);
}

export function needPlaywright() {
  const p = loadPlaywright();
  if (!p) {
    console.error("✗ 没找到 Playwright（用来在后台打开网页、一帧一帧截图）。\n→ 让 AI 在项目文件夹里运行：npm install && npx playwright install chromium\n  （详细说明：references/setup.md）");
    process.exit(2);
  }
  return p.pw;
}

export { HERE, pathToFileURL };

/** ffmpeg / ffprobe 命令（可用环境变量 FFMPEG / FFPROBE 指定完整路径） */
export const FFMPEG = process.env.FFMPEG || "ffmpeg";
export const FFPROBE = process.env.FFPROBE || (process.env.FFMPEG ? process.env.FFMPEG.replace(/ffmpeg(\.exe)?$/i, "ffprobe$1") : "ffprobe");
