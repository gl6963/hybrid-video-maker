#!/usr/bin/env node
// register_benchmark.mjs (V2.0) — 将已获人工 1× 认可的高质量片段沉淀进对标片库 benchmarks/INDEX.json
// 并同步写入 stillness-profiles.json，实现“每做好一片，技能审美下限永久抬高一格”的正向飞轮。
//
// 用法:
//   node register_benchmark.mjs --id my-ep01-seg01 --title "标题" --stillness <stillness.json> \
//     --borrow "0.3s爆发+0.7s停稳;3帧滞后反馈" --do-not-borrow "原片配色;原片题材" [--fps 60] [--resolution 1920x1080]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(__dirname, '..');
const INDEX_PATH = path.join(SKILL_ROOT, 'benchmarks', 'INDEX.json');
const PROFILES_PATH = path.join(__dirname, 'runtime', 'stillness-profiles.json');

function parseArgs(argv) {
  const f = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--') && argv[i + 1] && !argv[i + 1].startsWith('--')) f[a.slice(2)] = argv[++i];
    else if (a.startsWith('--')) f[a.slice(2)] = true;
  }
  return f;
}

const flags = parseArgs(process.argv);
if (!flags.id || !flags.title || !flags.borrow) {
  console.error('用法: node register_benchmark.mjs --id <id> --title "<标题>" --borrow "<项1;项2>" [--do-not-borrow "<项1;项2>"] [--stillness <stillness.json>] [--fps 60] [--resolution 1920x1080]');
  process.exit(1);
}

const splitList = (s) => String(s || '').split(/[;；]/).map((x) => x.trim()).filter(Boolean);

let st = null;
if (flags.stillness) {
  const sp = path.resolve(flags.stillness);
  if (!fs.existsSync(sp)) { console.error(`❌ stillness.json 不存在: ${sp}`); process.exit(1); }
  st = JSON.parse(fs.readFileSync(sp, 'utf8'));
}

const index = fs.existsSync(INDEX_PATH)
  ? JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'))
  : { schemaVersion: 2, description: '结构化对标片库', benchmarks: [] };

const entry = {
  id: flags.id,
  title: flags.title,
  fps: Number(flags.fps) || 60,
  resolution: flags.resolution || '1920x1080',
  rangeSec: [0, st?.duration ? +Number(st.duration).toFixed(2) : 30],
  stillnessProfileId: st ? flags.id : null,
  metrics: st ? {
    stillRatio: st.measured?.ratio ?? null,
    longestStillSec: st.measured?.longestSec ?? null,
    compositionHoldShare: st.measured?.composition?.holdShare ?? null,
    longestCompHoldSec: st.measured?.composition?.longestHoldSec ?? null,
    hardCuts: st.measured?.cuts?.length ?? 0,
  } : null,
  borrow: splitList(flags.borrow),
  doNotBorrow: splitList(flags['do-not-borrow'] || '原片具体配色;原片具体题材与台词'),
  registeredAt: new Date().toISOString(),
};

index.benchmarks = (index.benchmarks || []).filter((b) => b.id !== flags.id);
index.benchmarks.unshift(entry);
index.updatedAt = new Date().toISOString().slice(0, 10);
fs.mkdirSync(path.dirname(INDEX_PATH), { recursive: true });
fs.writeFileSync(INDEX_PATH, JSON.stringify(index, null, 2) + '\n', 'utf8');

if (st && Array.isArray(st.area) && fs.existsSync(PROFILES_PATH)) {
  const prof = JSON.parse(fs.readFileSync(PROFILES_PATH, 'utf8'));
  prof.profiles = (prof.profiles || []).filter((p) => p.id !== flags.id);
  prof.profiles.unshift({
    id: flags.id,
    title: flags.title,
    note: entry.borrow.join('；'),
    fps: 30,
    durationSec: st.duration,
    stats: { ratio: st.measured?.ratio, longestSec: st.measured?.longestSec },
    area: st.area.slice(0, 900),
    composition: st.measured?.composition || { holdShare: 0, longestHoldSec: 0, holds: [] },
  });
  fs.writeFileSync(PROFILES_PATH, JSON.stringify(prof));
}

console.log(`✅ 已沉淀对标案例 '${flags.id}' -> ${INDEX_PATH}${st ? '（并同步写入 stillness-profiles.json）' : ''}`);
