#!/usr/bin/env node
// fetch_ref_video.mjs — 按需下载用户拍板选中的参考原片 MP4 + 风格规范（STYLE.md/Prompt），
// 并自动调用内置 runtime/inspect.mjs 完成物理拆解（sheet 24格接触表 + grid 切镜节拍与转场条 + heat 运动面积热力图）。
//
// 用法:
//   node fetch_ref_video.mjs --ids "lemo:visual-investigation,mg15:02-line-art" --out <project>/02_design/ref_analysis
//                            [--id <single_id>] [--catalog <path>] [--hd] [--skip-strips]

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CATALOG_PATH, syncCatalog } from './sync_catalog.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INSPECT_SCRIPT = path.join(__dirname, 'runtime', 'inspect.mjs');

function parseArgs(argv) {
  const f = { hd: false, 'skip-strips': false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--') && argv[i + 1] && !argv[i + 1].startsWith('--')) {
      f[a.slice(2)] = argv[i + 1];
      i++;
    } else if (a.startsWith('--')) {
      f[a.slice(2)] = true;
    }
  }
  return f;
}

function die(msg) {
  console.error(`[ERROR] ${msg}`);
  process.exit(1);
}

async function downloadBinary(url, destPath, timeoutMs = 90000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ac.signal,
      redirect: 'follow',
      headers: { 'User-Agent': 'hybrid-video-maker/1.2.0' },
    });
    if (!res.ok) return { ok: false, status: res.status };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 4096) return { ok: false, status: res.status, reason: 'too small' };
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, buf);
    return { ok: true, bytes: buf.length };
  } catch (e) {
    return { ok: false, reason: e.message };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextSafe(url, timeoutMs = 20000) {
  if (!url) return '';
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ac.signal, redirect: 'follow', headers: { 'User-Agent': 'hybrid-video-maker/1.2.0' } });
    if (!res.ok) return '';
    return await res.text();
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

const flags = parseArgs(process.argv);
const rawIds = flags.ids || flags.id;
if (!rawIds) {
  die('用法: node fetch_ref_video.mjs --ids "lemo:archive-lighttable,mg15:02-line-art" --out <project>/02_design/ref_analysis');
}
const ids = String(rawIds).split(',').map((s) => s.trim()).filter(Boolean);
const catalogPath = path.resolve(flags.catalog || DEFAULT_CATALOG_PATH);
const outRoot = path.resolve(flags.out || path.join(process.cwd(), '02_design', 'ref_analysis'));

let catalog;
if (!fs.existsSync(catalogPath)) {
  catalog = await syncCatalog({ outPath: catalogPath });
} else {
  catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8').replace(/^\uFEFF/, ''));
}

const byId = new Map(catalog.entries.map((e) => [e.id.toLowerCase(), e]));
const bySlug = new Map(catalog.entries.map((e) => [e.slug.toLowerCase(), e]));

const results = [];

for (const rawId of ids) {
  const key = rawId.toLowerCase();
  const entry = byId.get(key) || bySlug.get(key);
  if (!entry) {
    console.error(`[WARN] 未在本地索引库找到风格 ID: ${rawId}（可用 sync_catalog.mjs 刷新或检查拼写）`);
    continue;
  }

  const safeDirName = entry.id.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const dir = path.join(outRoot, safeDirName);
  fs.mkdirSync(dir, { recursive: true });

  console.log(`\n=== Fetching & Deconstructing Reference: ${entry.id} (${entry.title_cn || entry.title}) ===`);

  // 1. Download spec (STYLE.md or prompts/*.md) or write inline prompt
  const specText = (await fetchTextSafe(entry.spec_url)) || entry.prompt || '';
  const specPath = path.join(dir, 'reference_spec.md');
  const specHeader = [
    `# Reference Spec — ${entry.id}`,
    `- **Title**: ${entry.title_cn ? `${entry.title_cn} (${entry.title})` : entry.title}`,
    `- **Source**: ${entry.source} | **Category**: ${entry.category} | **Render Tier**: ${entry.render_tier}`,
    `- **Web URL**: ${entry.web_url || 'N/A'}`,
    `- **Video URL**: ${entry.video_url}`,
    `- **Spec URL**: ${entry.spec_url || 'inline'}`,
    ``,
    `---`,
    ``,
    specText || '*(No external spec text available; rely on deconstructed video frames & motion heatmap.)*',
  ].join('\n');
  fs.writeFileSync(specPath, specHeader + '\n', 'utf8');
  console.log(`  [SPEC] saved (${specText.length} chars) -> ${specPath}`);

  // 2. Download MP4 (prefer HD if --hd and alt_video_url exists, else primary video_url with fallback)
  const mp4Path = path.join(dir, 'reference.mp4');
  const urlOrder = flags.hd && entry.alt_video_url
    ? [entry.alt_video_url, entry.video_url]
    : [entry.video_url, entry.alt_video_url].filter(Boolean);

  let downloaded = false;
  let usedUrl = '';
  for (const u of urlOrder) {
    console.log(`  [DL] ${u}`);
    const r = await downloadBinary(u, mp4Path, 90000);
    if (r.ok) {
      downloaded = true;
      usedUrl = u;
      console.log(`  [OK] downloaded ${(r.bytes / 1024 / 1024).toFixed(2)} MB -> ${mp4Path}`);
      break;
    } else {
      console.warn(`  [RETRY] failed (${r.status || r.reason})`);
    }
  }

  if (!downloaded) {
    console.error(`  [ERROR] 无法下载参考原片: ${entry.id}`);
    results.push({ id: entry.id, ok: false, specPath });
    continue;
  }

  // 3. Run bundled runtime/inspect.mjs: sheet + grid (+strips) + heat
  const outPrefix = path.join(dir, 'ref');
  const runInspect = (args, label) => {
    const r = spawnSync(process.execPath, [INSPECT_SCRIPT, ...args], { encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
    if (r.status !== 0) {
      console.warn(`  [WARN] inspect ${label} exited ${r.status}: ${(r.stderr || r.stdout || '').trim().slice(-200)}`);
    }
    return (r.stdout || '').trim();
  };

  console.log('  [DECONSTRUCT] running inspect.mjs sheet / grid / heat ...');
  const sheetOut = runInspect(['sheet', mp4Path, '--cells', '24', '--width', '320', '--out', outPrefix], 'sheet');
  const gridArgs = ['grid', mp4Path, '--out', outPrefix];
  if (!flags['skip-strips']) gridArgs.push('--strips');
  const gridOut = runInspect(gridArgs, 'grid');
  const heatOut = runInspect(['heat', mp4Path, '--out', outPrefix], 'heat');

  const gridJsonPath = `${outPrefix}-grid.json`;
  const gridData = fs.existsSync(gridJsonPath) ? JSON.parse(fs.readFileSync(gridJsonPath, 'utf8')) : null;

  const summary = {
    id: entry.id,
    title: entry.title_cn ? `${entry.title_cn} (${entry.title})` : entry.title,
    source: entry.source,
    render_tier: entry.render_tier,
    video_url: usedUrl,
    mp4: mp4Path,
    spec: specPath,
    sheet_png: `${outPrefix}-sheet.png`,
    heat_png: `${outPrefix}-heat.png`,
    grid_json: fs.existsSync(gridJsonPath) ? gridJsonPath : null,
    grid_metrics: gridData,
    sheet_log: sheetOut,
    grid_log: gridOut,
    heat_log: heatOut,
  };

  fs.writeFileSync(path.join(dir, 'deconstruct_summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');

  const md = [
    `# 参考原片物理拆解报告 — ${entry.id}`,
    ``,
    `- **风格名**：${summary.title}（\`${entry.source}\` / \`${entry.render_tier}\`）`,
    `- **参考原片**：\`${mp4Path}\``,
    `- **24 格过程接触表**：\`${summary.sheet_png}\`（用 \`read_file\` 读构图、色板、字级与器物细节）`,
    `- **运动面积热力图**：\`${summary.heat_png}\`（灰底+红动区，直接量化每段运动预算）`,
    `- **原风格规范/提示词**：\`${specPath}\``,
    ``,
    `## 切镜/转场节拍网格（inspect.mjs grid）`,
    '```text',
    gridOut || '(none)',
    '```',
    ``,
    `## 运动预算分布（inspect.mjs heat）`,
    '```text',
    heatOut || '(none)',
    '```',
  ].join('\n');
  fs.writeFileSync(path.join(dir, 'deconstruct_summary.md'), md + '\n', 'utf8');
  console.log(`  [DONE] deconstruct_summary.md + ref-sheet.png + ref-heat.png ready in ${dir}`);
  results.push({ id: entry.id, ok: true, dir, summary });
}

if (!results.some((r) => r.ok)) {
  die('未能成功拆解任何参考原片');
}
console.log(`\n[ALL DONE] 成功拆解 ${results.filter((r) => r.ok).length}/${ids.length} 部参考原片 -> ${outRoot}`);
