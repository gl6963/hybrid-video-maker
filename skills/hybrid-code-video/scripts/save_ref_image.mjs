#!/usr/bin/env node
// save_ref_image.mjs — Step 2A 轨道 B 商业参考图本地落盘 + 色卡拼板 + 可动性筛图清单生成器
//
// 用法:
//   node save_ref_image.mjs --out <project>/02_design/refs \
//     --item "ref01|Oddfellows Replit|https://...|MG 2.5D 模块化立方体" \
//     --item "ref02|Ordinary Folk|C:/path/to/local.png|暖纸高对比排版"
//
// 输出:
//   - <out>/<id>.<ext>（校验真实图片魔数，拒绝将 HTML 404/登录页改后缀冒充图片）
//   - <out>/refs_board.png（自动拼接可视化选型板，供 read_file 亲眼核查与 Artifact 展示）
//   - <out>/movability_checklist.md（强制填写：借鉴项 / 不借鉴项 / 可拆件实现依据 / 淘汰判定）
//   - <out>/refs_manifest.json（供 ledger.mjs 追溯哈希与来源）

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

function parseArgs(argv) {
  const f = { items: [] };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--item' && argv[i + 1]) {
      f.items.push(argv[++i]);
    } else if (a.startsWith('--') && argv[i + 1] && !argv[i + 1].startsWith('--')) {
      f[a.slice(2)] = argv[++i];
    } else if (a.startsWith('--')) {
      f[a.slice(2)] = true;
    }
  }
  return f;
}

function detectImageType(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  if (buf.subarray(0, 3).toString('ascii') === 'GIF') return 'gif';
  return null;
}

function probeDimensions(filePath) {
  const r = spawnSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height', '-of', 'json', filePath
  ], { encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) return { width: null, height: null };
  try {
    const s = JSON.parse(r.stdout)?.streams?.[0];
    return { width: s?.width || null, height: s?.height || null };
  } catch {
    return { width: null, height: null };
  }
}

async function fetchOrCopy(source) {
  if (/^https?:\/\//i.test(source)) {
    const res = await fetch(source, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) HybridCodeVideo/2.0' },
      redirect: 'follow',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} (${res.statusText})`);
    const ab = await res.arrayBuffer();
    return Buffer.from(ab);
  }
  if (!fs.existsSync(source)) throw new Error(`本地文件不存在: ${source}`);
  return fs.readFileSync(source);
}

function buildContactBoard(savedItems, boardPath) {
  const valid = savedItems.filter((it) => it.status === 'saved' && fs.existsSync(it.localPath));
  if (!valid.length) return false;
  const cols = Math.min(3, valid.length);
  const rows = Math.ceil(valid.length / cols);
  const cellW = 640;
  const cellH = 360;
  const inputs = [];
  const filters = [];
  valid.forEach((it, idx) => {
    inputs.push('-i', it.localPath);
    filters.push(`[${idx}:v]scale=${cellW}:${cellH}:force_original_aspect_ratio=decrease,pad=${cellW}:${cellH}:(ow-iw)/2:(oh-ih)/2:color=#141518,setsar=1[v${idx}]`);
  });
  const totalSlots = cols * rows;
  for (let idx = valid.length; idx < totalSlots; idx++) {
    filters.push(`color=c=#141518:s=${cellW}x${cellH}:d=1[v${idx}]`);
  }
  const stackInputs = Array.from({ length: totalSlots }, (_, i) => `[v${i}]`).join('');
  const layoutParts = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      layoutParts.push(`${c * cellW}_${r * cellH}`);
    }
  }
  if (totalSlots === 1) {
    filters.push(`[v0]copy[out]`);
  } else {
    filters.push(`${stackInputs}xstack=inputs=${totalSlots}:layout=${layoutParts.join('|')}[out]`);
  }
  const r = spawnSync('ffmpeg', [
    '-nostdin', '-hide_banner', '-y',
    ...inputs,
    '-filter_complex', filters.join(';'),
    '-map', '[out]', '-frames:v', '1', boardPath
  ], { encoding: 'utf8', windowsHide: true });
  return r.status === 0 && fs.existsSync(boardPath);
}

async function main() {
  const flags = parseArgs(process.argv);
  if (!flags.out || !flags.items.length) {
    console.error('用法: node save_ref_image.mjs --out <refs_dir> --item "id|title|url_or_path|note" [--item ...]');
    process.exit(1);
  }
  const outDir = path.resolve(flags.out);
  fs.mkdirSync(outDir, { recursive: true });

  const results = [];
  for (let i = 0; i < flags.items.length; i++) {
    const parts = flags.items[i].split('|').map((s) => s.trim());
    const id = (parts[0] || `ref_${String(i + 1).padStart(2, '0')}`).replace(/[^a-zA-Z0-9_-]/g, '_');
    const title = parts[1] || id;
    const source = parts[2] || '';
    const note = parts[3] || '';
    if (!source) {
      results.push({ id, title, source, note, status: 'failed', error: '缺少 URL 或本地路径' });
      continue;
    }
    try {
      const buf = await fetchOrCopy(source);
      const ext = detectImageType(buf);
      if (!ext) {
        const preview = buf.subarray(0, 80).toString('utf8').replace(/\s+/g, ' ');
        throw new Error(`非有效图像文件（可能是 HTML 错误页或登录拦截）: ${preview.slice(0, 50)}`);
      }
      const localPath = path.join(outDir, `${id}.${ext}`);
      fs.writeFileSync(localPath, buf);
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
      const dims = probeDimensions(localPath);
      results.push({
        id, title, source, note, status: 'saved',
        localPath, ext, bytes: buf.length, sha256,
        width: dims.width, height: dims.height,
        inspectedByAgent: false,
      });
      console.log(`✅ [${id}] 已落盘: ${path.basename(localPath)} (${dims.width || '?'}x${dims.height || '?'}, ${(buf.length / 1024).toFixed(1)} KB)`);
    } catch (err) {
      results.push({ id, title, source, note, status: 'failed', error: String(err.message || err) });
      console.error(`❌ [${id}] 获取失败: ${err.message || err}`);
    }
  }

  const boardPath = path.join(outDir, 'refs_board.png');
  const boardBuilt = buildContactBoard(results, boardPath);

  const manifest = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    boardPath: boardBuilt ? boardPath : null,
    items: results,
    notice: '下载成功不等于已看图；Agent 必须使用 read_file 实际打开图像核对构图、清晰度与可拆件可动性。',
  };
  fs.writeFileSync(path.join(outDir, 'refs_manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  const mdLines = [
    '# 商业参考图可动性与可拆件筛查表（Step 2A · 轨道 B）',
    '',
    '> 铁律：纯静态好看但拆不动的复杂手绘插画必须淘汰；只保留可分层、可独立驱动部件的真实 MG / 混编参考。',
    '',
    '| 编号 | 名称与来源 | 本地文件与尺寸 | 借鉴项（配色/构图/材质/层次） | 不借鉴项 | 可拆件实现依据（SVG/Canvas/Three/AIGC） | 筛选结论 |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :---: |',
  ];
  for (const r of results) {
    if (r.status === 'saved') {
      mdLines.push(`| \`${r.id}\` | ${r.title}<br>${r.source} | \`${path.basename(r.localPath)}\` (${r.width || '?'}×${r.height || '?'}) | ${r.note || '待看图填写'} | 待看图填写 | 待拆解（列出可独立运动部件） | ⏳ 待核查 |`);
    } else {
      mdLines.push(`| \`${r.id}\` | ${r.title}<br>${r.source} | ❌ 失败: ${r.error} | — | — | — | ❌ 缺证 |`);
    }
  }
  fs.writeFileSync(path.join(outDir, 'movability_checklist.md'), mdLines.join('\n') + '\n', 'utf8');

  const okCount = results.filter((r) => r.status === 'saved').length;
  console.log(`\n📦 汇总: 成功 ${okCount}/${results.length} 张 | 拼板: ${boardBuilt ? boardPath : '未生成'} | 清单: ${path.join(outDir, 'movability_checklist.md')}`);
  process.exit(okCount > 0 ? 0 : 2);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
