// 读字幕 SRT，列出每一句的真实时间，帮你按话题切段、算片段内时间。
//   node scripts/srt.mjs 口播.srt                     列出全部字幕（序号 / 开始 / 结束 / 文字），停顿 ≥ 0.8 秒的地方标「‖」
//   node scripts/srt.mjs 口播.srt --from 70 --to 120.1   只看这一段，并给出「片段内时间」（= 字幕开始 − 70）
//   时间可以写秒（70.5）或 分:秒（1:10.5）
import { readFileSync, existsSync } from "fs";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--") && /\.srt$/i.test(a)) ?? args[0];
if (!file || !existsSync(file)) { console.log("用法：node scripts/srt.mjs 口播.srt [--from 秒] [--to 秒]"); process.exit(1); }
const arg = (k) => { const i = args.indexOf(k); return i >= 0 ? parseT(args[i + 1]) : undefined; };
function parseT(s) { if (s == null) return undefined; const p = String(s).split(":").map(Number); return p.reduce((a, b) => a * 60 + b, 0); }
const fmt = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(2).padStart(5, "0")}`; };

const raw = readFileSync(file, "utf8").replace(/^\uFEFF/, "").replace(/\r/g, "");
const subs = [];
for (const block of raw.split(/\n\s*\n/)) {
  const lines = block.trim().split("\n");
  const ti = lines.findIndex((l) => l.includes("-->"));
  if (ti < 0) continue;
  const [a, b] = lines[ti].split("-->").map((s) => s.trim().replace(",", ".")).map((s) => { const [h, m, x] = s.split(":"); return +h * 3600 + +m * 60 + +x; });
  subs.push({ n: subs.length + 1, a, b, text: lines.slice(ti + 1).join(" ").trim() });
}
const from = arg("--from"), to = arg("--to");
const list = subs.filter((s) => (from === undefined || s.b > from + 0.01) && (to === undefined || s.a < to - 0.01));
console.log(`共 ${subs.length} 条字幕，总长 ${fmt(subs.at(-1)?.b ?? 0)}${from !== undefined ? `；本段从 ${fmt(from)} 起` : ""}\n`);
console.log(from !== undefined ? "序号  口播时间            片段内时间        文字" : "序号  开始       结束       文字");
let prev = null;
for (const s of list) {
  const gap = prev ? s.a - prev.b : 0;
  if (gap >= 0.8) console.log(`      ‖ 停顿 ${gap.toFixed(1)}s`);
  if (from !== undefined) console.log(`${String(s.n).padStart(4)}  ${fmt(s.a)}–${fmt(s.b)}  ${(s.a - from).toFixed(2).padStart(6)}–${(s.b - from).toFixed(2).padEnd(6)}  ${s.text}`);
  else console.log(`${String(s.n).padStart(4)}  ${fmt(s.a)}  ${fmt(s.b)}  ${s.text}`);
  prev = s;
}
if (from !== undefined && list.length) {
  const end = to ?? list.at(-1).b;
  console.log(`\n本段口播 ${fmt(from)}–${fmt(end)}，${(end - from).toFixed(1)} 秒；片段 dur 建议 ${(end - from + 1).toFixed(1)}（含结尾约 1 秒定格）`);
}
