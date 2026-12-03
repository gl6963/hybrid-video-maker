#!/usr/bin/env node
// list_local_refs.mjs — Step 2A 本地素材库与历史过审样片扫描器（零外部依赖）
// 用法: node list_local_refs.mjs [--workspace <dir>] [--json]

import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const f = { workspace: process.cwd(), json: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') f.json = true;
    else if (a.startsWith('--') && argv[i + 1]) {
      f[a.slice(2)] = argv[i + 1];
      i++;
    }
  }
  return f;
}

const flags = parseArgs(process.argv);
const root = path.resolve(flags.workspace);
const readUtf8 = (p) => fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');

const result = {
  workspace: root,
  vault_reference_sets: [],
  vault_imported_files: [],
  historical_projects: [],
};

// 1. 扫描 vault/references/reference_sets.json
const refSetsPath = path.join(root, 'vault', 'references', 'reference_sets.json');
if (fs.existsSync(refSetsPath)) {
  try {
    const arr = JSON.parse(readUtf8(refSetsPath));
    if (Array.isArray(arr)) {
      for (const item of arr) {
        result.vault_reference_sets.push({
          ref_id: item.ref_id || 'UNKNOWN',
          name: item.name || '',
          source_type: item.source_type || '',
          video_form: item.video_form || '',
          summary: item.summary || '',
          engines: item.recommended_engines || [],
        });
      }
    }
  } catch (e) {
    result.vault_reference_sets.push({ error: `解析 reference_sets.json 失败: ${e.message}` });
  }
}

// 2. 扫描 vault/references/imported/ 下的真实参考媒体或脱敏 JSON
const importedDir = path.join(root, 'vault', 'references', 'imported');
if (fs.existsSync(importedDir)) {
  for (const name of fs.readdirSync(importedDir)) {
    if (name.startsWith('.')) continue;
    const full = path.join(importedDir, name);
    const st = fs.statSync(full);
    result.vault_imported_files.push({
      name,
      type: st.isDirectory() ? 'dir' : 'file',
      size_kb: st.isDirectory() ? null : Math.round(st.size / 1024),
      path: full,
    });
  }
}

// 3. 扫描工作区一级子目录中已落盘的 DESIGN.md（历史已验证项目样片）
const skipDirs = new Set(['.agents', '.git', 'node_modules', 'vault', 'studio_server']);
for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
  if (!entry.isDirectory() || skipDirs.has(entry.name) || entry.name.startsWith('.')) continue;
  const projDir = path.join(root, entry.name);
  const designCandidates = [
    path.join(projDir, '00_control', 'DESIGN.md'),
    path.join(projDir, 'DESIGN.md'),
  ];
  const designFile = designCandidates.find((p) => fs.existsSync(p));
  if (!designFile) continue;

  const md = readUtf8(designFile).replace(/\r\n/g, '\n');
  const refLine = (md.match(/视觉对标来源[：:*\s]+([^\n]+)/) || [])[1] || '';
  const signalLine = (md.match(/继承的[^：\n]*[：:*\s]+([^\n]+)/) || [])[1] || '';
  const bgLine = (md.match(/bg\s*=\s*`?(#[0-9a-fA-F]{3,8})/) || [])[1] || '';
  const outDir = path.join(projDir, 'out');
  const mp4s = fs.existsSync(outDir)
    ? fs.readdirSync(outDir).filter((f) => f.toLowerCase().endsWith('.mp4'))
    : [];

  result.historical_projects.push({
    project: entry.name,
    design_path: designFile,
    benchmark_source: refLine.trim(),
    signals: signalLine.trim(),
    bg_color: bgLine,
    rendered_mp4s: mp4s,
  });
}

if (flags.json) {
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

console.log(`\n=== 本地视觉对标资产扫描 (${root}) ===\n`);

console.log(`1. Vault 参考集 (${result.vault_reference_sets.length} 项):`);
if (!result.vault_reference_sets.length) console.log('   (暂无)');
for (const r of result.vault_reference_sets) {
  if (r.error) console.log(`   - [ERR] ${r.error}`);
  else console.log(`   - [${r.ref_id}] ${r.name} (${r.video_form})\n     摘要: ${r.summary}`);
}

console.log(`\n2. Vault 已导入参考文件 (${result.vault_imported_files.length} 项):`);
if (!result.vault_imported_files.length) console.log('   (暂无)');
for (const f of result.vault_imported_files) {
  console.log(`   - ${f.name} (${f.type}${f.size_kb != null ? `, ${f.size_kb} KB` : ''})`);
}

console.log(`\n3. 工作区历史项目 DESIGN 基线 (${result.historical_projects.length} 项):`);
if (!result.historical_projects.length) console.log('   (暂无)');
for (const p of result.historical_projects) {
  console.log(`   - 项目: ${p.project}${p.bg_color ? ` | 底色 ${p.bg_color}` : ''}${p.rendered_mp4s.length ? ` | 成片: ${p.rendered_mp4s.join(', ')}` : ''}`);
  if (p.benchmark_source) console.log(`     对标: ${p.benchmark_source}`);
  if (p.signals) console.log(`     基因: ${p.signals}`);
}
console.log('');
