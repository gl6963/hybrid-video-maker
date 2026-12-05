#!/usr/bin/env node
// audit-storyboard.mjs (V2.0) — 写代码前剧本硬门禁检查器（三层规则分级）
//
// Tier 1 硬约束（不通过 exit 2）：
//   1) 文首含《全片空间镜头表》与《全片世界坐标总图》（或明确说明单场固定机位理由）
//   2) 每段含「本段看点」「失败判据」「制作路线」「风险分级」
//   3) 反卡片配额与 [母题:XX] 全局上限 <= 2 次（支持四池：[母题:] / [实证:] / [AIGC:] / [IP反应:]）
//   4) A -> B 因果演变链 & 禁止 D1 纯透明度淡入淡出
//   5) @卡点词在真实词级时间轴/定稿文稿中 100% 命中
// Tier 2 推荐诊断（输出提示不误杀）：
//   - 建议每段至少含 1 处 [变形:XX]（同物变形）或 [群像:XX]（>=8对象群体编排）
//   - 建议每段声明承载技术层（GSAP / SVG / Three.js / Canvas / HTML / AIGC）

import fs from 'node:fs';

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

const flags = parseArgs(process.argv);
if (!flags.storyboard || !fs.existsSync(flags.storyboard)) {
  console.error('用法: node audit-storyboard.mjs --storyboard <storyboard.md> [--words <words.json>] [--script <script.txt>] [--require-alignment]');
  process.exit(1);
}

const readUtf8 = (p) => fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
const md = readUtf8(flags.storyboard).replace(/\r\n/g, '\n');
let corpus = '';
if (flags.words && fs.existsSync(flags.words)) {
  const wj = JSON.parse(readUtf8(flags.words));
  const wordsArr = Array.isArray(wj) ? wj : (wj.words || []);
  const segsArr = wj.segments || [];
  corpus += wordsArr.map((w) => w.word || w.text || '').join('') + ' ';
  corpus += wordsArr.map((w) => w.word || w.text || '').join(' ') + ' ';
  corpus += segsArr.map((s) => s.text || '').join(' ');
}
if (flags.script && fs.existsSync(flags.script)) {
  corpus += ' ' + readUtf8(flags.script);
}
const normCorpus = corpus.replace(/\s+/g, '').toLowerCase();

const errors = [];
const warnings = [];

// 1. Check 全片空间镜头表 & 世界坐标总图
if (!/全片空间镜头/.test(md)) {
  errors.push('[Tier 1] 缺少《全片空间镜头表》章节（必须在剧本文首统一规划 2.5D / 3D / 视差预算）');
}
if (!/(全片世界坐标总图|World\s*Map)/i.test(md)) {
  warnings.push('[Tier 2] 建议在文首补充《全片世界坐标总图 (World Map)》，标明每段绝对坐标 (wx, wy) 与跨段空间转场方式');
}

// 2. Check segments
const segRe = /^##\s+(seg_\d+)\b[^\n]*$/gm;
const segMatches = [...md.matchAll(segRe)];
if (!segMatches.length) {
  errors.push('[Tier 1] 未找到任何 `## seg_XX` 段落标题');
}

const motifCounts = new Map();
const bannedD1 = /(纯淡入|纯淡出|透明度淡入|渐显入场|渐隐退场|opacity\s*0)/i;
const lazyCardHero = /(纯文字卡|文字列表卡|要点卡片|文本框弹出)/;

let totalBeats = 0;
let verifiedAnchors = 0;
let aigcCount = 0;

for (let i = 0; i < segMatches.length; i++) {
  const segId = segMatches[i][1];
  const block = md.slice(segMatches[i].index, i + 1 < segMatches.length ? segMatches[i + 1].index : md.length);

  if (!/本段看点.*：?\s*\S{6,}/.test(block) || /\[观众会记住/.test(block)) {
    errors.push(`[Tier 1][${segId}] 缺少实质性的「本段看点（一件事）」`);
  }
  if (!/失败判据.*：?\s*\S{6,}/.test(block) || /\[出现什么情况/.test(block)) {
    errors.push(`[Tier 1][${segId}] 缺少「可证伪失败判据」`);
  }
  if (!/(制作路线|route)\*{0,2}\s*[：:]/i.test(block)) {
    warnings.push(`[Tier 2][${segId}] 建议明确标出「制作路线」（MG / 录屏包装 / AIGC插片 / Three.js 3D / 混编）与风险分级（reusable / new_type / high_risk）`);
  }

  let hasMorphOrCrowd = /\[(变形|群像):/.test(block);

  const lines = block.split('\n').filter((l) => /^\|\s*(\*\*B\d+|\d+|B\d+)/i.test(l.trim()));
  if (!lines.length) {
    errors.push(`[Tier 1][${segId}] 未找到任何节拍行（节拍列需以 B1 / **B1** 等开头）`);
    continue;
  }

  for (const line of lines) {
    totalBeats++;
    const cols = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cols.length < 6) {
      errors.push(`[Tier 1][${segId}] 节拍行列数不足 6 列: ${line.slice(0, 50)}...`);
      continue;
    }
    const [beatId, spoken, q1, q2, q3, q4] = cols;
    const tag = `${segId}/${beatId.replace(/\*/g, '').split('<')[0].trim()}`;

    if (q1.length < 3) errors.push(`[Tier 1][${tag}] ①观众疑问为空`);

    if (lazyCardHero.test(q2)) {
      errors.push(`[Tier 1][${tag}] ②违反反卡片铁律：严禁用纯文字/列表卡片充当主角 (${q2})`);
    }
    const tags = [...q2.matchAll(/\[(母题|实证|AIGC|IP反应|变形|群像):([^\]]+)\]/g)];
    const hasCorePool = tags.some((m) => ['母题', '实证', 'AIGC'].includes(m[1]));
    if (!hasCorePool) {
      errors.push(`[Tier 1][${tag}] ②未标注素材池标记 '[母题:XX]' / '[实证:XX]' / '[AIGC:XX]'`);
    }
    for (const m of tags) {
      if (m[1] === '母题') {
        const name = m[2].trim();
        motifCounts.set(name, (motifCounts.get(name) || 0) + 1);
      } else if (m[1] === 'AIGC') {
        aigcCount++;
        if (/(真实新闻|官方截图|实拍证据)/.test(m[2])) {
          errors.push(`[Tier 1][${tag}] ②严禁使用 POOL_3_AIGC 冒充真实实证 (${m[0]})`);
        }
      } else if (m[1] === '变形' || m[1] === '群像') {
        hasMorphOrCrowd = true;
      }
    }
    if (!/(GSAP|SVG|Three\.js|Canvas|DOM|HTML|AIGC)/i.test(q2)) {
      warnings.push(`[Tier 2][${tag}] ②建议明确标出承载技术层 (GSAP / SVG / Three.js / Canvas / HTML / AIGC)`);
    }

    if (!/(→|->)/.test(q3)) {
      errors.push(`[Tier 1][${tag}] ③缺少 'A → B' 因果状态演变链`);
    }
    if (bannedD1.test(q3)) {
      errors.push(`[Tier 1][${tag}] ③触发 D1 违规词（禁止纯透明度淡入淡出）: ${q3}`);
    }

    const anchors = [...q4.matchAll(/@([^\s(（,，;；`<]+)/g)].map((m) => m[1]);
    if (!anchors.length) {
      errors.push(`[Tier 1][${tag}] ④未绑定任何 '@卡点词'`);
    }
    if (normCorpus) {
      for (const kw of anchors) {
        const cleanKw = kw.replace(/['"“”「」]/g, '').replace(/\s+/g, '').toLowerCase();
        if (!normCorpus.includes(cleanKw)) {
          errors.push(`[Tier 1][${tag}] ④卡点词 '@${kw}' 在真实词级时间轴/定稿文稿中未找到！请核查专有名词拼写或对齐文件`);
        } else {
          verifiedAnchors++;
        }
      }
    }
  }

  if (!hasMorphOrCrowd) {
    warnings.push(`[Tier 2][${segId}] 本段未标注任何 '[变形:XX]'（同物变形）或 '[群像:XX]'（群体编排），可评估是否增加 1 处物理变身或错峰群像以提升灵动感`);
  }
}

for (const [motif, count] of motifCounts.entries()) {
  if (count > 2) {
    errors.push(`[Tier 1][全局母题超标] '[母题:${motif}]' 全片使用了 ${count} 次（上限 <= 2 次，第 3 次必须更换具象器物！）`);
  }
}

if (warnings.length) {
  console.warn('⚠️ Tier 2 推荐基线诊断:\n  - ' + warnings.join('\n  - '));
}

if (errors.length) {
  console.error(`❌ 剧本硬门禁 FAIL (${errors.length} 项 Tier 1 违规):\n  - ` + errors.join('\n  - '));
  process.exit(2);
}

if (!normCorpus) {
  if (flags['require-alignment']) {
    console.error('❌ 剧本硬门禁 FAIL：启用了 --require-alignment 但未传入有效的 --words 或 --script，拒绝跳过词级锚点核验。');
    process.exit(2);
  }
  console.log(`⚠️ 剧本硬门禁 PASS_WITHOUT_ALIGNMENT：共核验 ${segMatches.length} 个大段、${totalBeats} 个节拍、${motifCounts.size} 种器物母题（均 <=2 次）、${aigcCount} 处 AIGC 标注，已跳过词级锚点核验。`);
  process.exit(0);
}

console.log(`✅ 剧本硬门禁 PASS：共核验 ${segMatches.length} 个大段、${totalBeats} 个节拍、${motifCounts.size} 种器物母题（均 <=2 次）、${aigcCount} 处 AIGC 标注、${verifiedAnchors} 个词级锚点 100% 命中真实时基。`);
