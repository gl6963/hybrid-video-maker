#!/usr/bin/env node
// snap_galleries.mjs — Step 2A 在线活样片画廊 15 秒硬超时快拍与总览拼板脚本
// 用法:
//   node snap_galleries.mjs --out <dir> [--timeout 15000] [--only WEB_01,WEB_02,WEB_03] [--urls https://...,https://...]

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DEFAULT_GALLERIES = [
  { id: 'WEB_01_skillry', code: 'WEB_01', url: 'https://skillry.dev/ai-videos/opus-5-5#videos', note: '多题材代码动画与产品发布样片' },
  { id: 'WEB_02_lemo_opuscar', code: 'WEB_02', url: 'https://lemomo-ai.github.io/lemo-opuscar/', note: '高密度动态信息图与电影感运镜' },
  { id: 'WEB_03_mg_styles_15', code: 'WEB_03', url: 'https://vincentwei1021.github.io/mg-styles-15/', note: '15 种 MG 平面/编辑部/微距几何风格图鉴' },
];

function parseArgs(argv) {
  const f = { timeout: 15000 };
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

function findWebScreenshotScript() {
  const candidates = [
    path.resolve(__dirname, '..', '..', 'web-screenshot', 'web_screenshot.py'),
    path.resolve(process.cwd(), '.agents', 'skills', 'web-screenshot', 'web_screenshot.py'),
    path.join(os.homedir(), '.agents', 'skills', 'web-screenshot', 'web_screenshot.py'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function findLatestPng(dir) {
  if (!fs.existsSync(dir)) return null;
  const pngs = [];
  const walk = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile() && ent.name.toLowerCase().endsWith('.png')) {
        pngs.push({ full, mtime: fs.statSync(full).mtimeMs });
      }
    }
  };
  walk(dir);
  pngs.sort((a, b) => b.mtime - a.mtime);
  return pngs[0]?.full || null;
}

const flags = parseArgs(process.argv);
const outDir = path.resolve(flags.out || path.join(process.cwd(), 'qa', 'galleries'));
const timeoutMs = Math.max(5000, Number(flags.timeout) || 15000);
const pyBin = flags.python || 'python';
const wsScript = flags['ws-script'] || findWebScreenshotScript();

if (!wsScript) {
  console.error('[ERROR] 未找到 web_screenshot.py（请确认已安装 web-screenshot 技能）');
  process.exit(1);
}

let targets = [];
if (flags.urls) {
  targets = String(flags.urls)
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean)
    .map((url, idx) => ({ id: `CUSTOM_${String(idx + 1).padStart(2, '0')}`, code: `C${idx + 1}`, url, note: 'custom' }));
} else {
  targets = DEFAULT_GALLERIES;
  if (flags.only) {
    const allow = new Set(String(flags.only).split(',').map((s) => s.trim().toUpperCase()));
    targets = targets.filter((g) => allow.has(g.code) || allow.has(g.id.toUpperCase()));
  }
}

if (!targets.length) {
  console.error('[ERROR] 未匹配到任何目标画廊 URL');
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });
console.log(`[snap_galleries] targets=${targets.length} | timeout=${timeoutMs}ms | out=${outDir}`);

const results = [];
const capturedPngs = [];

for (const g of targets) {
  const subDir = path.join(outDir, `_raw_${g.id}`);
  fs.rmSync(subDir, { recursive: true, force: true });
  fs.mkdirSync(subDir, { recursive: true });

  const t0 = Date.now();
  const proc = spawnSync(
    pyBin,
    [wsScript, '--url', g.url, '--devices', 'full_hd', '--timeout', String(timeoutMs), '--output', subDir],
    {
      encoding: 'utf8',
      timeout: timeoutMs + 14000,
      windowsHide: true,
    }
  );
  const elapsedSec = +((Date.now() - t0) / 1000).toFixed(2);
  const foundPng = findLatestPng(subDir);

  if (foundPng && fs.statSync(foundPng).size > 2048) {
    const cleanPng = path.join(outDir, `${g.id}.png`);
    fs.copyFileSync(foundPng, cleanPng);
    capturedPngs.push({ id: g.id, png: cleanPng });
    results.push({ id: g.id, code: g.code, url: g.url, status: 'OK', elapsed_sec: elapsedSec, file: cleanPng });
    console.log(`  [OK]   ${g.id} (${elapsedSec}s) -> ${path.basename(cleanPng)}`);
  } else {
    const reason = proc.error?.code === 'ETIMEDOUT' ? 'HARD_TIMEOUT' : `FAILED(rc=${proc.status})`;
    results.push({
      id: g.id,
      code: g.code,
      url: g.url,
      status: reason,
      elapsed_sec: elapsedSec,
      stderr_tail: String(proc.stderr || proc.stdout || '').trim().split('\n').slice(-2).join(' | '),
    });
    console.log(`  [SKIP] ${g.id} (${elapsedSec}s) -> ${reason}`);
  }
  fs.rmSync(subDir, { recursive: true, force: true });
}

let boardPath = null;
if (capturedPngs.length > 0) {
  boardPath = path.join(outDir, 'galleries_board.png');
  const cols = capturedPngs.length === 1 ? 1 : capturedPngs.length === 2 ? 2 : 3;
  const rows = Math.ceil(capturedPngs.length / cols);
  const ffArgs = ['-nostdin', '-hide_banner', '-y'];
  for (const item of capturedPngs) ffArgs.push('-i', item.png);
  const scaleChains = capturedPngs.map(
    (_, idx) => `[${idx}:v]scale=960:540:force_original_aspect_ratio=decrease,pad=960:540:(ow-iw)/2:(oh-ih)/2:color=0x111317[v${idx}]`
  );
  const concatIn = capturedPngs.map((_, idx) => `[v${idx}]`).join('');
  const fc = `${scaleChains.join(';')};${concatIn}concat=n=${capturedPngs.length}:v=1:a=0,tile=${cols}x${rows}:padding=14:margin=14:color=0x0b0d10[out]`;
  ffArgs.push('-filter_complex', fc, '-map', '[out]', '-frames:v', '1', boardPath);
  const r = spawnSync('ffmpeg', ffArgs, { encoding: 'utf8', windowsHide: true });
  if (r.status === 0 && fs.existsSync(boardPath)) {
    console.log(`[OK] galleries_board.png (${capturedPngs.length}/${targets.length} sites, ${cols}x${rows}) -> ${boardPath}`);
  } else {
    console.error('[WARN] ffmpeg 拼接 galleries_board.png 失败:', (r.stderr || '').slice(-300));
    boardPath = null;
  }
}

const manifestPath = path.join(outDir, 'galleries_manifest.json');
fs.writeFileSync(
  manifestPath,
  JSON.stringify({ captured: capturedPngs.length, total: targets.length, board: boardPath, results }, null, 2) + '\n',
  'utf8'
);

if (capturedPngs.length === 0) {
  console.error('[ERROR] 所有在线画廊均抓取失败或超时，请改用本地参考库 list_local_refs.mjs');
  process.exit(1);
}
process.exit(0);
