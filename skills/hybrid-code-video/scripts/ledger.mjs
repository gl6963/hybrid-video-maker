#!/usr/bin/env node
// ledger.mjs — 轻量级 SHA-256 段落级哈希账本与分批放行硬门禁
// 吸收自 Table-VideoSOP (state-contract.md & 03_目录与并行协作.md)，去除繁琐手工请求外壳，保留核心防偷跑级联作废能力。

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { buildRepairTicket } from './build_repair_ticket.mjs';

const readUtf8 = (p) => fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
const sha256Text = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 16);
const sha256File = (p) => {
  if (!fs.existsSync(p)) return null;
  const buf = fs.readFileSync(p);
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
};

// Recursively hash all source/asset files inside a directory in deterministic sorted order.
// Used for <project>/shared/ and segments/seg_XX/ (excluding rendered outputs/qa caches).
const sha256Dir = (dirPath, { excludeNames = new Set(['qa', 'out', 'node_modules', '.git', '__pycache__']), excludeExts = new Set(['.mp4', '.mov', '.mkv', '.webm', '.wav', '.mp3', '.m4a', '.log']) } = {}) => {
  if (!fs.existsSync(dirPath)) return null;
  const relFiles = [];
  const walk = (cur, relPrefix = '') => {
    const entries = fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const ent of entries) {
      if (excludeNames.has(ent.name)) continue;
      const full = path.join(cur, ent.name);
      const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
      if (ent.isDirectory()) {
        walk(full, rel);
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (excludeExts.has(ext)) continue;
        relFiles.push({ rel, full });
      }
    }
  };
  walk(dirPath);
  if (!relFiles.length) return null;
  const h = crypto.createHash('sha256');
  for (const f of relFiles) {
    h.update(f.rel + '\0', 'utf8');
    h.update(fs.readFileSync(f.full));
    h.update('\0', 'utf8');
  }
  return h.digest('hex').slice(0, 16);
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
    const noveltyMatch = body.match(/(?:novelty|风险分级)\*{0,2}\s*[：:]\s*`?(reusable|new_type|high_risk)`?/i);
    const routeMatch = body.match(/(?:制作路线|route)\*{0,2}\s*[：:]\s*`?([^`\n|]+)`?/i);
    const novelty = noveltyMatch ? noveltyMatch[1].toLowerCase() : (riskMatch && riskMatch[1].toLowerCase() === 'true' ? 'high_risk' : 'reusable');
    segments[id] = {
      sectionHash: sha256Text(body),
      risk: novelty === 'high_risk' || (riskMatch ? riskMatch[1].toLowerCase() === 'true' : false),
      novelty,
      route: routeMatch ? routeMatch[1].trim() : 'mg',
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
  const sharedHash = sha256Dir(path.join(proj, 'shared'));
  const sb = parseStoryboardSegments(sbFile);

  state.hashes = { designHash, wordsHash, mediaHash, sharedHash, storyboardFullHash: sb.fullHash, storyboardHeaderHash: sb.headerHash };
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
    const entryHash = sha256File(path.join(segDir, 'index.html'));
    const codeHash = sha256Dir(segDir) || entryHash;
    const videoHash = sha256File(path.join(segDir, 'out.mp4'));
    // Full render-input dependency hash: design + audio + words.json + shared/ + storyboard section + segment source code!
    const effectiveInputHash = sha256Text(
      `${designHash || 'none'}|${mediaHash || 'none'}|${wordsHash || 'none'}|${sharedHash || 'none'}|${info.sectionHash}|${codeHash || 'none'}`
    );

    const prev = state.segments[segId] || {};
    const qaValid = Boolean(
      prev.qa &&
      prev.qa.boundInputHash === effectiveInputHash &&
      prev.qa.boundVideoHash === videoHash &&
      (!prev.qa.boundEntryHash || prev.qa.boundEntryHash === entryHash) &&
      videoHash
    );
    const appValid = Boolean(
      prev.approval &&
      prev.approval.boundInputHash === effectiveInputHash &&
      prev.approval.boundVideoHash === videoHash &&
      videoHash
    );

    let status = 'pending';
    if (codeHash && !videoHash) status = 'coding';
    else if (videoHash && !qaValid) status = prev.qa ? 'stale-qa' : 'rendered-unverified';
    else if (qaValid && prev.qa.allPassed && appValid) status = 'locked';
    else if (qaValid && prev.qa.allPassed) status = 'qa-passed';
    else if (qaValid && !prev.qa.allPassed) status = 'qa-failed';

    state.segments[segId] = {
      ...prev,
      risk: info.risk,
      novelty: info.novelty || prev.novelty || 'reusable',
      route: info.route || prev.route || 'mg',
      sectionHash: info.sectionHash,
      effectiveInputHash,
      entryHash,
      codeHash,
      videoHash,
      qaCurrent: qaValid,
      approvalCurrent: appValid,
      verification: {
        technical: qaValid ? (prev.qa?.allPassed ? 'passed' : 'failed') : (prev.qa ? 'stale' : 'not-run'),
        agentReview: (prev.agentReview && prev.agentReview.boundVideoHash === videoHash && videoHash) ? 'inspected-stills-only' : 'not-assessed',
        continuous1xPlayback: 'not-assessed',
        humanApproval: appValid ? 'confirmed' : (prev.approval ? 'stale' : 'pending'),
      },
      status,
    };
  }
  return state;
}

const VALID_FLOWS = new Set(['standard', 'express-2', 'express-3']);

const { cmd, project, flags } = parseArgs(process.argv);
if (!cmd || !project) {
  console.error('用法: node ledger.mjs <init|set-flow|set-ref|sync|record-qa|record-review|approve|check-gate|status> <project_dir> [--flags]');
  process.exit(1);
}
const proj = path.resolve(project);

if (cmd === 'init') {
  for (const d of ['00_control', '01_input', '02_design', 'shared', 'segments', 'qa', 'out']) {
    fs.mkdirSync(path.join(proj, d), { recursive: true });
  }
  const flow = String(flags.flow || 'standard').trim().toLowerCase();
  if (!VALID_FLOWS.has(flow)) {
    console.error(`[ledger] 不支持的流程模式 --flow ${flow}，可选: standard | express-2 | express-3`);
    process.exit(1);
  }
  const initData = {
    schemaVersion: '2.0',
    mode: flags.mode || 'pure',
    flow,
    flowNote: String(flags.note || '').trim() || null,
    createdAt: new Date().toISOString(),
    refSelection: null,
    benchmarkContract: null,
    approvals: {},
    segments: {},
  };
  syncProject(proj, initData);
  saveLedger(proj, initData);
  console.log(`[ledger] 已初始化项目账本 (${initData.mode} 模式 / flow=${initData.flow}): ${ledgerPath(proj)}`);
  process.exit(0);
}

const state = syncProject(proj, loadLedger(proj));

if (cmd === 'set-flow') {
  const flow = String(flags.flow || '').trim().toLowerCase();
  const note = String(flags.note || '').trim();
  if (!VALID_FLOWS.has(flow)) {
    console.error('用法: node ledger.mjs set-flow <project> --flow <standard|express-2|express-3> [--note "<用户授权说明>"]');
    process.exit(1);
  }
  state.flow = flow;
  if (note) state.flowNote = note;
  state.flowUpdatedAt = new Date().toISOString();
  saveLedger(proj, state);
  console.log(`[ledger] 已切换流程模式 -> flow=${flow}${note ? ` (${note})` : ''}`);
  process.exit(0);
}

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
  const flowMode = state.flow || 'standard';
  console.log(`=== Hybrid Code-Video 账本状态 (${state.mode} / flow=${flowMode}) ===`);
  if (state.refSelection) {
    console.log(`对标选型 (2A) : [${state.refSelection.source}] ${state.refSelection.ref} | 基因: ${state.refSelection.genes.join(' / ')}`);
  } else {
    console.log(`对标选型 (2A) : 未登记（跳过或待 Step 2A 拍板）`);
  }
  console.log(`DESIGN.md     : ${state.hashes.designHash || '缺失'}  [确认: ${state.approvals?.design && !state.approvals.design.stale ? '有效' : '待确认/已过期'}]`);
  const dirtySecs = state.approvals?.storyboard?.dirtySections || [];
  console.log(`Storyboard.md : ${state.hashes.storyboardFullHash || '缺失'}  [确认: ${state.approvals?.storyboard && !state.approvals.storyboard.stale ? '全部有效' : (dirtySecs.length ? `局部待重审(${dirtySecs.join(',')})` : '待确认')}]`);
  console.log(`输入音视频时基 : ${state.hashes.mediaHash || '缺失'}  | 词级时间戳: ${state.hashes.wordsHash || '缺失'}  | 共享组件(shared): ${state.hashes.sharedHash || '无'}`);
  const segIds = Object.keys(state.segments).sort();
  if (!segIds.length) console.log('分段列表      : 尚未在 storyboard.md 中声明 ## seg_XX');
  for (const id of segIds) {
    const s = state.segments[id];
    const v = s.verification || {};
    console.log(`  - ${id}: status=${s.status} | route=${s.route || 'mg'} | novelty=${s.novelty || 'reusable'} | tech=${v.technical || '?'} | agent=${v.agentReview || '?'} | human=${v.humanApproval || '?'} | vidHash=${s.videoHash || '无'}`);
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

  const allowUnverified = Boolean(flags['allow-unverified-override']);
  const errors = [];

  const readJsonReport = (flagName, val) => {
    if (!val || typeof val !== 'string' || !val.endsWith('.json')) {
      if (allowUnverified) return null;
      errors.push(`--${flagName} 必须传入 runtime 脚本生成的真实 .json 报告路径（禁止直接传裸字符串 "${val || ''}" 伪造通过状态）`);
      return null;
    }
    const p = path.resolve(val);
    if (!fs.existsSync(p)) {
      errors.push(`--${flagName} 报告文件不存在: ${p}`);
      return null;
    }
    try {
      return { path: p, data: JSON.parse(readUtf8(p)) };
    } catch (err) {
      errors.push(`--${flagName} JSON 解析失败 (${p}): ${err.message}`);
      return null;
    }
  };

  // 1. Determinism report (bound to current index.html entryHash)
  let detPass = false;
  let detReportMeta = null;
  const detRep = readJsonReport('determinism', flags.determinism);
  if (detRep) {
    const d = detRep.data;
    if (!d.entryHash || d.entryHash !== s.entryHash) {
      errors.push(`determinism 报告 entryHash (${d.entryHash || '缺失'}) 与当前 ${segId}/index.html (${s.entryHash || '缺失'}) 不一致，请重跑 render.mjs --determinism`);
    } else {
      detPass = d.passed === true;
      detReportMeta = { file: detRep.path, entryHash: d.entryHash, generatedAt: d.generatedAt || null };
    }
  } else if (allowUnverified) {
    detPass = flags.determinism === 'pass';
  }

  // 2. Stillness report (bound to current out.mp4 videoHash)
  let stillnessPass = false;
  let stillnessSummary = null;
  const stRep = readJsonReport('stillness', flags.stillness);
  if (stRep) {
    const sj = stRep.data;
    if (!sj.videoHash || sj.videoHash !== s.videoHash) {
      errors.push(`stillness 报告 videoHash (${sj.videoHash || '缺失'}) 与当前 ${segId}/out.mp4 (${s.videoHash}) 不一致，请重跑 stillness.mjs`);
    } else {
      stillnessPass = sj.status === '通过';
      stillnessSummary = {
        file: stRep.path,
        videoHash: sj.videoHash,
        status: sj.status,
        ratio: sj.measured?.ratio,
        holdShare: sj.measured?.composition?.holdShare,
        cuts: sj.measured?.cuts?.length ?? 0,
      };
    }
  } else if (allowUnverified) {
    stillnessPass = flags.stillness === 'pass';
  }

  // 3. Technical QA report (bound to current out.mp4 videoHash)
  let techPass = false;
  let techReportMeta = null;
  const techRep = readJsonReport('tech', flags.tech);
  if (techRep) {
    const tj = techRep.data;
    if (!tj.videoHash || tj.videoHash !== s.videoHash) {
      errors.push(`tech QA 报告 videoHash (${tj.videoHash || '缺失'}) 与当前 ${segId}/out.mp4 (${s.videoHash}) 不一致，请重跑 inspect.mjs qa`);
    } else {
      techPass = tj.passed === true && Number(tj.failed || 0) === 0;
      techReportMeta = {
        file: techRep.path,
        videoHash: tj.videoHash,
        passed: techPass,
        allSpecChecked: Boolean(tj.allSpecChecked),
        unchecked: tj.unchecked || [],
        generatedAt: tj.generatedAt || null,
      };
    }
  } else if (allowUnverified) {
    techPass = flags.tech === 'pass';
  }

  // 4. Optional V2.0 Process & Craft Audit report (Tier 1 hard gate + Tier 2 diagnostics)
  let processPass = true;
  let processReportMeta = null;
  if (flags.process) {
    const procRep = readJsonReport('process', flags.process);
    if (procRep) {
      const pj = procRep.data;
      if (!pj.entryHash || pj.entryHash !== s.entryHash) {
        errors.push(`process-audit 报告 entryHash (${pj.entryHash || '缺失'}) 与当前 ${segId}/index.html (${s.entryHash || '缺失'}) 不一致，请重跑 audit-process.mjs`);
      } else {
        processPass = pj.passed === true;
        processReportMeta = {
          file: procRep.path,
          entryHash: pj.entryHash,
          passed: processPass,
          hardFailures: pj.tier1HardGates?.failureCount ?? 0,
          tier2Diagnostics: pj.tier2Diagnostics?.count ?? 0,
          provenanceVerified: Boolean(pj.metrics?.provenanceVerified),
          visualAcceptance: 'not-assessed',
        };
      }
    }
  }

  if (errors.length) {
    console.error(`[ledger] 拒绝登记 ${segId} QA（信任链校验失败）:\n  - ${errors.join('\n  - ')}`);
    process.exit(1);
  }

  const allPassed = detPass && stillnessPass && techPass && processPass;

  let repairTicketMeta = null;
  if (!allPassed) {
    const built = buildRepairTicket({
      project: proj,
      segId,
      stillnessPath: stRep?.path || null,
      techPath: techRep?.path || null,
      determinismPath: detRep?.path || null,
      textCheckPath: flags['text-check'] || null,
      extractFrames: !flags['no-frames'],
      maxAttempts: Number(flags['max-attempts']) || 3,
    });
    repairTicketMeta = {
      status: built.ticketJson.status,
      attempt: built.ticketJson.attempt,
      maxAttempts: built.ticketJson.maxAttempts,
      circuitBreakerTripped: built.ticketJson.circuitBreakerTripped,
      issueCount: built.ticketJson.issues.length,
      mdPath: built.mdPath,
      jsonPath: built.jsonPath,
    };
  }

  s.qa = {
    recordedAt: new Date().toISOString(),
    boundInputHash: s.effectiveInputHash,
    boundEntryHash: s.entryHash,
    boundVideoHash: s.videoHash,
    unverifiedOverride: allowUnverified,
    determinism: detPass,
    determinismReport: detReportMeta,
    stillness: stillnessPass,
    stillnessSummary,
    tech: techPass,
    techReport: techReportMeta,
    process: processPass,
    processReport: processReportMeta,
    visualAcceptance: 'not-assessed',
    allPassed,
    repairTicket: repairTicketMeta,
  };
  syncProject(proj, state);
  saveLedger(proj, state);
  console.log(`[ledger] 已登记 ${segId} QA: allPassed=${allPassed} (status=${state.segments[segId].status}${allowUnverified ? ', UNVERIFIED_OVERRIDE' : ', hash-verified'})`);
  if (repairTicketMeta) {
    console.error(`[ledger] 已自动生成返修工单 (第 ${repairTicketMeta.attempt}/${repairTicketMeta.maxAttempts} 轮, status=${repairTicketMeta.status}): ${repairTicketMeta.mdPath}`);
    if (repairTicketMeta.circuitBreakerTripped) {
      console.error(`[ledger] 🛑 触发 3 次熔断：严禁继续微调参数，必须上报总控回退第 1 层更换视觉方案！`);
    }
  }
  process.exit(allPassed ? 0 : (repairTicketMeta?.circuitBreakerTripped ? 3 : 2));
}

if (cmd === 'record-review') {
  const segId = flags.seg;
  const notes = String(flags.notes || '').trim();
  if (!segId || !state.segments[segId] || !notes) {
    console.error('用法: node ledger.mjs record-review <project> --seg seg_01 --notes "<抽帧与去标签盲审观察>" [--sheet <sheet.png>]');
    process.exit(1);
  }
  const s = state.segments[segId];
  s.agentReview = {
    recordedAt: new Date().toISOString(),
    boundVideoHash: s.videoHash,
    sheet: flags.sheet ? path.resolve(flags.sheet) : null,
    notes,
    scope: 'stills-and-contact-sheet-only',
    continuous1xPlayback: 'not-assessed',
    visualAcceptance: 'not-assessed',
  };
  syncProject(proj, state);
  saveLedger(proj, state);
  console.log(`[ledger] 已登记 ${segId} Agent 抽帧复核（诚实标注: continuous1xPlayback=not-assessed, visualAcceptance=not-assessed）`);
  process.exit(0);
}

if (cmd === 'approve') {
  const target = flags.target;
  const note = String(flags.note || '').trim();
  if (String(flags.actor || '').toLowerCase() === 'agent') {
    console.error('[ledger] 🛑 拒绝越权代签：approve 仅记录真实人类确认，严禁 Agent 代签人类审看/采用结论！');
    process.exit(2);
  }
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
  const flowMode = state.flow || 'standard';
  const isExpress = flowMode === 'express-2' || flowMode === 'express-3';
  const reasons = [];
  const designExists = Boolean(state.hashes.designHash);
  const sbExists = Boolean(state.hashes.storyboardFullHash);
  const designOk = state.approvals?.design && !state.approvals.design.stale && designExists;
  const sbOk = state.approvals?.storyboard && !state.approvals.storyboard.stale && sbExists;
  const refOk = Boolean(state.refSelection && state.refSelection.ref);

  if (isExpress) {
    // 直通模式必留 ①：Step 2A 风格/配方拍板绝不可省；DESIGN.md 与 storyboard.md 必须已落盘（由自动门禁把关）
    if (!refOk) reasons.push(`直通模式 (${flowMode}) 必留点 ① 未完成：请先在 Step 2A 拍板风格配方并执行 ledger.mjs set-ref`);
    if (!designExists) reasons.push('缺少 00_control/DESIGN.md');
    if (!sbExists) reasons.push('缺少 02_design/storyboard.md');
  } else {
    if (!designOk) reasons.push('DESIGN.md 未确认或修改后已过期');
    if (!sbOk) reasons.push('storyboard.md 文字剧本未确认或修改后已过期');
  }

  const segIds = Object.keys(state.segments).sort();
  if (!segIds.length) reasons.push('storyboard.md 中没有 ## seg_XX 段落');

  if (gate === 'batch-parallel') {
    const firstId = segIds[0] || 'seg_01';
    const first = state.segments[firstId];
    if (flowMode === 'express-2') {
      // 极致直通（2 停点）：首段仍必须通过完整 5 重技术 QA 且哈希有效，仅豁免中途停顿等人类审首段
      if (!first || !first.qaCurrent || !first.qa?.allPassed) {
        reasons.push(`极致直通 (express-2) 分批阻断：首段试点 ${firstId} 尚未通过有效前置 QA (当前状态: ${first?.status || '缺失'})，技术门禁严禁跳过！`);
      }
    } else {
      // standard 与 express-3（稳健直通 3 停点）：首段必须 QA 全过 + 人类 30s 样片锁定确认
      if (!first || first.status !== 'locked') {
        reasons.push(`分批放行阻断 (${flowMode})：首段样片 ${firstId} 尚未完成四重 QA 并获得用户锁定确认 (当前状态: ${first?.status || '缺失'})，严禁提前全量并发！`);
      }
    }
  } else if (gate === 'picture-lock' || gate === 'final') {
    for (const id of segIds) {
      const s = state.segments[id];
      if (!s.qaCurrent || !s.qa?.allPassed) {
        reasons.push(`分段 ${id} 当前版本未通过有效 QA (status=${s.status})`);
      }
    }
    if (gate === 'final') {
      // 无论 standard / express-2 / express-3，必留 ②：人类 1× 实播锁画验收绝不可省略！
      const composite = sha256Text(Object.entries(state.segments).map(([k, v]) => `${k}:${v.videoHash}`).join('|'));
      if (!state.approvals?.pictureLock || state.approvals.pictureLock.boundHash !== composite) {
        reasons.push(`全片尚未完成当前版本的 1× 实播审看锁画确认 (picture-lock，${flowMode} 必留终审底线)`);
      }
    }
  }

  saveLedger(proj, state);
  if (reasons.length) {
    console.error(`[GATE FAIL: ${gate} | flow=${flowMode}]\n  - ` + reasons.join('\n  - '));
    process.exit(2);
  }
  console.log(`[GATE PASS: ${gate} | flow=${flowMode}] 所有前置哈希与质量条件满足，允许放行。`);
  process.exit(0);
}

console.error(`未知命令: ${cmd}`);
process.exit(1);
