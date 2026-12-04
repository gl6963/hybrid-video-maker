#!/usr/bin/env node
// build_repair_ticket.mjs — QA 失败诊断与外科手术式返修工单生成器
//
// 闭合「检测 → 上下文对齐 → 局部精准修复 → 3 次熔断」最后一环：
//   1. 读取 stillness.json / tech-qa.json / determinism.json / text-check.json 的精确病灶区间；
//   2. 按病灶时间窗自动切片回查 words.json 对应口播原话；
//   3. 自动抽取 storyboard.md 对应分段的「本段看点 / 失败判据 / 匹配节拍行」；
//   4. 可选调用 ffmpeg 为每个病灶区间抽「起/中/末」3 帧对照条（ticket_XX.png）；
//   5. 自动生成带 Preserve List（锁定不改区）与五层病根指引的 repair_ticket.md + repair_ticket.json，
//      并在同段连续返修 >= 3 次时触发熔断告警（CIRCUIT_BREAKER_TRIPPED）。

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const readUtf8 = (p) => fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');

function parseArgs(argv) {
  const f = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const nxt = argv[i + 1];
      if (nxt && !nxt.startsWith('--')) { f[k] = nxt; i++; }
      else f[k] = true;
    }
  }
  return f;
}

function safeReadJson(p) {
  if (!p || !fs.existsSync(p)) return null;
  try { return JSON.parse(readUtf8(p)); } catch { return null; }
}

function findFirstExisting(paths) {
  for (const p of paths) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

function parseStoryboardSection(sbPath, segId) {
  if (!sbPath || !fs.existsSync(sbPath)) return null;
  const raw = readUtf8(sbPath).replace(/\r\n/g, '\n');
  const re = /^##\s+(seg_\d+)\b[^\n]*$/gm;
  const matches = [...raw.matchAll(re)];
  const idx = matches.findIndex((m) => m[1] === segId);
  if (idx < 0) return null;
  const start = matches[idx].index;
  const end = idx + 1 < matches.length ? matches[idx + 1].index : raw.length;
  const block = raw.slice(start, end).trim();

  const highlight = (block.match(/本段看点[^：:\n]*[：:]\s*([^\n]+)/) || [])[1]?.trim() || '';
  const failCriterion = (block.match(/失败判据[^：:\n]*[：:]\s*([^\n]+)/) || [])[1]?.trim() || '';

  const beats = [];
  for (const line of block.split('\n')) {
    if (!/^\|\s*(\*\*B\d+|\d+|B\d+)/i.test(line.trim())) continue;
    const cols = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cols.length < 6) continue;
    const [beatId, spoken, q1, q2, q3, q4] = cols;
    const anchors = [...q4.matchAll(/@([^\s(（,，;；`<]+)/g)].map((m) => m[1].replace(/['"“”「」]/g, ''));
    beats.push({
      beatId: beatId.replace(/\*/g, '').split('<')[0].trim(),
      spoken,
      q1,
      q2,
      q3,
      q4,
      anchors,
    });
  }
  return { highlight, failCriterion, beats };
}

function sliceWordsForWindow(wordsData, t0, t1, pad = 0.35) {
  if (!wordsData) return '';
  const words = Array.isArray(wordsData) ? wordsData : (wordsData.words || []);
  if (!words.length) return '';
  const lo = Math.max(0, t0 - pad);
  const hi = t1 + pad;
  const hit = words.filter((w) => {
    const ws = Number(w.start ?? w.t0 ?? 0);
    const we = Number(w.end ?? w.t1 ?? ws);
    return we >= lo && ws <= hi;
  });
  let out = '';
  for (let i = 0; i < hit.length; i++) {
    const tok = String(hit[i].word ?? hit[i].text ?? '').trim();
    if (!tok) continue;
    const prev = i > 0 ? String(hit[i - 1].word ?? hit[i - 1].text ?? '').trim() : '';
    const needSpace = prev && /[A-Za-z0-9]$/.test(prev) && /^[A-Za-z0-9]/.test(tok);
    out += (needSpace ? ' ' : '') + tok;
  }
  return out.trim();
}

function matchBeatsForText(beats, spokenSlice) {
  if (!beats?.length || !spokenSlice) return [];
  const normSlice = spokenSlice.replace(/\s+/g, '').toLowerCase();
  const matched = [];
  for (const b of beats) {
    const anchorHit = b.anchors.some((a) => a && normSlice.includes(a.toLowerCase()));
    const cleanBeatSpoken = b.spoken.replace(/[^\w\u4e00-\u9fff]+/g, '').toLowerCase();
    const textHit = cleanBeatSpoken.length >= 2 && (normSlice.includes(cleanBeatSpoken.slice(0, 6)) || cleanBeatSpoken.includes(normSlice.slice(0, 6)));
    if (anchorHit || textHit) matched.push(b);
  }
  return matched;
}

function extractThreeFrameStrip(videoPath, t0, t1, outPng) {
  if (!videoPath || !fs.existsSync(videoPath)) return null;
  const st = fs.statSync(videoPath);
  if (st.size < 4096) return null; // skip tiny stub files
  const mid = (t0 + t1) / 2;
  const times = [Math.max(0, t0), Math.max(0, mid), Math.max(0, t1)];
  const tmpDir = path.join(path.dirname(outPng), `.tmp_strip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  try {
    const frames = [];
    for (let i = 0; i < times.length; i++) {
      const f = path.join(tmpDir, `f${i}.png`);
      const r = spawnSync('ffmpeg', [
        '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
        '-ss', times[i].toFixed(3), '-i', videoPath,
        '-frames:v', '1', '-vf', 'scale=480:270:force_original_aspect_ratio=decrease,pad=480:270:(ow-iw)/2:(oh-ih)/2:black',
        f,
      ], { windowsHide: true });
      if (r.status === 0 && fs.existsSync(f) && fs.statSync(f).size > 256) frames.push(f);
    }
    if (frames.length < 2) return null;
    const inputs = frames.flatMap((f) => ['-i', f]);
    const hstack = spawnSync('ffmpeg', [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
      ...inputs,
      '-filter_complex', `hstack=inputs=${frames.length}`,
      outPng,
    ], { windowsHide: true });
    return hstack.status === 0 && fs.existsSync(outPng) ? outPng : null;
  } catch {
    return null;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function computePreserveWindows(issues, totalDur) {
  const timed = issues
    .filter((it) => Number.isFinite(it.start) && Number.isFinite(it.end) && it.end > it.start)
    .map((it) => [Math.max(0, it.start - 0.3), totalDur ? Math.min(totalDur, it.end + 0.3) : it.end + 0.3])
    .sort((a, b) => a[0] - b[0]);
  if (!timed.length || !totalDur) return [];
  const merged = [];
  for (const [s, e] of timed) {
    if (!merged.length || s > merged[merged.length - 1][1]) merged.push([s, e]);
    else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], e);
  }
  const keep = [];
  let cur = 0;
  for (const [s, e] of merged) {
    if (s - cur >= 0.4) keep.push([+cur.toFixed(2), +s.toFixed(2)]);
    cur = Math.max(cur, e);
  }
  if (totalDur - cur >= 0.4) keep.push([+cur.toFixed(2), +totalDur.toFixed(2)]);
  return keep;
}

export function buildRepairTicket({
  project,
  segId,
  stillnessPath = null,
  techPath = null,
  determinismPath = null,
  textCheckPath = null,
  outDir = null,
  extractFrames = true,
  maxAttempts = 3,
} = {}) {
  const proj = path.resolve(project);
  const segDir = path.join(proj, 'segments', segId);
  const qaDir = path.resolve(outDir || path.join(segDir, 'qa'));
  fs.mkdirSync(qaDir, { recursive: true });

  const stFile = stillnessPath || findFirstExisting([
    path.join(segDir, 'qa', 'stillness', 'stillness.json'),
    path.join(segDir, 'qa', 'stillness.json'),
  ]);
  const techFile = techPath || findFirstExisting([
    path.join(segDir, 'qa', 'tech-qa.json'),
    path.join(segDir, 'qa', 'qa.json'),
  ]);
  const detFile = determinismPath || findFirstExisting([
    path.join(segDir, 'qa', 'determinism.json'),
  ]);
  const txtFile = textCheckPath || findFirstExisting([
    path.join(segDir, 'qa', 'text.json'),
    path.join(segDir, 'qa', 'text-check.json'),
  ]);

  const stillness = safeReadJson(stFile);
  const tech = safeReadJson(techFile);
  const det = safeReadJson(detFile);
  const textChk = safeReadJson(txtFile);

  const wordsFile = findFirstExisting([
    path.join(segDir, 'words.json'),
    path.join(proj, '01_input', 'words.json'),
  ]);
  const wordsData = safeReadJson(wordsFile);
  const sbInfo = parseStoryboardSection(path.join(proj, '02_design', 'storyboard.md'), segId);
  const videoPath = path.join(segDir, 'out.mp4');

  const issues = [];
  const totalDur = Number(stillness?.duration || 0) || null;

  // 1. Collect stillness issues (frame stillness, composition holds, unregistered cuts)
  if (stillness && stillness.status !== '通过') {
    const holds = stillness.measured?.composition?.holds || [];
    for (const h of holds) {
      if (Number(h.duration) > 2.0) {
        issues.push({
          source: 'stillness:composition',
          severity: Number(h.duration) > 3.0 ? 'FAIL' : 'WARN',
          start: Number(h.start),
          end: Number(h.end),
          symptom: `${h.start}–${h.end}s 构图持续 ${h.duration}s 未变化（非读字窗；背景微动/粒子无法消除此项）`,
          layerHint: '优先查第 1–3 层（视觉隐喻/景别推拉/时间交叠），必须让主体发生明确因果状态变化或真实构图转换，严禁靠背景粒子凑数。',
        });
      }
    }
    const stillRuns = stillness.measured?.stillRuns || [];
    for (const r of stillRuns) {
      if (Number(r.duration) > 1.8) {
        issues.push({
          source: 'stillness:frames',
          severity: Number(r.duration) > 2.0 ? 'FAIL' : 'WARN',
          start: Number(r.start),
          end: Number(r.end),
          symptom: `${r.start}–${r.end}s 连续 ${r.duration}s 画面几乎静止（变化面积 <0.5%）`,
          layerHint: '查第 3 层时间窗口与动作交叠：压缩死空档、提前起势，或确认此处为真实读字窗并显式登记 --reading。',
        });
      }
    }
    const cuts = stillness.measured?.cuts || [];
    for (const c of cuts) {
      if (!c.registered) {
        const t = Number(c.t ?? c.time ?? 0);
        issues.push({
          source: 'stillness:hard-cut',
          severity: 'FAIL',
          start: Math.max(0, +(t - 0.35).toFixed(2)),
          end: +(t + 0.35).toFixed(2),
          symptom: `${t.toFixed(2)}s 处检测到未登记的单帧硬切/清场（上一帧轮廓保留率 ${(Number(c.kept || 0) * 100).toFixed(0)}%）`,
          layerHint: '查第 2 & 4 层镜头接力：若属同一章内连讲，改为连续相机推拉/物理退场过渡；若属大推镜误报或章节交界，抽帧复核后登记 --cut。',
        });
      }
    }
    // Overall ratio failure without isolated long run
    if (!issues.length && Array.isArray(stillness.reasons) && stillness.reasons.length) {
      issues.push({
        source: 'stillness:global',
        severity: 'FAIL',
        start: 0,
        end: totalDur || 0,
        symptom: stillness.reasons.join('；'),
        layerHint: '查第 3 层全段节拍密度与动作交叠（chain(beats)），消除碎片化停顿。',
      });
    }
  }

  // 2. Collect determinism issues
  if (det && det.passed === false) {
    for (const b of (det.bad || ['未知秒点'])) {
      const m = String(b).match(/([\d.]+)s/);
      const t = m ? Number(m[1]) : null;
      issues.push({
        source: 'determinism',
        severity: 'FAIL',
        start: t != null ? Math.max(0, +(t - 0.25).toFixed(2)) : null,
        end: t != null ? +(t + 0.25).toFixed(2) : null,
        symptom: `跨渲染顺序像素不一致：${b}`,
        layerHint: '排查跨帧残留状态、Math.random()/Date.now()、CSS transition/animation、requestAnimationFrame 或未 await 的异步加载。',
      });
    }
  }

  // 3. Collect technical QA issues
  if (tech && (tech.passed === false || Number(tech.failed || 0) > 0)) {
    const failedChecks = (tech.checks || []).filter((c) => !c.ok);
    for (const fc of failedChecks) {
      issues.push({
        source: 'tech-qa',
        severity: 'FAIL',
        start: null,
        end: null,
        symptom: `技术质检未通过 [${fc.label}]：${fc.detail}`,
        layerHint: /loudness|peak|audio/i.test(fc.label)
          ? '修正 shared/mech-sfx.py 输出的 final.wav 响度（-14.0 LUFS / ≤-1.8 dBTP）后经 render.mjs --audio 重渲（严禁 ffmpeg -c:v copy 原地 remux）。'
          : '核对 render.mjs 输出尺寸、帧率、window.DUR 与黑帧边界（t=0 及末帧不得为纯黑）。',
      });
    }
  }

  // 4. Collect optional text-check issues
  if (textChk && Array.isArray(textChk.issues) && textChk.issues.length) {
    for (const ti of textChk.issues) {
      issues.push({
        source: 'text-check',
        severity: 'WARN',
        start: Number.isFinite(ti.start) ? Number(ti.start) : null,
        end: Number.isFinite(ti.end) ? Number(ti.end) : null,
        symptom: `文字版式异常 [${ti.kind || ti.type || 'overlap/clip'}]：${ti.text || ti.detail || JSON.stringify(ti)}`,
        layerHint: '查第 2 层版心与安全区：调整字号、换行或相机锚点避让字幕条与 PIP 禁放区。',
      });
    }
  }

  // Enrich each issue with spoken text, storyboard beats, and optional 3-frame strip
  const enriched = issues.map((it, idx) => {
    const hasWindow = Number.isFinite(it.start) && Number.isFinite(it.end) && it.end > it.start;
    const spoken = hasWindow ? sliceWordsForWindow(wordsData, it.start, it.end) : '';
    const matchedBeats = spoken && sbInfo ? matchBeatsForText(sbInfo.beats, spoken) : [];
    let stripFile = null;
    if (extractFrames && hasWindow) {
      const pngName = `ticket_${String(idx + 1).padStart(2, '0')}_${it.start.toFixed(1)}-${it.end.toFixed(1)}.png`;
      stripFile = extractThreeFrameStrip(videoPath, it.start, it.end, path.join(qaDir, pngName));
    }
    return {
      id: `T${idx + 1}`,
      ...it,
      spoken,
      matchedBeats,
      stripFile,
    };
  });

  // Track attempt history & 3-strike circuit breaker
  const histPath = path.join(qaDir, 'repair_history.json');
  const history = safeReadJson(histPath) || { segId, attempts: [] };
  const hasFailures = enriched.some((e) => e.severity === 'FAIL');
  let attempt = history.attempts.length;
  if (hasFailures) {
    attempt += 1;
    history.attempts.push({
      attempt,
      at: new Date().toISOString(),
      issueCount: enriched.length,
      sources: [...new Set(enriched.map((e) => e.source))],
    });
    fs.writeFileSync(histPath, JSON.stringify(history, null, 2) + '\n', 'utf8');
  }
  const circuitBreakerTripped = hasFailures && attempt >= maxAttempts;
  const preserveWindows = computePreserveWindows(enriched, totalDur);

  const ticketJson = {
    segId,
    generatedAt: new Date().toISOString(),
    status: hasFailures ? (circuitBreakerTripped ? 'CIRCUIT_BREAKER_TRIPPED' : 'REPAIR_REQUIRED') : (enriched.length ? 'WARNINGS_ONLY' : 'NO_ISSUES'),
    attempt,
    maxAttempts,
    circuitBreakerTripped,
    totalDuration: totalDur,
    preserveWindows,
    storyboardContext: sbInfo ? { highlight: sbInfo.highlight, failCriterion: sbInfo.failCriterion } : null,
    issues: enriched,
  };

  const jsonPath = path.join(qaDir, 'repair_ticket.json');
  const mdPath = path.join(qaDir, 'repair_ticket.md');
  fs.writeFileSync(jsonPath, JSON.stringify(ticketJson, null, 2) + '\n', 'utf8');

  // Render crisp, actionable Markdown ticket
  const mdLines = [
    `# 外科手术式返修工单 · \`${segId}\`（第 ${attempt}/${maxAttempts} 轮）`,
    '',
    `- **工单状态**：\`${ticketJson.status}\`${circuitBreakerTripped ? ' ⚠️ **已触发 3 次熔断：严禁继续微调参数，必须上报总控回退第 1 层更换视觉方案！**' : ''}`,
    `- **生成时间**：${ticketJson.generatedAt}`,
    `- **检出病灶**：${enriched.length} 项（FAIL: ${enriched.filter((e) => e.severity === 'FAIL').length} / WARN: ${enriched.filter((e) => e.severity === 'WARN').length}）`,
  ];

  if (sbInfo) {
    mdLines.push('', '## 一、本段剧本承诺（不可违背）');
    if (sbInfo.highlight) mdLines.push(`- **本段看点**：${sbInfo.highlight}`);
    if (sbInfo.failCriterion) mdLines.push(`- **失败判据**：${sbInfo.failCriterion}`);
  }

  mdLines.push('', '## 二、锁定保护区（Preserve List — 严禁破坏）');
  if (preserveWindows.length) {
    mdLines.push(`- **已通过时段（严禁大改）**：${preserveWindows.map(([s, e]) => `\`${s}s–${e}s\``).join('、')}`);
  }
  mdLines.push(
    '- **视觉契约锁定**：保留 `00_control/DESIGN.md` 配色与 `shared/props.js` 风格，不得破坏首帧与末帧自净接缝（`t=0` / `t=DUR`）。',
    '- **反作弊红线**：针对构图停滞，**严禁**靠加背景粒子、微弱闪烁或无意义画面抖动试图蒙混过关；必须让主角器物产生实质因果变化或真实构图转换。',
  );

  mdLines.push('', '## 三、逐项病灶诊断与上下文对齐');
  if (!enriched.length) {
    mdLines.push('\n> 当前无未通过项（`NO_ISSUES`），无需返修。');
  } else {
    for (const it of enriched) {
      const winLabel = Number.isFinite(it.start) && Number.isFinite(it.end) ? `\`${it.start}s–${it.end}s\`` : '`全段`';
      mdLines.push('', `### [${it.id}] ${it.severity} · ${it.source}（时间窗：${winLabel}）`);
      mdLines.push(`- **实测病症**：${it.symptom}`);
      if (it.spoken) mdLines.push(`- **对应口播原话（\`words.json\`）**：「${it.spoken}」`);
      if (it.matchedBeats.length) {
        mdLines.push('- **命中的剧本节拍**：');
        for (const b of it.matchedBeats) {
          mdLines.push(`  - \`${b.beatId}\` | 器物：${b.q2} | 因果：${b.q3} | 卡点：${b.q4}`);
        }
      }
      if (it.stripFile) mdLines.push(`- **局部 3 帧对照图（起/中/末）**：\`${it.stripFile}\`（动手改代码前必看）`);
      mdLines.push(`- **五层自诊指引**：${it.layerHint}`);
    }
  }

  if (circuitBreakerTripped) {
    mdLines.push(
      '',
      '## 四、🛑 熔断升级指令（已达 3 轮上限）',
      '- 本段已连续 3 轮 QA 失败，说明不是第 5 层参数问题，而是第 1–3 层视觉方案或节拍预算结构性失效。',
      '- **立即停止原地微调**，将本工单与 3 帧对照图上报总控，回到 `storyboard.md` 重设本段视觉隐喻与镜头方案后再重开。',
    );
  }

  fs.writeFileSync(mdPath, mdLines.join('\n') + '\n', 'utf8');
  return { ticketJson, jsonPath, mdPath };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const flags = parseArgs(process.argv);
  if (!flags.project || !flags.seg) {
    console.error('用法: node build_repair_ticket.mjs --project <project_dir> --seg <seg_XX> [--stillness <stillness.json>] [--tech <tech-qa.json>] [--determinism <determinism.json>] [--text-check <text.json>] [--out <dir>] [--no-frames]');
    process.exit(1);
  }
  const { ticketJson, mdPath, jsonPath } = buildRepairTicket({
    project: flags.project,
    segId: flags.seg,
    stillnessPath: flags.stillness || null,
    techPath: flags.tech || null,
    determinismPath: flags.determinism || null,
    textCheckPath: flags['text-check'] || null,
    outDir: flags.out || null,
    extractFrames: !flags['no-frames'],
    maxAttempts: Number(flags['max-attempts']) || 3,
  });
  console.log(`[repair_ticket] ${ticketJson.segId} -> status=${ticketJson.status} (attempt ${ticketJson.attempt}/${ticketJson.maxAttempts}, issues=${ticketJson.issues.length})`);
  console.log(`  MD  : ${mdPath}`);
  console.log(`  JSON: ${jsonPath}`);
  process.exit(ticketJson.circuitBreakerTripped ? 3 : (ticketJson.status === 'REPAIR_REQUIRED' ? 2 : 0));
}
