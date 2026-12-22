// 新建（或更新）一个 B-roll 项目文件夹。
//   node <skill 文件夹>/scripts/init-project.mjs <项目文件夹>            新建：复制引擎、脚本、风格模板、片段模板
//   node <skill 文件夹>/scripts/init-project.mjs <项目文件夹> --update   只更新 engine/ 和 scripts/（不动你的 style.js、角色、片段）
// 不会覆盖已经存在的 style.js、characters/、clips/ 里的文件。
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { join, resolve } from "path";
import { HERE } from "./lib.mjs";

const SKILL = resolve(HERE, "..");
const dir = process.argv[2] && !process.argv[2].startsWith("--") ? resolve(process.argv[2]) : null;
const update = process.argv.includes("--update");
if (!dir) { console.log("用法：node scripts/init-project.mjs <项目文件夹> [--update]"); process.exit(1); }
if (resolve(dir) === SKILL) { console.error("✗ 不要把项目建在 skill 文件夹里，换一个文件夹。"); process.exit(1); }

mkdirSync(dir, { recursive: true });
const copied = [];
const put = (from, to, { force = false, edit } = {}) => {
  const src = join(SKILL, from), dst = join(dir, to);
  if (!force && existsSync(dst)) return;
  if (edit) { mkdirSync(resolve(dst, ".."), { recursive: true }); writeFileSync(dst, edit(readFileSync(src, "utf8"))); }
  else cpSync(src, dst, { recursive: true });
  copied.push(to);
};
put("engine", "engine", { force: true });
put("scripts", "scripts", { force: true });
put("licenses", "licenses", { force: true });
if (!update) {
  put("templates/package.json", "package.json");
  put("templates/style.js", "style.js");
  put("templates/clip.html", "clips/_模板.html");
  put("templates/progress-overlay.html", "clips/_进度条透明覆盖.html");
  put("examples/character-test.html", "clips/角色测试.html", { edit: (s) => s.replace("./example-style.js", "../style.js") });
  put("templates/style-preview.html", "clips/风格预览.html");
  for (const d of ["assets", "characters", "out"]) mkdirSync(join(dir, d), { recursive: true });
}
console.log(`✓ ${update ? "已更新" : "已建好"}项目：${dir}`);
copied.forEach((c) => console.log("  + " + c));
if (!update) console.log("\n下一步：\n  cd " + JSON.stringify(dir) + "\n  npm install\n  npx playwright install chromium\n  node scripts/check-env.mjs");
