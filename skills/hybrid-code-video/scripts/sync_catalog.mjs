#!/usr/bin/env node
// sync_catalog.mjs (V1.3) — 拉取三大开源代码视频风格仓库（817+ 全量免费免登录），
// 并为每条风格注入「6 维 Visual DNA」（真实封面像素测绘画幅/明暗/色温 + 呈现形式/气场档位/实证承重/渲染档位）。
//
// 像素测绘结果按 poster_url 永久缓存于 ~/.cache/hybrid-code-video/visual_metrics_cache.json：
//   - 首次全量测绘约 15–25 秒（并发拉取封面并离线 Pillow 像素统计，零 API 费用）；
//   - 后续更新仅增量测绘新增条目（< 2 秒）。
//
// 用法:
//   node sync_catalog.mjs [--out <style_catalog.json>] [--skip-pixels] [--timeout 25000]

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CACHE_DIR = path.join(os.homedir(), '.cache', 'hybrid-code-video');
export const DEFAULT_CATALOG_PATH = path.join(DEFAULT_CACHE_DIR, 'style_catalog.json');
export const DEFAULT_VISUAL_CACHE_PATH = path.join(DEFAULT_CACHE_DIR, 'visual_metrics_cache.json');
const PROBE_PY = path.join(__dirname, '_probe_posters.py');

const URLS = {
  opus: 'https://raw.githubusercontent.com/yihui-dev/awesome-opus5-5-videos/main/data/videos.json',
  lemo: 'https://raw.githubusercontent.com/lemomo-ai/lemo-opuscar/main/styleboard/catalog.json',
  mg15: 'https://raw.githubusercontent.com/vincentwei1021/mg-styles-15/main/README.zh-CN.md',
};

function parseArgs(argv) {
  const f = { timeout: 25000, 'skip-pixels': false };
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

async function fetchText(url, timeoutMs = 25000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ac.signal, headers: { 'User-Agent': 'hybrid-video-maker/1.3.0' } });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBuffer(url, timeoutMs = 12000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ac.signal, redirect: 'follow', headers: { 'User-Agent': 'hybrid-video-maker/1.3.0' } });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length >= 256 ? buf : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function classifyRenderTier(category, techTags = [], text = '') {
  const hay = `${category} ${techTags.join(' ')} ${text}`.toLowerCase();
  if (category === '3d' || /\b(three\.?js|webgl|blender|3d render|miniature|diorama|voxel|raymarch|shader)\b/.test(hay)) {
    if (/\b(blender|raymarch|voxel|game|fps|physics engine|cloth)\b/.test(hay)) return 'heavy-3d';
    return 'hybrid-2.5d';
  }
  if (/\b(isometric|2\.5d|perspective|parallax|stage|glassmorphism|aurora)\b/.test(hay)) {
    return 'hybrid-2.5d';
  }
  return 'light-2d';
}

function inferForms(entry) {
  const hay = [
    entry.slug, entry.title, entry.title_cn, entry.category, entry.category_en,
    entry.summary, entry.summary_cn, ...(entry.uses || []), ...(entry.tech_tags || []),
    (entry.prompt || '').slice(0, 500),
  ].join(' ').toLowerCase();

  const scores = {
    'editorial-collage': 0,
    'handcrafted-art': 0,
    'archival-doc': 0,
    'data-journalism': 0,
    'diagram-mechanical': 0,
    'typography': 0,
    'ui-hud': 0,
    '3d-diorama': 0,
  };

  // Use word boundaries for short English stems so 'wallpaper' doesn't hit 'paper', 'link' doesn't hit 'ink', 'prototype' doesn't hit 'type'!
  if (/(\bcollage\b|\bnewspaper\b|\bcutout\b|\bstamp\b|\bpaper\b|\bscrapbook\b|\bzine\b|\brisograph\b|\bmagazine\b|\beditorial\b|剪报|拼贴|杂志|贴纸|邮票)/.test(hay)) scores['editorial-collage'] += 5;
  if (/(\bengraving\b|\bwoodcut\b|\bwatercolor\b|\bsketch\b|\bpencil\b|\bcharcoal\b|\bink\b|\bcel-boil\b|\bcel anime\b|frame-by-frame|\bukiyoe\b|\bchalk\b|\bcrayon\b|\blinocut\b|\bembroidery\b|\bhand[- ]?drawn\b|\bpainting\b|版画|铜版|木刻|水彩|手绘|素描|铅笔|粉笔|蜡笔|水墨|浮世绘)/.test(hay)) scores['handcrafted-art'] += 5;
  if (/(\blighttable\b|\bnewsreel\b|\bfilm\b|\btape\b|\bvhs\b|\bdocumentary\b|\barchival\b|\barchive\b|\bdossier\b|\binvestigation\b|\bphoto\b|\bcinema\b|\bsilent\b|看片台|档案|新闻影片|胶片|纪实|调查)/.test(hay)) scores['archival-doc'] += 5;
  if (/(\bcaption-news\b|\bchart\b|\bmap\b|\bledger\b|\bbriefing\b|\bfinancial\b|\bticker\b|\bbar[- ]?race\b|\binfographic\b|\bstatistics\b|\bsatellite\b|\bradar\b|\beconomy\b|\bdata\b|新闻|简报|账本|地图|数据|图表|卫星)/.test(hay)) scores['data-journalism'] += 5;
  if (/(\bblueprint\b|\bline[- ]?art\b|\bwireframe\b|\bcutaway\b|\bcircuit\b|\bschematic\b|\bmechanical\b|\bassembly\b|\bpatent\b|\btechnical\b|\bdiagram\b|\barchitecture\b|\banatomy\b|\bflow\b|\bexplainer\b|\bvector\b|蓝图|线稿|机械|解剖|电路|原理图|流程图|矢量|白板)/.test(hay)) scores['diagram-mechanical'] += 4;
  if (/(\bkinetic\b|\btypography\b|\bposter\b|\bbauhaus\b|\bswiss\b|\bletterpress\b|\bheadline\b|\bquote\b|\bcalligraph|\bserif\b|\bhanazi\b|排版|字体|包豪斯|花字|海报|大字)/.test(hay)) scores['typography'] += 4;
  if (/(\bhud\b|\bterminal\b|\bcli\b|\bdashboard\b|\bcrt\b|\bascii\b|\bscreen\b|\binterface\b|\bmacos\b|\bbrowser\b|\bmatrix\b|\bcyber\b|\bsynthwave\b|\bglitch\b|\bpixel\b|\bdither\b|\bsaas\b|product ui|product launch|hype teaser|ads campaign|landing page|终端|仪表盘|赛博|像素|点阵|屏幕|界面)/.test(hay)) scores['ui-hud'] += 5;
  if (/(\b3d\b|three\.?js|\bwebgl\b|\bminiature\b|\bdiorama\b|\bclay\b|\bbrick\b|\blego\b|\bglass\b|\baurora\b|\bliquid\b|\bisometric\b|\bblender\b|\bvoxel\b|\bmarble\b|\bmetallic\b|立体|微距|等轴|粘土|积木|液态)/.test(hay)) scores['3d-diorama'] += 5;

  // Commercial SaaS / product promo teasers belong in ui-hud rather than editorial/data-journalism
  if (/(\bsaas\b|product launch|hype teaser|ads campaign|chatgpt ads|waitlist|startup launch|your product|product ui)/i.test(hay)) {
    scores['ui-hud'] += 6;
    scores['editorial-collage'] = Math.max(0, scores['editorial-collage'] - 4);
    scores['data-journalism'] = Math.max(0, scores['data-journalism'] - 3);
  }

  // Source-specific category boosts
  if (entry.category_en === 'Print & Printmaking') { scores['handcrafted-art'] += 3; scores['editorial-collage'] += 2; }
  if (entry.category_en === 'Painting & Illustration' || entry.category_en === 'Sketch & Board' || entry.category_en === 'Traditional Crafts') scores['handcrafted-art'] += 4;
  if (entry.category_en === 'Edit & Documentary' || entry.category_en === 'Film & Tape') scores['archival-doc'] += 4;
  if (entry.category_en === 'Data & Maps') scores['data-journalism'] += 5;
  if (entry.category_en === 'Line Diagrams' || entry.category_en === 'Instruments & Evidence') scores['diagram-mechanical'] += 4;
  if (entry.category_en === 'Graphic & Type') scores['typography'] += 5;
  if (entry.category_en === 'Screens & Interfaces') scores['ui-hud'] += 5;
  if (entry.category_en === '3D & Miniature') scores['3d-diorama'] += 5;

  const sorted = Object.entries(scores).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (!sorted.length) return ['diagram-mechanical'];
  return sorted.slice(0, 2).map(([k]) => k);
}

function inferRegister(entry, forms) {
  const hay = [
    entry.slug, entry.title, entry.title_cn, entry.category, entry.category_en,
    entry.summary, entry.summary_cn, (entry.prompt || '').slice(0, 500),
  ].join(' ').toLowerCase();

  // Playful / cartoon / slapstick / meme / games
  if (
    entry.category_en === 'Cartoons' ||
    entry.category_en === 'Games' ||
    entry.category === 'interactive' ||
    /(comic|cartoon|anime|sticker|stick-explainer|crayon|brick-toy|lego|meme|hanazi|variety|cute|pixel-quest|doodle|funny|paperclip|搞笑|卡通|动画|花字|贴纸|火柴人|儿童|积木|游戏)/.test(hay)
  ) {
    return 'playful';
  }
  // Prestigious / literary / classical / museum / editorial print
  if (
    /(\bengraving\b|\bwoodcut\b|\bwatercolor\b|\bukiyoe\b|\barchival\b|\blighttable\b|\bletterpress\b|vintage-collage|art-deco|\bbauhaus\b|\bswiss\b|\bmuseum\b|\bclassical\b|\bliterature\b|\bbook\b|\bgallery\b|\bcalligraph|ink-wash|\bembroidery\b|paper-cut|oil-paint|\btapestry\b|stained-glass|\brisograph\b|铜版画|复古版画|档案|看片台|博物|版画|水彩|水墨|浮世绘|刺绣|剪纸|包豪斯|古典|文学)/.test(hay)
  ) {
    return 'prestigious';
  }
  // Cinematic / dramatic / sci-fi / noir / epic
  if (
    /(noir|synthwave|3d-render|dramatic|space|cosmos|black[- ]?hole|trailer|epic|neon|newsreel|thriller|mystery|aurora|liquid|backrooms|shadow|cinema|电影|史诗|科幻|悬疑|黑洞|赛博|霓虹|新闻影片)/.test(hay)
  ) {
    return 'cinematic';
  }
  // Default analytical (briefing, diagrams, charts, news, HUD)
  if (forms.includes('handcrafted-art') || forms.includes('editorial-collage')) return 'prestigious';
  return 'analytical';
}

function inferEvidenceFit(entry, forms, aspect, register) {
  if (aspect === '9:16') return 'low';
  if (register === 'playful' && !forms.includes('editorial-collage')) return 'low';
  if (forms.some((f) => ['archival-doc', 'editorial-collage', 'data-journalism', 'diagram-mechanical'].includes(f))) {
    return 'high';
  }
  if (forms.includes('typography') || forms.includes('ui-hud')) return 'mid';
  return 'low';
}

function parseAwesomeOpus(rawJson) {
  const list = JSON.parse(rawJson);
  const arr = Array.isArray(list) ? list : (list.videos || []);
  return arr.map((v) => {
    const slug = String(v.slug || '').trim();
    const prompt = String(v.prompt || '').trim();
    const tech = Array.isArray(v.tech_tags) ? v.tech_tags.map(String) : [];
    const cat = String(v.category || 'motion').trim();
    const summary = prompt.replace(/\s+/g, ' ').slice(0, 220);
    // Only the 418 entries with a non-null skillry_url have a real hosted MP4 on media.skillry.dev (the other 285 /_prompts/ entries are poster+prompt+X-link only!)
    const hasDirectVideo = Boolean(v.skillry_url);
    return {
      id: `opus:${slug}`,
      source: 'awesome-opus5-5',
      slug,
      title: `${v.author || slug} (${cat})`,
      title_cn: '',
      category: cat,
      category_en: cat,
      summary,
      summary_cn: '',
      uses: [cat],
      tech_tags: tech,
      render_tier: classifyRenderTier(cat, tech, prompt),
      duration: null,
      has_direct_video: hasDirectVideo,
      poster_url: v.poster_url || '',
      video_url: hasDirectVideo ? `https://media.skillry.dev/opus-5-5/${slug}/original.mp4` : '',
      alt_video_url: (hasDirectVideo && v.has_remake) ? `https://media.skillry.dev/opus-5-5/${slug}/remake.mp4` : '',
      spec_url: `https://raw.githubusercontent.com/yihui-dev/awesome-opus5-5-videos/main/prompts/${slug}.md`,
      web_url: v.skillry_url || v.post_url || '',
      prompt,
      added: v.added || '',
    };
  });
}

function parseLemoOpuscar(rawJson) {
  const arr = JSON.parse(rawJson);
  return (Array.isArray(arr) ? arr : []).map((s) => {
    const slug = String(s.slug || '').trim();
    const catEn = String(s.cat_en || '').trim();
    const catCn = String(s.cat || '').trim();
    const uses = Array.isArray(s.uses) ? s.uses.map(String) : [];
    const textForTier = `${s.en || ''} ${catEn} ${s.line || ''} ${uses.join(' ')}`;
    return {
      id: `lemo:${slug}`,
      source: 'lemo-opuscar',
      slug,
      title: s.en || slug,
      title_cn: s.cn || '',
      category: catCn || catEn,
      category_en: catEn || catCn,
      summary: `${s.film ? `[${s.film}] ` : ''}${s.line || ''}`.trim(),
      summary_cn: `${s.film_cn ? `《${s.film_cn}》` : ''}${s.line_cn || ''}`.trim(),
      uses,
      tech_tags: ['code-video', ...(catEn ? [catEn.toLowerCase()] : [])],
      render_tier: classifyRenderTier(catEn, [], textForTier),
      duration: typeof s.dur === 'number' ? s.dur : null,
      has_direct_video: true,
      poster_url: `https://raw.githubusercontent.com/lemomo-ai/lemo-opuscar/main/docs/readme/cards/${slug}-poster.webp`,
      video_url: `https://github.com/lemomo-ai/lemo-opuscar/releases/download/web/${slug}.mp4`,
      alt_video_url: `https://github.com/lemomo-ai/lemo-opuscar/releases/download/films/${slug}.mp4`,
      spec_url: `https://raw.githubusercontent.com/lemomo-ai/lemo-opuscar/main/styles/${slug}/STYLE.md`,
      web_url: `https://lemomo-ai.github.io/lemo-opuscar/#${slug}`,
      prompt: '',
      added: '',
    };
  });
}

function parseMgStyles15(readmeMd) {
  const items = [];
  const tdRe = /<td[^>]*>([\s\S]*?)<\/td>/gi;
  let m;
  while ((m = tdRe.exec(readmeMd)) !== null) {
    const cell = m[1];
    const slugM = /#([a-z0-9-]+)"/i.exec(cell) || /prompts\/([a-z0-9-]+)\.md/i.exec(cell);
    if (!slugM) continue;
    const slug = slugM[1];
    const imgM = /<img[^>]+src="([^"]+)"/i.exec(cell);
    const titleM = /<b>([^<]+)<\/b>/i.exec(cell);
    const subM = /<sub>([^<]+)<\/sub>/i.exec(cell);
    const rawTitle = (titleM?.[1] || slug).replace(/^\d+\s*·\s*/, '').trim();
    const subtitle = (subM?.[1] || '').trim();
    const posterRel = imgM?.[1] || `docs/readme/films/${slug}.webp`;
    items.push({
      id: `mg15:${slug}`,
      source: 'mg-styles-15',
      slug,
      title: slug.replace(/^\d+-/, '').replace(/-/g, ' '),
      title_cn: rawTitle,
      category: 'MG动态设计',
      category_en: 'Motion Design',
      summary: `${rawTitle} — ${subtitle}`.trim(),
      summary_cn: `${rawTitle}：${subtitle}`.trim(),
      uses: ['Motion Graphics', 'Explainer', 'Title/B-roll'],
      tech_tags: ['mg-15', slug.replace(/^\d+-/, '')],
      render_tier: classifyRenderTier('motion', [slug], `${rawTitle} ${subtitle}`),
      duration: 10.0,
      has_direct_video: true,
      poster_url: `https://raw.githubusercontent.com/vincentwei1021/mg-styles-15/main/${posterRel}`,
      video_url: `https://raw.githubusercontent.com/vincentwei1021/mg-styles-15/main/videos/${slug}.mp4`,
      alt_video_url: '',
      spec_url: `https://raw.githubusercontent.com/vincentwei1021/mg-styles-15/main/prompts/${slug}.md`,
      web_url: `https://vincentwei1021.github.io/mg-styles-15/?lang=zh#${slug}`,
      prompt: '',
      added: '',
    });
  }
  return items;
}

async function probeMissingPosterPixels(entries, cachePath, concurrency = 24) {
  let cache = {};
  if (fs.existsSync(cachePath)) {
    try { cache = JSON.parse(fs.readFileSync(cachePath, 'utf8')); } catch { cache = {}; }
  }

  const missing = entries.filter((e) => e.poster_url && !cache[e.poster_url]);
  if (!missing.length) return cache;

  console.log(`[sync_catalog] probing real pixels for ${missing.length} new posters (concurrency=${concurrency})...`);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hcv-px-'));
  try {
    const manifest = [];
    let cursor = 0;
    const workers = Array.from({ length: Math.min(concurrency, missing.length) }, async () => {
      while (cursor < missing.length) {
        const idx = cursor++;
        const e = missing[idx];
        const buf = await fetchBuffer(e.poster_url, 12000);
        if (!buf) continue;
        const ext = path.extname(new URL(e.poster_url).pathname) || '.webp';
        const fp = path.join(tmpDir, `p_${idx}${ext}`);
        fs.writeFileSync(fp, buf);
        manifest.push({ key: e.poster_url, file: fp });
      }
    });
    await Promise.all(workers);

    if (manifest.length && fs.existsSync(PROBE_PY)) {
      const manFile = path.join(tmpDir, 'manifest.json');
      const outFile = path.join(tmpDir, 'metrics.json');
      fs.writeFileSync(manFile, JSON.stringify(manifest), 'utf8');
      const r = spawnSync('python', [PROBE_PY, 'analyze', '--manifest', manFile, '--out', outFile], {
        encoding: 'utf8',
        windowsHide: true,
      });
      if (r.status === 0 && fs.existsSync(outFile)) {
        const fresh = JSON.parse(fs.readFileSync(outFile, 'utf8'));
        Object.assign(cache, fresh);
        fs.mkdirSync(path.dirname(cachePath), { recursive: true });
        fs.writeFileSync(cachePath, JSON.stringify(cache) + '\n', 'utf8');
        console.log(`[sync_catalog] measured pixels for ${Object.keys(fresh).length}/${missing.length} posters (cached -> ${cachePath})`);
      } else {
        console.warn(`[WARN] pixel probe skipped (${(r.stderr || '').trim().slice(-200)})`);
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  return cache;
}

export async function syncCatalog({ outPath = DEFAULT_CATALOG_PATH, visualCachePath = DEFAULT_VISUAL_CACHE_PATH, timeoutMs = 25000, skipPixels = false } = {}) {
  const t0 = Date.now();
  const [opusRes, lemoRes, mg15Res] = await Promise.allSettled([
    fetchText(URLS.opus, timeoutMs),
    fetchText(URLS.lemo, timeoutMs),
    fetchText(URLS.mg15, timeoutMs),
  ]);

  const entries = [];
  const counts = { 'awesome-opus5-5': 0, 'lemo-opuscar': 0, 'mg-styles-15': 0 };
  const errors = [];

  if (lemoRes.status === 'fulfilled') {
    const parsed = parseLemoOpuscar(lemoRes.value);
    entries.push(...parsed);
    counts['lemo-opuscar'] = parsed.length;
  } else errors.push(`lemo-opuscar: ${lemoRes.reason?.message}`);

  if (mg15Res.status === 'fulfilled') {
    const parsed = parseMgStyles15(mg15Res.value);
    entries.push(...parsed);
    counts['mg-styles-15'] = parsed.length;
  } else errors.push(`mg-styles-15: ${mg15Res.reason?.message}`);

  if (opusRes.status === 'fulfilled') {
    const parsed = parseAwesomeOpus(opusRes.value);
    entries.push(...parsed);
    counts['awesome-opus5-5'] = parsed.length;
  } else errors.push(`awesome-opus5-5: ${opusRes.reason?.message}`);

  if (!entries.length) {
    throw new Error(`全部 3 个开源风格库拉取失败:\n  ${errors.join('\n  ')}`);
  }

  // Probe real poster pixels (cached permanently by poster_url)
  const pxCache = skipPixels
    ? (fs.existsSync(visualCachePath) ? JSON.parse(fs.readFileSync(visualCachePath, 'utf8')) : {})
    : await probeMissingPosterPixels(entries, visualCachePath, 24);

  // Attach 6-Dimensional Visual DNA to every entry
  let pixelTagged = 0;
  for (const e of entries) {
    const px = pxCache[e.poster_url] || null;
    if (px) pixelTagged++;
    const forms = inferForms(e);
    const aspect = px?.aspect || (/(9:16|竖屏|vertical|tiktok|reels|shorts)/i.test(`${e.summary} ${e.summary_cn} ${e.prompt}`) ? '9:16' : '16:9');
    const register = inferRegister(e, forms);
    const evidenceFit = inferEvidenceFit(e, forms, aspect, register);

    e.visual = {
      aspect,
      width: px?.width || null,
      height: px?.height || null,
      ground: px?.ground || (/(dark|black|noir|cyber|hud|crt|night|space)/i.test(`${e.slug} ${e.summary}`) ? 'dark' : 'light-paper'),
      temp: px?.temp || (/(warm|vintage|paper|sepia|gold|brass|wood|orange|red)/i.test(`${e.slug} ${e.summary}`) ? 'warm' : 'cool'),
      luma: px?.luma ?? null,
      border_luma: px?.border_luma ?? null,
      sat: px?.sat ?? null,
      forms,
      register,
      evidence_fit: evidenceFit,
      pixel_verified: Boolean(px),
    };
  }

  const directVideoTotal = entries.filter((e) => e.has_direct_video).length;
  const payload = {
    schemaVersion: '1.3.1',
    syncedAt: new Date().toISOString(),
    total: entries.length,
    directVideoTotal,
    pixelTagged,
    counts,
    errors,
    entries,
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(`[sync_catalog] OK (${elapsed}s) -> ${outPath}`);
  console.log(`  TOTAL=${entries.length} (direct_mp4=${directVideoTotal}, pixel_verified=${pixelTagged}) | lemo=${counts['lemo-opuscar']} | mg15=${counts['mg-styles-15']} | opus=${counts['awesome-opus5-5']}`);
  if (errors.length) console.warn(`  [WARN] partial errors: ${errors.join(' | ')}`);
  return payload;
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('sync_catalog.mjs')) {
  const flags = parseArgs(process.argv);
  const outPath = path.resolve(flags.out || DEFAULT_CATALOG_PATH);
  const timeoutMs = Number(flags.timeout) || 25000;
  syncCatalog({ outPath, timeoutMs, skipPixels: Boolean(flags['skip-pixels']) }).catch((err) => {
    console.error(`[ERROR] ${err.message}`);
    process.exit(1);
  });
}
