#!/usr/bin/env node
// match_styles.mjs (V1.3) — 内容需求 × 视觉设计（6 维 Visual DNA）双轴正交匹配引擎
//
// 核心升级（解决纯文本关键词撞库导致竖屏/比特币/搞笑卡通混入的顽疾）：
//   1. 全局硬过滤：默认 --aspect 16:9（基于封面真实像素宽高，直接拦截 9:16 竖屏废候选）、
//      支持 --exclude-register / --exclude-form / --ground / --temp 全局视觉约束；
//   2. 导演三方向双轴检索：支持通过 --track-a / --track-b / --track-c（或 --tracks-json）显式指定
//      每条赛道的 色调(ground/temp) + 呈现形式(forms) + 气场(registers) + 关键词，
//      未传时按文稿题材自动生成 3 个在「明暗基底 × 色温 × 呈现媒介」上显著拉开梯度的视觉方向；
//   3. Pillow 安全解帧动态 WebP，消灭 mg-styles-15 封面占位黑块，每格标注完整 Visual DNA 徽章。
//
// 用法:
//   node match_styles.mjs --script <script_final.md> --out <dir>
//     [--aspect 16:9|9:16|any] [--exclude-register playful] [--exclude-form ui-hud]
//     [--ground light|dark|mid|any] [--temp warm|cool|mono|vivid|any]
//     [--track-a "label=...;ground=light-paper,mid;temp=warm;forms=editorial-collage,archival-doc;registers=prestigious"]
//     [--track-b "..."] [--track-c "..."] [--tracks-json <spec.json>]
//     [--per-track 3] [--refresh] [--query "<extra hints>"]

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CATALOG_PATH, syncCatalog } from './sync_catalog.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROBE_PY = path.join(__dirname, '_probe_posters.py');

function parseArgs(argv) {
  const f = { 'per-track': 3, aspect: '16:9', refresh: false };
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

function splitList(val) {
  if (!val) return [];
  return String(val).split(/[,，]/).map((s) => s.trim().toLowerCase()).filter(Boolean);
}

function parseTrackSpec(raw, fallbackLabel) {
  const spec = { label: fallbackLabel, ground: [], temp: [], forms: [], registers: [], keywords: [] };
  for (const part of String(raw || '').split(/[;；]/)) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim().toLowerCase();
    const v = part.slice(idx + 1).trim();
    if (k === 'label') spec.label = v;
    else if (k === 'ground') spec.ground = splitList(v);
    else if (k === 'temp') spec.temp = splitList(v);
    else if (k === 'forms' || k === 'form') spec.forms = splitList(v);
    else if (k === 'registers' || k === 'register') spec.registers = splitList(v);
    else if (k === 'keywords' || k === 'kw') spec.keywords = splitList(v);
  }
  return spec;
}

function autoPlanProfileAndTracks(scriptText, flags) {
  const clean = String(scriptText || '').replace(/\s+/g, ' ');
  const cjk = (clean.match(/[\u4e00-\u9fff]/g) || []).length;
  const estDur = Number(flags.duration) || Math.round((Math.max(cjk, 120) / 260) * 60);

  // Detect domain archetype
  const isHumanities = /(文学|诺贝尔|作家|小说|诗歌|历史|传记|艺术|手稿|书页|故乡|流亡|授奖词|电影|哲学|美学|文化)/i.test(clean);
  const isTechFinance = /(AI|模型|算力|芯片|上市|IPO|估值|华尔街|融资|监管|立法|科技|OpenAI|Anthropic|算法|商业)/i.test(clean);
  const isReview = /(价格|美元|元|省钱|套餐|实测|对比|值不值|评测|攻略|教程)/i.test(clean);
  const isSerious = isHumanities || /(安全|漏洞|危机|监管|战争|创伤|深度|复盘|真相|调查)/i.test(clean);

  const excludeRegisters = new Set(splitList(flags['exclude-register']));
  if (!flags['exclude-register'] && isSerious) {
    excludeRegisters.add('playful');
  }
  const excludeForms = new Set(splitList(flags['exclude-form']));

  let domain = 'general';
  let defaultTracks;

  if (isHumanities) {
    domain = 'humanities-literature';
    defaultTracks = [
      {
        key: 'A',
        label: 'A · 书卷纸媒拼贴风（暖米亮底 × 拼贴/档案）',
        ground: ['light-paper', 'mid'],
        temp: ['warm', 'neutral'],
        forms: ['editorial-collage', 'archival-doc'],
        registers: ['prestigious'],
        keywords: ['vintage', 'collage', 'paper', 'archive', 'lighttable', 'book', 'editorial', 'letterpress', 'magazine'],
      },
      {
        key: 'B',
        label: 'B · 古典雕版手艺风（亮底/单色 × 版画/手绘/排版）',
        ground: ['light-paper', 'crisp-white'],
        temp: ['warm', 'mono'],
        forms: ['handcrafted-art', 'typography'],
        registers: ['prestigious'],
        keywords: ['engraving', 'woodcut', 'watercolor', 'ink', 'sketch', 'calligraphy', 'book', 'print', 'bauhaus', 'swiss'],
      },
      {
        key: 'C',
        label: 'C · 胶片纪实/现代杂志风（暗底/高反差 × 档案/纪实）',
        ground: ['dark', 'mid'],
        temp: ['mono', 'warm', 'cool'],
        forms: ['archival-doc', 'data-journalism', 'typography'],
        registers: ['cinematic', 'prestigious', 'analytical'],
        keywords: ['newsreel', 'documentary', 'film', 'noir', 'dither', 'monochrome', 'portrait', 'timeline', 'caption'],
      },
    ];
  } else if (isTechFinance) {
    domain = 'tech-finance-analysis';
    defaultTracks = [
      {
        key: 'A',
        label: 'A · 硬核数据新闻与证据风（高反差/暗底 × 数据新闻/调查）',
        ground: ['dark', 'mid'],
        temp: ['cool', 'warm', 'mono'],
        forms: ['data-journalism', 'archival-doc', 'diagram-mechanical'],
        registers: ['analytical', 'cinematic'],
        keywords: ['caption-news', 'investigation', 'briefing', 'ledger', 'chart', 'satellite', 'hud', 'diagram', 'wireframe'],
      },
      {
        key: 'B',
        label: 'B · 破圈工程图纸/档案台风（亮底/蓝图 × 机械线稿/拼贴）',
        ground: ['light-paper', 'crisp-white', 'mid'],
        temp: ['warm', 'cool'],
        forms: ['diagram-mechanical', 'editorial-collage', 'handcrafted-art'],
        registers: ['prestigious', 'analytical'],
        keywords: ['blueprint', 'lighttable', 'line-art', 'cutaway', 'bauhaus', 'swiss', 'vintage-collage', 'engraving'],
      },
      {
        key: 'C',
        label: 'C · 现代极简矢量/微距立体风（清爽排版 × 矢量/2.5D）',
        ground: ['crisp-white', 'light-paper', 'dark'],
        temp: ['cool', 'neutral', 'mono'],
        forms: ['typography', 'diagram-mechanical', '3d-diorama'],
        registers: ['analytical', 'cinematic'],
        keywords: ['minimal', 'vector', 'isometric', 'swiss', 'typography', 'clean', 'explainer', '3d'],
      },
    ];
  } else if (isReview) {
    domain = 'product-review-explainer';
    defaultTracks = [
      {
        key: 'A',
        label: 'A · 瑞士网格清爽评测风（极简白底 × 矢量/数据）',
        ground: ['crisp-white', 'light-paper'],
        temp: ['cool', 'neutral'],
        forms: ['diagram-mechanical', 'data-journalism', 'typography'],
        registers: ['analytical'],
        keywords: ['flat-vector', 'swiss', 'bauhaus', 'clean', 'chart', 'comparison', 'explainer', 'line-art'],
      },
      {
        key: 'B',
        label: 'B · 杂志拼贴编辑部风（暖纸底 × 拼贴/手绘）',
        ground: ['light-paper', 'mid'],
        temp: ['warm'],
        forms: ['editorial-collage', 'handcrafted-art'],
        registers: ['prestigious', 'analytical'],
        keywords: ['editorial', 'collage', 'paper', 'sketch', 'whiteboard', 'magazine'],
      },
      {
        key: 'C',
        label: 'C · 暗黑科技拆解风（暗底 × 界面/2.5D）',
        ground: ['dark'],
        temp: ['cool', 'vivid'],
        forms: ['ui-hud', '3d-diorama', 'diagram-mechanical'],
        registers: ['analytical', 'cinematic'],
        keywords: ['hud', 'dashboard', 'isometric', 'terminal', 'dark', 'glass'],
      },
    ];
  } else {
    domain = 'general-explainer';
    defaultTracks = [
      {
        key: 'A',
        label: 'A · 精准信息图解风（亮底/中调 × 线稿/数据）',
        ground: ['light-paper', 'crisp-white'],
        temp: ['neutral', 'cool'],
        forms: ['diagram-mechanical', 'data-journalism'],
        registers: ['analytical'],
        keywords: ['explainer', 'diagram', 'line-art', 'infographic', 'vector'],
      },
      {
        key: 'B',
        label: 'B · 质感手艺/拼贴风（暖米底 × 版画/拼贴）',
        ground: ['light-paper', 'mid'],
        temp: ['warm'],
        forms: ['editorial-collage', 'handcrafted-art'],
        registers: ['prestigious'],
        keywords: ['collage', 'engraving', 'paper', 'editorial', 'watercolor'],
      },
      {
        key: 'C',
        label: 'C · 电影感暗调叙事风（暗底 × 档案/立体）',
        ground: ['dark'],
        temp: ['cool', 'mono'],
        forms: ['archival-doc', '3d-diorama', 'typography'],
        registers: ['cinematic'],
        keywords: ['documentary', 'noir', 'film', '3d', 'typography'],
      },
    ];
  }

  // Override with --tracks-json or --track-a / --track-b / --track-c if supplied
  let tracks = defaultTracks;
  if (flags['tracks-json'] && fs.existsSync(flags['tracks-json'])) {
    const custom = JSON.parse(fs.readFileSync(flags['tracks-json'], 'utf8').replace(/^\uFEFF/, ''));
    if (Array.isArray(custom) && custom.length) {
      tracks = custom.map((t, i) => ({
        key: String.fromCharCode(65 + i),
        label: t.label || `Track ${String.fromCharCode(65 + i)}`,
        ground: (t.ground || []).map((s) => s.toLowerCase()),
        temp: (t.temp || []).map((s) => s.toLowerCase()),
        forms: (t.forms || []).map((s) => s.toLowerCase()),
        registers: (t.registers || []).map((s) => s.toLowerCase()),
        keywords: (t.keywords || []).map((s) => s.toLowerCase()),
      }));
    }
  } else {
    if (flags['track-a']) tracks[0] = { key: 'A', ...parseTrackSpec(flags['track-a'], tracks[0].label) };
    if (flags['track-b']) tracks[1] = { key: 'B', ...parseTrackSpec(flags['track-b'], tracks[1].label) };
    if (flags['track-c']) tracks[2] = { key: 'C', ...parseTrackSpec(flags['track-c'], tracks[2].label) };
  }

  const globalQuery = splitList(String(flags.query || '').replace(/\s+/g, ','));

  return {
    cjk,
    estDur,
    domain,
    aspect: String(flags.aspect || '16:9').toLowerCase(),
    globalGround: String(flags.ground || 'any').toLowerCase(),
    globalTemp: String(flags.temp || 'any').toLowerCase(),
    excludeRegisters: [...excludeRegisters],
    excludeForms: [...excludeForms],
    requireVideo: !flags['allow-prompt-only'],
    globalQuery,
    tracks,
  };
}

function groundMatches(actual, wantedList) {
  if (!wantedList.length) return false;
  for (const w of wantedList) {
    if (w === 'light' && (actual === 'light-paper' || actual === 'crisp-white')) return true;
    if (w === actual) return true;
  }
  return false;
}

function passesHardFilters(e, prof) {
  if (!e.poster_url) return false;
  // Require a verified downloadable MP4 by default so every candidate on the 9-grid can actually be fetched & inspected!
  if (prof.requireVideo && (!e.has_direct_video || !e.video_url)) {
    return false;
  }
  const hay = `${e.category} ${e.category_en} ${e.summary} ${e.prompt || ''}`.toLowerCase();
  if (e.category_en === 'Games' || e.category === 'interactive' || /\b(playable game|click to play|wasd|flappy|tetris|snake game|arcade game)\b/.test(hay)) {
    return false;
  }
  const v = e.visual || {};
  // Hard aspect filter (default 16:9 drops all 9:16 vertical videos!)
  if (prof.aspect !== 'any' && v.aspect && v.aspect !== prof.aspect) {
    return false;
  }
  // Hard register exclusions (e.g. exclude playful cartoons on serious topics!)
  if (prof.excludeRegisters.includes(v.register)) {
    return false;
  }
  // Hard form exclusions (if primary form is excluded)
  if (prof.excludeForms.length && v.forms?.[0] && prof.excludeForms.includes(v.forms[0])) {
    return false;
  }
  // Optional global ground / temp locks
  if (prof.globalGround !== 'any' && !groundMatches(v.ground, [prof.globalGround])) {
    return false;
  }
  if (prof.globalTemp !== 'any' && v.temp !== prof.globalTemp) {
    return false;
  }
  // Domain sanity: drop obvious crypto/bitcoin toys & SaaS ad teasers when doing humanities/literature
  if (prof.domain === 'humanities-literature' && /(\bbitcoin\b|\bcrypto\b|\bblockchain\b|\bnft\b|\bsolana\b|trading bot|\bmemecoin\b|\bsaas\b|product launch|hype teaser|ads campaign|chatgpt ads|your product|product ui)/i.test(hay)) {
    return false;
  }
  return true;
}

function scoreForTrack(e, track, prof) {
  const v = e.visual || {};
  const hay = [
    e.id, e.slug, e.title, e.title_cn, e.category, e.category_en,
    e.summary, e.summary_cn, ...(e.uses || []), ...(e.tech_tags || []),
    (e.prompt || '').slice(0, 600),
  ].join(' ').toLowerCase();

  let score = 0;

  // 1. Visual DNA match (60% of total weight!)
  // Presentation form match
  const forms = v.forms || [];
  if (track.forms.length) {
    if (track.forms.includes(forms[0])) score += 18;
    else if (forms[1] && track.forms.includes(forms[1])) score += 11;
    else score -= 4;
  }

  // Ground (light vs dark) match — verified by real pixels!
  if (track.ground.length) {
    if (groundMatches(v.ground, track.ground)) score += 12;
    else score -= 4;
  }

  // Color temperature match — verified by real pixels!
  if (track.temp.length) {
    if (track.temp.includes(v.temp)) score += 9;
    else if (v.temp === 'neutral') score += 2;
    else score -= 2;
  }

  // Register (prestige / analytical / cinematic / playful) match
  if (track.registers.length) {
    if (track.registers.includes(v.register)) score += 11;
    else score -= 3;
  }

  // 2. Evidence & long-form code feasibility
  if (v.evidence_fit === 'high') score += 4;
  else if (v.evidence_fit === 'low') score -= 4;

  if (prof.estDur > 90 && e.render_tier === 'heavy-3d') score -= 6;
  if (e.render_tier === 'light-2d') score += 2.5;

  // 3. Gentle tie-breaker only (do NOT let curated repos bury 700+ awesome-opus5-5 gems!)
  if (e.source === 'lemo-opuscar') score += 1.0;
  else if (e.source === 'mg-styles-15') score += 1.0;
  else if (e.source === 'awesome-opus5-5' && e.category === 'explainer') score += 0.8;
  else if (e.source === 'awesome-opus5-5' && e.category === 'motion') score += 0.5;

  // 4. Semantic keyword reinforcement (capped & word-bounded so a single keyword or slug never overpowers Visual DNA)
  let kwHits = 0;
  for (const kw of track.keywords) {
    const re = /^[a-z0-9-]+$/i.test(kw) ? new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i') : null;
    if (re ? re.test(hay) : hay.includes(kw)) kwHits++;
  }
  let gHits = 0;
  for (const kw of prof.globalQuery) if (hay.includes(kw)) gHits++;
  score += Math.min(7, kwHits * 1.8) + Math.min(6, gHits * 1.5);

  return +score.toFixed(2);
}

async function downloadFile(url, destPath, timeoutMs = 12000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ac.signal, redirect: 'follow', headers: { 'User-Agent': 'hybrid-video-maker/1.3.0' } });
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 256) return false;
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
  if (catalog.schemaVersion !== '1.3.1' || !catalog.entries?.[0]?.visual || typeof catalog.entries?.[0]?.has_direct_video !== 'boolean') {
    console.log('[match_styles] upgrading catalog to v1.3.1 (6D Visual DNA + verified MP4 filter)...');
    catalog = await syncCatalog({ outPath: catalogPath });
  }
}

let scriptText = '';
if (flags.script && fs.existsSync(flags.script)) {
  scriptText = fs.readFileSync(flags.script, 'utf8').replace(/^\uFEFF/, '');
}
const profile = autoPlanProfileAndTracks(scriptText, flags);

// Step 1: Apply hard filters first!
const eligible = catalog.entries.filter((e) => passesHardFilters(e, profile));
console.log(`\n=== Hybrid Code-Video Dual-Axis Style Matcher (v1.3) ===`);
console.log(`Catalog: ${catalog.total} total -> ${eligible.length} eligible after hard filters (aspect=${profile.aspect}, exclude_reg=[${profile.excludeRegisters.join(',')}], domain=${profile.domain})`);

// Step 2: Score & pick per track with cross-track uniqueness + source diversity
const pickedIds = new Set();
const trackResults = [];

for (const tr of profile.tracks) {
  const ranked = eligible
    .map((e) => ({ entry: e, score: scoreForTrack(e, tr, profile) }))
    .sort((a, b) => b.score - a.score);

  const chosen = [];
  const srcCounts = {};
  const form0Counts = {};
  for (const r of ranked) {
    const e = r.entry;
    if (pickedIds.has(e.id)) continue;
    // Encourage visual variety within each row (max 2 from same source, max 2 with same primary form if pool allows)
    if ((srcCounts[e.source] || 0) >= 2 && chosen.length < perTrack) continue;
    const f0 = e.visual?.forms?.[0] || 'other';
    if ((form0Counts[f0] || 0) >= 2 && ranked.length > 20) continue;
    chosen.push({ ...e, match_score: r.score });
    pickedIds.add(e.id);
    srcCounts[e.source] = (srcCounts[e.source] || 0) + 1;
    form0Counts[f0] = (form0Counts[f0] || 0) + 1;
    if (chosen.length >= perTrack) break;
  }
  // Backfill if strict diversity prevented filling perTrack
  if (chosen.length < perTrack) {
    for (const r of ranked) {
      if (pickedIds.has(r.entry.id)) continue;
      chosen.push({ ...r.entry, match_score: r.score });
      pickedIds.add(r.entry.id);
      if (chosen.length >= perTrack) break;
    }
  }
  trackResults.push({ ...tr, items: chosen });
}

fs.mkdirSync(path.join(outDir, 'posters'), { recursive: true });
const allShortlisted = trackResults.flatMap((tr) =>
  tr.items.map((item, idx) => ({
    slot: `${tr.key}${idx + 1}`,
    track_key: tr.key,
    track_label: tr.label,
    ...item,
  }))
);

// Step 3: Download posters & convert safely via Pillow (handles animated WebP!) -> ffmpeg labeled 640x360 tiles
const fontArg = getSafeDrawtextPrefix();
const tileFiles = [];
await Promise.all(
  allShortlisted.map(async (c, i) => {
    const ext = path.extname(new URL(c.poster_url || 'https://x/a.webp').pathname) || '.webp';
    const rawFile = path.join(outDir, 'posters', `${c.slot}_${c.slug}${ext}`);
    const staticPng = path.join(outDir, 'posters', `_static_${String(i).padStart(2, '0')}.png`);
    const tileFile = path.join(outDir, 'posters', `_tile_${String(i).padStart(2, '0')}.png`);
    const ok = c.poster_url ? await downloadFile(c.poster_url, rawFile, 12000) : false;
    c.local_poster = ok ? rawFile : null;

    const v = c.visual || {};
    const dnaTag = `${v.ground || '?'} ${v.temp || '?'} ${v.forms?.[0] || '?'}`;
    const labelTxt = escapeDrawtext(`${c.slot} | ${c.id} [${dnaTag}]`);
    const drawOp = fontArg !== null
      ? `,drawtext=${fontArg}text='${labelTxt}':x=10:y=10:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.76:boxborderw=6`
      : '';

    let srcForFfmpeg = rawFile;
    if (ok && fs.existsSync(PROBE_PY)) {
      const pr = spawnSync('python', [PROBE_PY, 'to-png', '--in', rawFile, '--out', staticPng], { windowsHide: true });
      if (pr.status === 0 && fs.existsSync(staticPng)) srcForFfmpeg = staticPng;
    }

    if (ok) {
      const r = spawnSync(
        'ffmpeg',
        ['-nostdin', '-hide_banner', '-v', 'error', '-y', '-i', srcForFfmpeg, '-frames:v', '1',
         '-vf', `scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2:color=0x13161c${drawOp}`,
         tileFile],
        { windowsHide: true }
      );
      try { fs.rmSync(staticPng, { force: true }); } catch {}
      if (r.status === 0 && fs.existsSync(tileFile)) {
        tileFiles[i] = tileFile;
        return;
      }
    }
    spawnSync(
      'ffmpeg',
      ['-nostdin', '-hide_banner', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x181c24:s=640x360:d=0.04',
       '-frames:v', '1', ...(drawOp ? ['-vf', drawOp.slice(1)] : []), tileFile],
      { windowsHide: true }
    );
    tileFiles[i] = tileFile;
  })
);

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
fs.writeFileSync(jsonOut, JSON.stringify({ profile, catalogTotal: catalog.total, eligibleCount: eligible.length, board: boardPath, tracks: trackResults, candidates: allShortlisted }, null, 2) + '\n', 'utf8');

const mdLines = [
  `# Step 2A 双轴视觉选型候选清单（全量 ${catalog.total} → 硬过滤后 ${eligible.length}）`,
  ``,
  `- **硬过滤**：画幅 \`${profile.aspect}\` · 排除气场 \`[${profile.excludeRegisters.join(', ') || 'none'}]\` · 题材域 \`${profile.domain}\``,
  `- **预览拼板**：\`${boardPath}\`（每行对应一个视觉设计方向，共 ${allShortlisted.length} 个候选）`,
  ``,
];
for (const tr of trackResults) {
  mdLines.push(`## ${tr.label}`);
  for (const c of allShortlisted.filter((x) => x.track_key === tr.key)) {
    const v = c.visual || {};
    const nameStr = c.title_cn ? `${c.title_cn} (${c.title})` : c.title;
    mdLines.push(`- **[${c.slot}] \`${c.id}\`** · ${nameStr} | DNA: \`${v.aspect} · ${v.ground} · ${v.temp} · ${(v.forms || []).join('/')} · ${v.register}\` | score=\`${c.match_score}\``);
    mdLines.push(`  - 简介：${c.summary_cn || c.summary || '（见原 Prompt）'}`);
    mdLines.push(`  - 原片直链：${c.video_url}`);
  }
  mdLines.push('');
}
const mdOut = path.join(outDir, 'candidates_brief.md');
fs.writeFileSync(mdOut, mdLines.join('\n'), 'utf8');

for (const tr of trackResults) {
  console.log(`\n${tr.label}:`);
  for (const c of allShortlisted.filter((x) => x.track_key === tr.key)) {
    const v = c.visual || {};
    const dna = `${v.ground}/${v.temp}/${v.forms?.[0]}/${v.register}`;
    console.log(`  [${c.slot}] ${c.id.padEnd(28)} | ${dna.padEnd(42)} | score=${c.match_score}`);
  }
}
console.log(`\n[OK] Board -> ${boardPath}`);
console.log(`[OK] Brief -> ${mdOut}`);
console.log(`[OK] JSON  -> ${jsonOut}`);
