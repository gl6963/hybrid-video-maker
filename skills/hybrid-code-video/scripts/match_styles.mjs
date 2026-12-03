#!/usr/bin/env node
// match_styles.mjs — Step 2A 五维内容画像 + 三赛道全量（817+）视觉基因召回与候选真图拼板脚本
//
// 摒弃僵硬关键词查目录和盲截首屏：
//   1. 读取本地全量 style_catalog.json（缺失或传 --refresh 时自动调用 sync_catalog.mjs 同步三仓 817+ 风格）；
//   2. 从 --script <script_final.md> 自动推断（或由参数显式覆盖）5 维视觉画像：
//      ① 信息密度/字数承重 ② 叙事骨架 ③ 情绪温度 ④ 实证嵌屏需求 ⑤ 时长与渲染性价比；
//   3. 按 3 条强制差异化赛道从 817 库各召回 N 个高分候选（默认每道 3 个 = 9 个）：
//      - Track A (exact-fit)       精准契合稳妥派
//      - Track B (editorial-twist) 跨界破圈惊喜派（强制与赛道 A 类别错开，打破科技=黑蓝HUD刻板印象）
//      - Track C (lightweight-code) 高效量产/混搭派（优先 light-2d / hybrid-2.5d，适合中长片分段并行）
//   4. 仅下载这 9 个入围候选的高清 poster_url 并用 ffmpeg 拼成带编号标注的 candidates_board.png，
//      连同完整 candidates.json 与 candidates_brief.md 输出，供 Agent 读图终筛出《3 选 1 提案卡》。
//
// 用法:
//   node match_styles.mjs --script <01_input/script_final.md> --out <project>/qa/style_candidates
//                         [--catalog <path>] [--refresh] [--per-track 3]
//                         [--narrative <versus|timeline|explainer|review|story>]
//                         [--mood <calm|urgent|warm|sharp>] [--evidence <high|mid|low>]
//                         [--duration <sec>] [--query "<extra English/Chinese hints>"]

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DEFAULT_CATALOG_PATH, syncCatalog } from './sync_catalog.mjs';

function parseArgs(argv) {
  const f = { 'per-track': 3, refresh: false };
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

function inferProfile(scriptText, flags) {
  const clean = String(scriptText || '').replace(/\s+/g, ' ');
  const cjk = (clean.match(/[\u4e00-\u9fff]/g) || []).length;
  const nums = (clean.match(/\d+(?:\.\d+)?/g) || []).length;
  const estDur = Number(flags.duration) || Math.round((cjk / 260) * 60);

  // Infer narrative structure
  let narrative = flags.narrative;
  if (!narrative) {
    if (/(对比|vs|两家|一边|另一头|阵营|博弈|竞争|对手|刹车|监管)/i.test(clean)) narrative = 'versus';
    else if (/(先|然后|第[一二三]|历史|年前|时间线|演进|从.*到)/i.test(clean)) narrative = 'timeline';
    else if (/(价格|美元|元|省钱|套餐|划算|实测|对比|值不值)/i.test(clean)) narrative = 'review';
    else narrative = 'explainer';
  }

  // Infer mood
  let mood = flags.mood;
  if (!mood) {
    if (/(失控|危险|警报|越狱|急刹|炮轰|漏洞|危机|冲突|后背发凉)/i.test(clean)) mood = 'urgent';
    else if (/(历史|故事|人物|艺术|手绘|温和|日常|生活)/i.test(clean)) mood = 'warm';
    else if (/(算账|省钱|直接|干脆|真相|拆穿|算盘)/i.test(clean)) mood = 'sharp';
    else mood = 'calm';
  }

  // Infer evidence window need
  let evidence = flags.evidence;
  if (!evidence) {
    evidence = /(宣布|报道|公告|官网|新闻|上市|立法|国会|文件|数据|估值|研究)/i.test(clean) ? 'high' : 'mid';
  }

  const density = nums >= 10 || cjk >= 700 ? 'high' : (cjk >= 300 ? 'mid' : 'low');

  // Auto-extract domain topic tokens for semantic matching
  const topicHints = [];
  if (/(AI|模型|算力|芯片|代码|软件|算法|科技|互联网|OpenAI|Anthropic|Google)/i.test(clean)) {
    topicHints.push('ai', 'tech', 'code', 'system', 'network', 'terminal', 'hud', 'circuit', 'diagram', 'data', 'cyber', 'dashboard', 'monitor');
  }
  if (/(万亿|亿|美元|上市|IPO|估值|华尔街|融资|金融|账本|价格|商业|资本|市场)/i.test(clean)) {
    topicHints.push('finance', 'chart', 'ledger', 'news', 'editorial', 'documentary', 'newspaper', 'investigation', 'data', 'economy', 'briefing', 'ticker');
  }
  if (/(安全|漏洞|越狱|监管|立法|国会|警报|红线|刹车|风险|限制)/i.test(clean)) {
    topicHints.push('investigation', 'evidence', 'archive', 'blueprint', 'instrument', 'gauge', 'dossier', 'wireframe', 'redline', 'alert', 'control');
  }
  if (/(历史|地理|国家|战争|城市|文化|人物|传记)/i.test(clean)) {
    topicHints.push('map', 'history', 'documentary', 'archive', 'collage', 'print', 'woodcut', 'paper', 'editorial');
  }
  if (flags.query) {
    topicHints.push(...String(flags.query).toLowerCase().split(/[\s,;，；]+/).filter(Boolean));
  }

  return {
    cjk,
    estDur,
    density,
    narrative,
    mood,
    evidence,
    topicHints: [...new Set(topicHints)],
  };
}

function buildHaystack(e) {
  return [
    e.id, e.slug, e.title, e.title_cn, e.category, e.category_en,
    e.summary, e.summary_cn, ...(e.uses || []), ...(e.tech_tags || []),
    (e.prompt || '').slice(0, 600),
  ].join(' ').toLowerCase();
}

function scoreEntry(e, prof) {
  const hay = buildHaystack(e);
  let exact = 0;
  let twist = 0;
  let light = 0;

  // Exclude pure interactive games from video explainer tracks
  const isGame = e.category_en === 'Games' || e.category === 'interactive' || /\b(playable game|click to play|wasd|flappy|tetris|snake game|arcade game)\b/.test(hay);
  if (isGame) return { exact: -50, twist: -50, light: -50 };

  // Prefer entries with rich spec docs / real posters / curated quality
  const qualityBonus =
    (e.source === 'lemo-opuscar' ? 6.5 : 0) +
    (e.source === 'mg-styles-15' ? 5.5 : 0) +
    (e.source === 'awesome-opus5-5' && e.category === 'explainer' ? 4.5 : 0) +
    (e.source === 'awesome-opus5-5' && e.category === 'motion' ? 3.2 : 0) +
    (e.poster_url ? 2.0 : -5.0);

  // 1. Topic / semantic keyword overlap
  let topicHits = 0;
  for (const kw of prof.topicHints) {
    if (hay.includes(kw)) topicHits++;
  }
  exact += Math.min(18, topicHits * 2.4);

  // 2. Narrative fit
  if (prof.narrative === 'versus') {
    if (/(split|compare|versus|dual|tension|ledger|news|investigation|briefing|debate|scale|balance|hud|line art|wireframe|blueprint)/.test(hay)) exact += 7;
  } else if (prof.narrative === 'timeline') {
    if (/(timeline|history|chronicle|scroll|documentary|archive|map|evolution|editorial|film|tape)/.test(hay)) exact += 7;
  } else if (prof.narrative === 'review') {
    if (/(comparison|price|table|chart|infographic|clean|swiss|flat|vector|bento|product|dashboard|explainer)/.test(hay)) exact += 7;
  } else {
    if (/(explainer|diagram|mechanism|how .* works|blueprint|infographic|cutaway|architecture|isometric|visual)/.test(hay)) exact += 7;
  }

  // 3. Mood & Evidence fit
  if (prof.mood === 'urgent') {
    if (/(investigation|hud|dark|noir|crt|radar|telemetry|alert|editorial|caption news|red|contrast|dossier|control)/.test(hay)) exact += 5;
  } else if (prof.mood === 'calm') {
    if (/(minimal|clean|editorial|swiss|blueprint|line|vector|diagram|bauhaus|lighttable|architectural)/.test(hay)) exact += 5;
  } else if (prof.mood === 'warm') {
    if (/(paper|craft|sketch|watercolor|collage|book|warm|hand|cel|print|magazine|editorial)/.test(hay)) exact += 5;
  } else if (prof.mood === 'sharp') {
    if (/(swiss|graphic|type|kinetic|bold|contrast|caption|poster|bauhaus|line art|editorial)/.test(hay)) exact += 5;
  }

  if (prof.evidence === 'high') {
    if (/(documentary|investigation|archive|lighttable|news|briefing|evidence|screen|interface|editorial|newspaper|collage|dossier|report|data)/.test(hay)) {
      exact += 6;
      light += 4;
    }
  }

  // 4. Long-form video render feasibility penalty for heavy-3d on >90s videos
  if (prof.estDur > 90 && e.render_tier === 'heavy-3d') {
    exact -= 4;
    light -= 10;
  }

  // Track B (editorial-twist): deliberately elevate distinctive tactile / analog / editorial / graphic mediums!
  const twistMedium = /(printmaking|woodcut|risograph|collage|lighttable|blueprint|bauhaus|paper|newspaper|dossier|type|kinetic|cel|hand|sketch|film|tape|diagram|isometric|miniature|diorama|art deco|swiss|editorial|chalkboard|whiteboard|cutaway|mechanical|brass|vintage)/.test(hay);
  const clicheTech = /\b(cyberpunk|neon|matrix|synthwave|glowing grid)\b/.test(hay);
  twist = qualityBonus + (twistMedium ? 12 : 0) + Math.min(8, topicHits * 1.3) + (clicheTech ? -6 : 2);
  if (e.source === 'lemo-opuscar' || e.source === 'mg-styles-15') twist += 3;

  // Track C (lightweight-code): crisp readability, light-2d / hybrid-2.5d, high info density, clean typography
  const lightFit = e.render_tier === 'light-2d' ? 10 : (e.render_tier === 'hybrid-2.5d' ? 5 : -8);
  const crispType = /(vector|line art|flat|diagram|swiss|bauhaus|caption|briefing|ledger|infographic|chart|clean|minimal|explainer|svg|canvas|typography|editorial|grid)/.test(hay);
  light = qualityBonus + lightFit + (crispType ? 8 : 0) + Math.min(8, topicHits * 1.4);

  exact += qualityBonus;
  return { exact: +exact.toFixed(2), twist: +twist.toFixed(2), light: +light.toFixed(2) };
}

async function downloadFile(url, destPath, timeoutMs = 10000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ac.signal, headers: { 'User-Agent': 'hybrid-video-maker/1.2.0' } });
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 512) return false;
    fs.writeFileSync(destPath, buf);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function getSafeDrawtextPrefix() {
  const winFont = process.platform === 'win32'
    ? ['C:/Windows/Fonts/consola.ttf', 'C:/Windows/Fonts/arial.ttf'].find((p) => fs.existsSync(p))
    : null;
  const fontArg = winFont ? `fontfile='${winFont.replace(':', '\\:')}':` : '';
  const testExpr = `drawtext=${fontArg}text='TEST':x=8:y=8:fontsize=18:fontcolor=white`;
  const r = spawnSync('ffmpeg', ['-nostdin', '-hide_banner', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=64x36:d=0.04', '-vf', testExpr, '-frames:v', '1', '-f', 'null', '-'], { windowsHide: true });
  return r.status === 0 ? fontArg : null;
}

function escapeDrawtext(s) {
  return String(s).replace(/\\/g, '/').replace(/:/g, ' - ').replace(/'/g, '').replace(/%/g, 'pct');
}

const flags = parseArgs(process.argv);
const catalogPath = path.resolve(flags.catalog || DEFAULT_CATALOG_PATH);
const outDir = path.resolve(flags.out || path.join(process.cwd(), 'qa', 'style_candidates'));
const perTrack = Math.max(1, Math.min(5, Number(flags['per-track']) || 3));

let catalog;
if (flags.refresh || !fs.existsSync(catalogPath)) {
  catalog = await syncCatalog({ outPath: catalogPath });
} else {
  catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8').replace(/^\uFEFF/, ''));
}

let scriptText = '';
if (flags.script && fs.existsSync(flags.script)) {
  scriptText = fs.readFileSync(flags.script, 'utf8').replace(/^\uFEFF/, '');
}
const profile = inferProfile(scriptText, flags);

const scored = catalog.entries.map((e) => ({ entry: e, scores: scoreEntry(e, profile) }));

const pickedIds = new Set();
const trackACats = new Set();

function pickTop(key, count, { avoidCats = null, maxPerSource = 2 } = {}) {
  const sorted = [...scored].sort((a, b) => b.scores[key] - a.scores[key]);
  const out = [];
  const srcCounts = {};
  for (const item of sorted) {
    const e = item.entry;
    if (pickedIds.has(e.id) || item.scores[key] <= 0) continue;
    if (avoidCats && avoidCats.has(e.category_en)) continue;
    if ((srcCounts[e.source] || 0) >= maxPerSource) continue;
    out.push({ ...e, match_score: item.scores[key] });
    pickedIds.add(e.id);
    srcCounts[e.source] = (srcCounts[e.source] || 0) + 1;
    if (out.length >= count) break;
  }
  return out;
}

const trackA = pickTop('exact', perTrack, { maxPerSource: 2 });
for (const e of trackA) trackACats.add(e.category_en);
const trackB = pickTop('twist', perTrack, { avoidCats: trackACats, maxPerSource: 2 });
const trackC = pickTop('light', perTrack, { maxPerSource: 2 });

const tracks = [
  { key: 'A_exact_fit', label: 'Track A: Exact Fit', cn: '赛道 A · 精准契合稳妥派', items: trackA },
  { key: 'B_editorial_twist', label: 'Track B: Editorial Twist', cn: '赛道 B · 跨界破圈惊喜派', items: trackB },
  { key: 'C_lightweight_code', label: 'Track C: Lightweight Code', cn: '赛道 C · 轻量高效量产派', items: trackC },
];

fs.mkdirSync(path.join(outDir, 'posters'), { recursive: true });
const allShortlisted = tracks.flatMap((tr, ti) =>
  tr.items.map((item, idx) => ({
    slot: `${String.fromCharCode(65 + ti)}${idx + 1}`,
    track: tr.key,
    track_cn: tr.cn,
    ...item,
  }))
);

console.log(`\n=== Hybrid Code-Video Style Matcher (catalog=${catalog.total} styles) ===`);
console.log(`Profile: cjk=${profile.cjk}, estDur=${profile.estDur}s, density=${profile.density}, narrative=${profile.narrative}, mood=${profile.mood}, evidence=${profile.evidence}`);

// Download posters in parallel (10s timeout each)
const fontArg = getSafeDrawtextPrefix();
const tileFiles = [];
await Promise.all(
  allShortlisted.map(async (c, i) => {
    const ext = path.extname(new URL(c.poster_url || 'https://x/a.webp').pathname) || '.webp';
    const rawFile = path.join(outDir, 'posters', `${c.slot}_${c.slug}${ext}`);
    const tileFile = path.join(outDir, 'posters', `_tile_${String(i).padStart(2, '0')}.png`);
    const ok = c.poster_url ? await downloadFile(c.poster_url, rawFile, 10000) : false;
    c.local_poster = ok ? rawFile : null;

    const labelTxt = escapeDrawtext(`${c.slot} | ${c.id} (${c.render_tier})`);
    const drawOp = fontArg !== null
      ? `,drawtext=${fontArg}text='${labelTxt}':x=12:y=12:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.72:boxborderw=6`
      : '';
    if (ok) {
      const r = spawnSync(
        'ffmpeg',
        ['-nostdin', '-hide_banner', '-v', 'error', '-y', '-i', rawFile, '-frames:v', '1',
         '-vf', `scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2:color=0x13161c${drawOp}`,
         tileFile],
        { windowsHide: true }
      );
      if (r.status === 0 && fs.existsSync(tileFile)) {
        tileFiles[i] = tileFile;
        return;
      }
    }
    // Fallback placeholder tile if poster failed
    spawnSync(
      'ffmpeg',
      ['-nostdin', '-hide_banner', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x181c24:s=640x360:d=0.04',
       '-frames:v', '1', ...(drawOp ? ['-vf', drawOp.slice(1)] : []), tileFile],
      { windowsHide: true }
    );
    tileFiles[i] = tileFile;
  })
);

// Stitch 3xN board (each row = 1 track!)
const validTiles = tileFiles.filter(Boolean);
const boardPath = path.join(outDir, 'candidates_board.png');
if (validTiles.length > 0) {
  const cols = perTrack;
  const rows = Math.ceil(validTiles.length / cols);
  const ffArgs = ['-nostdin', '-hide_banner', '-v', 'error', '-y'];
  for (const tf of validTiles) ffArgs.push('-i', tf);
  const fc =
    validTiles.map((_, i) => `[${i}:v]`).join('') +
    `concat=n=${validTiles.length}:v=1:a=0,tile=${cols}x${rows}:padding=10:margin=10:color=0x0b0d10[out]`;
  ffArgs.push('-filter_complex', fc, '-map', '[out]', '-frames:v', '1', boardPath);
  spawnSync('ffmpeg', ffArgs, { windowsHide: true });
  for (const tf of validTiles) { try { fs.rmSync(tf, { force: true }); } catch {} }
}

const jsonOut = path.join(outDir, 'candidates.json');
fs.writeFileSync(jsonOut, JSON.stringify({ profile, catalogTotal: catalog.total, board: boardPath, tracks, candidates: allShortlisted }, null, 2) + '\n', 'utf8');

// Markdown brief for director agent
const mdLines = [
  `# Step 2A 候选风格召回清单（全量库 ${catalog.total} 风格）`,
  ``,
  `- **内容画像**：汉字约 \`${profile.cjk}\` · 预估时长 \`${profile.estDur}s\` · 密度 \`${profile.density}\` · 叙事 \`${profile.narrative}\` · 情绪 \`${profile.mood}\` · 实证需求 \`${profile.evidence}\``,
  `- **预览拼板**：\`${boardPath}\`（每行对应一条赛道，共 ${allShortlisted.length} 个候选）`,
  ``,
];
for (const tr of tracks) {
  mdLines.push(`## ${tr.cn}`);
  for (const c of allShortlisted.filter((x) => x.track === tr.key)) {
    const nameStr = c.title_cn ? `${c.title_cn} (${c.title})` : c.title;
    mdLines.push(`- **[${c.slot}] \`${c.id}\`** · ${nameStr} | \`${c.category}\` | \`${c.render_tier}\` | score=\`${c.match_score}\``);
    mdLines.push(`  - 简介：${c.summary_cn || c.summary || '（见原 Prompt）'}`);
    mdLines.push(`  - 原片直链：${c.video_url}`);
    if (c.spec_url) mdLines.push(`  - 规范/提示词：${c.spec_url}`);
  }
  mdLines.push('');
}
const mdOut = path.join(outDir, 'candidates_brief.md');
fs.writeFileSync(mdOut, mdLines.join('\n'), 'utf8');

for (const tr of tracks) {
  console.log(`\n${tr.cn}:`);
  for (const c of allShortlisted.filter((x) => x.track === tr.key)) {
    console.log(`  [${c.slot}] ${c.id.padEnd(28)} | ${(c.title_cn || c.title).slice(0, 26).padEnd(26)} | ${c.render_tier.padEnd(11)} | score=${c.match_score}`);
  }
}
console.log(`\n[OK] Board -> ${boardPath}`);
console.log(`[OK] Brief -> ${mdOut}`);
console.log(`[OK] JSON  -> ${jsonOut}`);
