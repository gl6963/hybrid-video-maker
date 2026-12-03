#!/usr/bin/env node
// ledger.mjs — 轻量级 SHA-256 段落级哈希账本与分批放行硬门禁
// 吸收自 Table-VideoSOP (state-contract.md & 03_目录与并行协作.md)，去除繁琐手工请求外壳，保留核心防偷跑级联作废能力。

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const readUtf8 = (p) => fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
const sha256Text = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 16);
const sha256File = (p) => {
  if (!fs.existsSync(p)) return null;
  const buf = fs.readFileSync(p);
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
};

function parseArgs(argv) {
  const pos = [];
  const flags = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const nxt = argv[i + 1];
      if (nxt && !nxt.startsWith('--')) { flags[k] = nxt; i++; }
      else flags[k] = true;
    } else pos.push(a);
  }
  return { cmd: pos[0], project: pos[1] || flags.project, flags };
}

function parseStoryboardSegments(mdPath) {
  if (!fs.existsSync(mdPath)) return { fullHash: null, headerHash: null, segments: {} };
  const raw = readUtf8(mdPath).replace(/\r\n/g, '\n');
  const fullHash = sha256Text(raw);
  const re = /^##\s+(seg_\d+)\b[^\n]*$/gm;
  const matches = [...raw.matchAll(re)];
  if (!matches.length) return { fullHash, headerHash: fullHash, segments: {} };

  const headerHash = sha256Text(raw.slice(0, matches[0].index).trim());
  const segments = {};
  for (let i = 0; i < matches.length; i++) {
    const id = matches[i][1];
    const start = matches[i].index;
    const end = i + 1 < matches.length ? matches[i + 1].index : raw.length;
    const body = raw.slice(start, end).trim();
    const riskMatch = body.match(/risk:\s*(true|false)/i);
    segments[id] = {
      sectionHash: sha256Text(body),
      risk: riskMatch ? riskMatch[1].toLowerCase() === 'true' : false,
    };
  }
  return { fullHash, headerHash, segments };
}

function ledgerPath(proj) {
  return path.join(proj, '00_control', 'ledger.json');
}

function loadLedger(proj) {
  const lp = ledgerPath(proj);
  if (!fs.existsSync(lp)) throw new Error(`未找到账本 ${lp}，请先运行 init`);
  return JSON.parse(readUtf8(lp));
}

function saveLedger(proj, data) {
  const lp = ledgerPath(proj);
  fs.mkdirSync(path.dirname(lp), { recursive: true });
  data.updatedAt = new Date().toISOString();
  fs.writeFileSync(lp, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function syncProject(proj, state) {
  const designFile = path.join(proj, '00_control', 'DESIGN.md');
  const wordsFile = path.join(proj, '01_input', 'words.json');
  const voiceWav = path.join(proj, '01_input', 'voice.wav');
  const roughMp4 = path.join(proj, '01_input', 'rough.mp4');
  const sbFile = path.join(proj, '02_design', 'storyboard.md');

  const designHash = sha256File(designFile);
  const wordsHash = sha256File(wordsFile);
  const mediaHash = sha256File(voiceWav) || sha256File(roughMp4);
  const sb = parseStoryboardSegments(sbFile);

  state.hashes = { designHash, wordsHash, mediaHash, storyboardFullHash: sb.fullHash, storyboardHeaderHash: sb.headerHash };
  state.segments = state.segments || {};

  // Check global approvals validity
  if (state.approvals?.design && state.approvals.design.boundHash !== designHash) {
    state.approvals.design.stale = true;
  }
  if (state.approvals?.storyboard) {
    const secMap = state.approvals.storyboard.approvedSections || {};
    const dirtySecs = Object.entries(sb.segments)
      .filter(([id, info]) => secMap[id] !== info.sectionHash)
      .map(([id]) => id);
    state.approvals.storyboard.dirtySections = dirtySecs;
    state.approvals.storyboard.stale = dirtySecs.length > 0;
  }

  for (const [segId, info] of Object.entries(sb.segments)) {
    const segDir = path.join(proj, 'segments', segId);
    const codeHash = sha256File(path.join(segDir, 'index.html'));
    const videoHash = sha256File(path.join(segDir, 'out.mp4'));
    const effectiveInputHash = sha256Text(`${designHash || 'none'}|${mediaHash || 'none'}|${info.sectionHash}`);

    const prev = state.segments[segId] || {};
    const qaValid = prev.qa && prev.qa.boundInputHash === effectiveInputHash && prev.qa.boundVideoHash === videoHash && Boolean(videoHash);
    const appValid = prev.approval && prev.approval.boundInputHash === effectiveInputHash && prev.approval.boundVideoHash === videoHash && Boolean(videoHash);

    let status = 'pending';
    if (codeHash && !videoHash) status = 'coding';
    else if (videoHash && !qaValid) status = prev.qa ? 'stale-qa' : 'rendered-unverified';
    else if (qaValid && prev.qa.allPassed && appValid) status = 'locked';
    else if (qaValid && prev.qa.allPassed) status = 'qa-passed';
    else if (qaValid && !prev.qa.allPassed) status = 'qa-failed';

    state.segments[segId] = {
      ...prev,
      risk: info.risk,
      sectionHash: info.sectionHash,
      effectiveInputHash,
      codeHash,
      videoHash,
      qaCurrent: Boolean(qaValid),
      approvalCurrent: Boolean(appValid),
      status,
    };
  }
  return state;
}

const { cmd, project, flags } = parseArgs(process.argv);
if (!cmd || !project) {
  console.error('用法: node ledger.mjs <init|set-ref|sync|record-qa|approve|check-gate|status> <project_dir> [--flags]');
  process.exit(1);
}
const proj = path.resolve(project);

if (cmd === 'init') {
  for (const d of ['00_control', '01_input', '02_design', 'shared', 'segments', 'qa', 'out']) {
    fs.mkdirSync(path.join(proj, d), { recursive: true });
  }
  const initData = {
    schemaVersion: '1.1',
    mode: flags.mode || 'pure',
    createdAt: new Date().toISOString(),
    refSelection: null,
    approvals: {},
    segments: {},
  };
  syncProject(proj, initData);
  saveLedger(proj, initData);
  console.log(`[ledger] 已初始化项目账本 (${initData.mode} 模式): ${ledgerPath(proj)}`);
  process.exit(0);
}

const state = syncProject(proj, loadLedger(proj));

if (cmd === 'set-ref') {
  const source = String(flags.source || 'local').trim();
  const ref = String(flags.ref || '').trim();
  const genesRaw = String(flags.genes || '').trim();
  const note = String(flags.note || '').trim();
  if (!ref || !genesRaw) {
    console.error('用法: node ledger.mjs set-ref <project> --source <local|web|hybrid> --ref "<ID或URL>" --genes "<基因1;基因2;基因3>" [--note "<拍板说明>"]');
    process.exit(1);
  }
  state.refSelection = {
    source,
    ref,
    genes: genesRaw.split(/[;；]/).map((s) => s.trim()).filter(Boolean),
    note,
    at: new Date().toISOString(),
  };
  saveLedger(proj, state);
  console.log(`[ledger] 已锁定 Step 2A 对标选型 (${source}): ${ref} | 基因 ${state.refSelection.genes.length} 条`);
  process.exit(0);
}

if (cmd === 'sync' || cmd === 'status') {
  saveLedger(proj, state);
  console.log(`=== Hybrid Code-Video 账本状态 (${state.mode}) ===`);
  if (state.refSelection) {
    console.log(`对标选型 (2A) : [${state.refSelection.source}] ${state.refSelection.ref} | 基因: ${state.refSelection.genes.join(' / ')}`);
  } else {
    console.log(`对标选型 (2A) : 未登记（跳过或待 Step 2A 拍板）`);
  }
  console.log(`DESIGN.md     : ${state.hashes.designHash || '缺失'}  [确认: ${state.approvals?.design && !state.approvals.design.stale ? '有效' : '待确认/已过期'}]`);
  const dirtySecs = state.approvals?.storyboard?.dirtySections || [];
  console.log(`Storyboard.md : ${state.hashes.storyboardFullHash || '缺失'}  [确认: ${state.approvals?.storyboard && !state.approvals.storyboard.stale ? '全部有效' : (dirtySecs.length ? `局部待重审(${dirtySecs.join(',')})` : '待确认')}]`);
  console.log(`输入音视频时基 : ${state.hashes.mediaHash || '缺失'}  | 词级时间戳: ${state.hashes.wordsHash || '缺失'}`);
  const segIds = Object.keys(state.segments).sort();
  if (!segIds.length) console.log('分段列表      : 尚未在 storyboard.md 中声明 ## seg_XX');
  for (const id of segIds) {
    const s = state.segments[id];
    console.log(`  - ${id}: status=${s.status} | inHash=${s.effectiveInputHash} | vidHash=${s.videoHash || '无'} | risk=${s.risk}`);
  }
  process.exit(0);
}

if (cmd === 'record-qa') {
  const segId = flags.seg;
  if (!segId || !state.segments[segId]) {
    console.error(`[ledger] 分段 ${segId} 未在 storyboard.md 中声明`);
    process.exit(1);
  }
  const s = state.segments[segId];
  if (!s.videoHash) {
    console.error(`[ledger] 分段 ${segId} 缺少 segments/${segId}/out.mp4，无法登记 QA`);
    process.exit(1);
  }
  let stillnessPass = flags.stillness === 'pass';
  let stillnessSummary = null;
  if (flags.stillness && flags.stillness.endsWith('.json') && fs.existsSync(flags.stillness)) {
    const sj = JSON.parse(readUtf8(flags.stillness));
    stillnessPass = sj.status === '通过';
    stillnessSummary = { status: sj.status, ratio: sj.measured?.ratio, holdShare: sj.measured?.composition?.holdShare, cuts: sj.measured?.cuts?.length ?? 0 };
  }
  const detPass = flags.determinism === 'pass';
  const techPass = flags.tech === 'pass';
  const allPassed = detPass && stillnessPass && techPass;

  s.qa = {
    recordedAt: new Date().toISOString(),
    boundInputHash: s.effectiveInputHash,
    boundVideoHash: s.videoHash,
    determinism: detPass,
    stillness: stillnessPass,
    stillnessSummary,
    tech: techPass,
    allPassed,
  };
  syncProject(proj, state);
  saveLedger(proj, state);
  console.log(`[ledger] 已登记 ${segId} QA: allPassed=${allPassed} (status=${state.segments[segId].status})`);
  process.exit(allPassed ? 0 : 2);
}

if (cmd === 'approve') {
  const target = flags.target;
  const note = String(flags.note || '').trim();
  if (!target || !note) {
    console.error('用法: node ledger.mjs approve <project> --target <design|storyboard|seg_XX|picture-lock> --note "<真实用户确认原话>"');
    process.exit(1);
  }
  state.approvals = state.approvals || {};
  if (target === 'design') {
    if (!state.hashes.designHash) { console.error('[ledger] DESIGN.md 不存在'); process.exit(1); }
    state.approvals.design = { boundHash: state.hashes.designHash, note, at: new Date().toISOString(), stale: false };
  } else if (target === 'storyboard') {
    if (!state.hashes.storyboardFullHash) { console.error('[ledger] storyboard.md 不存在'); process.exit(1); }
    const approvedSections = {};
    for (const [id, info] of Object.entries(state.segments)) approvedSections[id] = info.sectionHash;
    state.approvals.storyboard = {
      boundHash: state.hashes.storyboardFullHash,
      approvedSections,
      dirtySections: [],
      note,
      at: new Date().toISOString(),
      stale: false,
    };
  } else if (state.segments[target]) {
    const s = state.segments[target];
    if (!s.qaCurrent || !s.qa?.allPassed) {
      console.error(`[ledger] 拒绝确认 ${target}：当前版本尚未通过完整前置 QA (determinism + stillness + tech)`);
      process.exit(2);
    }
    s.approval = { boundInputHash: s.effectiveInputHash, boundVideoHash: s.videoHash, note, at: new Date().toISOString() };
  } else if (target === 'picture-lock') {
    const composite = Object.entries(state.segments).map(([k, v]) => `${k}:${v.videoHash}`).join('|');
    state.approvals.pictureLock = { boundHash: sha256Text(composite), note, at: new Date().toISOString() };
  } else {
    console.error(`[ledger] 未知确认目标: ${target}`);
    process.exit(1);
  }
  syncProject(proj, state);
  saveLedger(proj, state);
  console.log(`[ledger] 已绑定真实确认 -> ${target}`);
  process.exit(0);
}

if (cmd === 'check-gate') {
  const gate = flags.gate;
  const reasons = [];
  const designOk = state.approvals?.design && !state.approvals.design.stale && Boolean(state.hashes.designHash);
  const sbOk = state.approvals?.storyboard && !state.approvals.storyboard.stale && Boolean(state.hashes.storyboardFullHash);

  if (!designOk) reasons.push('DESIGN.md 未确认或修改后已过期');
  if (!sbOk) reasons.push('storyboard.md 文字剧本未确认或修改后已过期');

  const segIds = Object.keys(state.segments).sort();
  if (!segIds.length) reasons.push('storyboard.md 中没有 ## seg_XX 段落');

  if (gate === 'batch-parallel') {
    const firstId = segIds[0] || 'seg_01';
    const first = state.segments[firstId];
    if (!first || first.status !== 'locked') {
      reasons.push(`分批放行阻断：首段样片 ${firstId} 尚未完成四重 QA 并获得用户锁定确认 (当前状态: ${first?.status || '缺失'})，严禁提前全量并发！`);
    }
  } else if (gate === 'picture-lock' || gate === 'final') {
    for (const id of segIds) {
      const s = state.segments[id];
      if (!s.qaCurrent || !s.qa?.allPassed) {
        reasons.push(`分段 ${id} 当前版本未通过有效 QA (status=${s.status})`);
      }
    }
    if (gate === 'final') {
      const composite = sha256Text(Object.entries(state.segments).map(([k, v]) => `${k}:${v.videoHash}`).join('|'));
      if (!state.approvals?.pictureLock || state.approvals.pictureLock.boundHash !== composite) {
        reasons.push('全片尚未完成当前版本的 1× 审看锁画确认 (picture-lock)');
      }
    }
  }

  saveLedger(proj, state);
  if (reasons.length) {
    console.error(`[GATE FAIL: ${gate}]\n  - ` + reasons.join('\n  - '));
    process.exit(2);
  }
  console.log(`[GATE PASS: ${gate}] 所有前置哈希与质量条件满足，允许放行。`);
  process.exit(0);
}

console.error(`未知命令: ${cmd}`);
process.exit(1);
