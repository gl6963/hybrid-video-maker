#!/usr/bin/env node
// gen_bgm_prompt.mjs (V2.0) — 后置全片定制 BGM 导演提示词生成器
//
// 时机：全片锁画（Picture Lock）后运行，零手工抄写时间点。
// 输入：01_input/words.json + 02_design/storyboard.md + 成片精确总时长（自动探测 out/*_master.mp4 或 words.json 末词）
// 输出：out/<slug>_bgm_prompt.md（中英双语，可直接复制给 Suno / Udio / Gemini Music，含 BPM、配器、避让窗与逐段能量时间轴）
//
// 用法:
//   node gen_bgm_prompt.mjs --project <project_dir> [--bpm 104] [--mood "modern curious editorial"] [--out <out/bgm_prompt.md>]

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

function parseArgs(argv) {
  const f = { bpm: 104, key: 'F Lydian / D minor', mood: 'crisp editorial tech-explainer, playful tactile curiosity' };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--') && argv[i + 1] && !argv[i + 1].startsWith('--')) {
      f[a.slice(2)] = argv[++i];
    } else if (a.startsWith('--')) {
      f[a.slice(2)] = true;
    }
  }
  return f;
}

const readUtf8 = (p) => fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
const fmtMinSec = (sec) => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function probeDuration(mp4) {
  try {
    const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', mp4], { encoding: 'utf8', windowsHide: true });
    const d = parseFloat(out.trim());
    return Number.isFinite(d) && d > 0 ? d : null;
  } catch {
    return null;
  }
}

const flags = parseArgs(process.argv);
if (!flags.project) {
  console.error('用法: node gen_bgm_prompt.mjs --project <project_dir> [--bpm 104] [--key "F Lydian"] [--mood "..."] [--out <path>]');
  process.exit(1);
}

const proj = path.resolve(flags.project);
const slug = path.basename(proj).replace(/[^a-zA-Z0-9_-]+/g, '_');
const wordsPath = path.join(proj, '01_input', 'words.json');
const sbPath = path.join(proj, '02_design', 'storyboard.md');
const outPath = path.resolve(flags.out || path.join(proj, 'out', `${slug}_bgm_prompt.md`));

let words = [];
let speechPauses = [];
if (fs.existsSync(wordsPath)) {
  const wj = JSON.parse(readUtf8(wordsPath));
  words = Array.isArray(wj) ? wj : (wj.words || []);
  for (let i = 1; i < words.length; i++) {
    const gap = Number(words[i].start) - Number(words[i - 1].end);
    if (gap >= 0.65) {
      speechPauses.push({ start: +Number(words[i - 1].end).toFixed(2), end: +Number(words[i].start).toFixed(2), dur: +gap.toFixed(2) });
    }
  }
}

// 探测精确总时长
let totalDur = Number(flags.duration) || null;
const outDir = path.join(proj, 'out');
if (!totalDur && fs.existsSync(outDir)) {
  const master = fs.readdirSync(outDir).find((f) => /_master\.mp4$/i.test(f));
  if (master) totalDur = probeDuration(path.join(outDir, master));
}
if (!totalDur && words.length) {
  totalDur = Number(words[words.length - 1].end) + 0.5;
}
totalDur = totalDur || 60;

// 解析分段情绪与看点
const segRows = [];
if (fs.existsSync(sbPath)) {
  const md = readUtf8(sbPath).replace(/\r\n/g, '\n');
  const segRe = /^##\s+(seg_\d+)([^\n]*)$/gm;
  const matches = [...md.matchAll(segRe)];
  const step = totalDur / Math.max(1, matches.length);
  matches.forEach((m, idx) => {
    const id = m[1];
    const title = m[2].replace(/^[\s｜|—-]+/, '').trim() || id;
    const block = md.slice(m.index, idx + 1 < matches.length ? matches[idx + 1].index : md.length);
    const hook = (block.match(/本段看点[：:]\s*([^\n]+)/) || [])[1] || title;
    const timeMatch = block.match(/(\d+(?:\.\d+)?)\s*s?\s*[–—~-]\s*(\d+(?:\.\d+)?)\s*s/);
    const t0 = timeMatch ? Number(timeMatch[1]) : +(idx * step).toFixed(1);
    const t1 = timeMatch ? Number(timeMatch[2]) : +Math.min(totalDur, (idx + 1) * step).toFixed(1);
    const energy = idx === 0 ? 'Medium-Low (Hook build-up)'
      : idx === matches.length - 1 ? 'Warm Resolve (Bright crisp outro)'
      : idx === Math.floor(matches.length / 2) ? 'High Tension / Climax Drive'
      : 'Steady Rhythmic Groove';
    segRows.push({ id, title, hook: hook.slice(0, 60), t0, t1, energy });
  });
}

if (!segRows.length) {
  segRows.push({ id: 'seg_01', title: 'Full Piece', hook: 'Main narrative arc', t0: 0, t1: +totalDur.toFixed(1), energy: 'Dynamic build and clean resolve' });
}

const enTimeline = segRows
  .map((r) => `- ${fmtMinSec(r.t0)}–${fmtMinSec(r.t1)} (${r.id}): ${r.energy} — ${r.title}`)
  .join('\n');

const pauseSummary = speechPauses.slice(0, 10)
  .map((p) => `- \`${fmtMinSec(p.start)}\` (${p.start}s–${p.end}s, 气口 ${p.dur}s)：可放开轻打击乐/拨弦过渡回气`)
  .join('\n') || '- 全片口播紧凑，建议整体维持柔和律动，由侧链自动闪避控制人声清晰度。';

const mdOut = `# 定制 BGM 导演提示词（${slug}）

> 由 \`gen_bgm_prompt.mjs\` 在成片锁画后基于真实时间轴自动生成。
> 拿到 AI 生成配乐后，保存为 \`01_input/bgm.wav\` 并执行一键侧链终混：
> \`node scripts/assemble.mjs --project "${proj}" --bgm "${path.join(proj, '01_input', 'bgm.wav')}" --bgm-duck-db -14\`

---

## 一、全局音乐规格（Global Spec）

| 参数 | 锁定规格 |
| :--- | :--- |
| **精确总时长** | **${fmtMinSec(totalDur)}**（\`${totalDur.toFixed(2)}s\`，请生成略长 3–5 秒以便自然淡出裁剪） |
| **建议速度（BPM）** | \`${flags.bpm} BPM\`（与爆发-停顿剪辑节拍对齐） |
| **建议调性** | \`${flags.key}\` |
| **情绪气质** | ${flags.mood} |
| **核心配器** | 干净拨弦 / 温暖马林巴 / 克制木质打击乐 / 软合成器脉冲低音 / 轻爵士或极简电子底鼓 |
| **绝对禁止项** | ❌ **禁止任何歌词、人声哼唱/吟唱**；❌ **禁止刺耳高频（2k–4kHz 必须留空让人声清晰穿透）**；❌ 禁止突发爆音失真 |

---

## 二、逐段情绪与能量时间轴

| 分段 | 时段 | 能量弧线 | 叙事看点 |
| :--- | :---: | :--- | :--- |
${segRows.map((r) => `| \`${r.id}\` | \`${fmtMinSec(r.t0)} – ${fmtMinSec(r.t1)}\` | ${r.energy} | ${r.hook} |`).join('\n')}

### 显式气口与侧链抬升窗（检测自 \`words.json\`）
${pauseSummary}

---

## 三、一键复制英文 Prompt（适配 Suno / Udio / Gemini Music）

\`\`\`text
Instrumental background music for a modern explainer video, NO vocals, NO singing, NO humming, NO choir.
Exact target duration: ${fmtMinSec(totalDur)} (${totalDur.toFixed(0)} seconds).
Tempo: ${flags.bpm} BPM. Key: ${flags.key}.
Mood & Texture: ${flags.mood}. Clean warm marimba, muted pizzicato strings, soft brushed percussion, subtle analog bass pulse, tactile acoustic clicks.
Mix hygiene: carved mid-high range (2kHz-4kHz kept spacious and clean so narration voice cuts through effortlessly), crisp transient rhythm without harsh cymbals.
Dynamic arc:
${enTimeline}
Clean resolved ending at ${fmtMinSec(totalDur)} with a gentle 1.5s warm tail.
\`\`\`
`;

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, mdOut, 'utf8');
console.log(`✅ 定制 BGM 导演提示词已生成 (${fmtMinSec(totalDur)} / ${segRows.length} 段): ${outPath}`);
