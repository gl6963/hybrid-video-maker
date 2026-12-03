#!/usr/bin/env node
// sync_catalog.mjs — 拉取三大开源代码视频风格仓库（817+ 全量免费免登录）生成统一本地索引库 style_catalog.json
// 数据源:
//   1. yihui-dev/awesome-opus5-5-videos (703 条: prompt + tech_tags + poster_url + original.mp4/remake.mp4)
//   2. lemomo-ai/lemo-opuscar           ( 99 条: 中英标题/场景/时长 + STYLE.md + poster.webp + web/films .mp4)
//   3. vincentwei1021/mg-styles-15      ( 15 条: 中英标题 + prompts/*.md + films/*.webp + videos/*.mp4)
//
// 用法:
//   node sync_catalog.mjs [--out <style_catalog.json>] [--timeout 25000]

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_CATALOG_PATH = path.join(os.homedir(), '.cache', 'hybrid-code-video', 'style_catalog.json');

const URLS = {
  opus: 'https://raw.githubusercontent.com/yihui-dev/awesome-opus5-5-videos/main/data/videos.json',
  lemo: 'https://raw.githubusercontent.com/lemomo-ai/lemo-opuscar/main/styleboard/catalog.json',
  mg15: 'https://raw.githubusercontent.com/vincentwei1021/mg-styles-15/main/README.zh-CN.md',
};

function parseArgs(argv) {
  const f = { timeout: 25000 };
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
    const res = await fetch(url, {
      signal: ac.signal,
      headers: { 'User-Agent': 'hybrid-video-maker/1.2.0' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function classifyRenderTier(source, category, techTags = [], text = '') {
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

function parseAwesomeOpus(rawJson) {
  const list = JSON.parse(rawJson);
  const arr = Array.isArray(list) ? list : (list.videos || []);
  return arr.map((v) => {
    const slug = String(v.slug || '').trim();
    const prompt = String(v.prompt || '').trim();
    const tech = Array.isArray(v.tech_tags) ? v.tech_tags.map(String) : [];
    const cat = String(v.category || 'motion').trim();
    const summary = prompt.replace(/\s+/g, ' ').slice(0, 220);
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
      render_tier: classifyRenderTier('awesome-opus5-5', cat, tech, prompt),
      duration: null,
      poster_url: v.poster_url || '',
      video_url: `https://media.skillry.dev/opus-5-5/${slug}/original.mp4`,
      alt_video_url: v.has_remake ? `https://media.skillry.dev/opus-5-5/${slug}/remake.mp4` : '',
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
      render_tier: classifyRenderTier('lemo-opuscar', catEn, [], textForTier),
      duration: typeof s.dur === 'number' ? s.dur : null,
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
      render_tier: classifyRenderTier('mg-styles-15', 'motion', [slug], `${rawTitle} ${subtitle}`),
      duration: 10.0,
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

export async function syncCatalog({ outPath = DEFAULT_CATALOG_PATH, timeoutMs = 25000 } = {}) {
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
  } else {
    errors.push(`lemo-opuscar: ${lemoRes.reason?.message}`);
  }

  if (mg15Res.status === 'fulfilled') {
    const parsed = parseMgStyles15(mg15Res.value);
    entries.push(...parsed);
    counts['mg-styles-15'] = parsed.length;
  } else {
    errors.push(`mg-styles-15: ${mg15Res.reason?.message}`);
  }

  if (opusRes.status === 'fulfilled') {
    const parsed = parseAwesomeOpus(opusRes.value);
    entries.push(...parsed);
    counts['awesome-opus5-5'] = parsed.length;
  } else {
    errors.push(`awesome-opus5-5: ${opusRes.reason?.message}`);
  }

  if (!entries.length) {
    throw new Error(`全部 3 个开源风格库拉取失败:\n  ${errors.join('\n  ')}`);
  }

  const payload = {
    schemaVersion: '1.2',
    syncedAt: new Date().toISOString(),
    total: entries.length,
    counts,
    errors,
    entries,
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(`[sync_catalog] OK (${elapsed}s) -> ${outPath}`);
  console.log(`  TOTAL=${entries.length} | lemo-opuscar=${counts['lemo-opuscar']} | mg-styles-15=${counts['mg-styles-15']} | awesome-opus5-5=${counts['awesome-opus5-5']}`);
  if (errors.length) console.warn(`  [WARN] partial errors: ${errors.join(' | ')}`);
  return payload;
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('sync_catalog.mjs')) {
  const flags = parseArgs(process.argv);
  const outPath = path.resolve(flags.out || DEFAULT_CATALOG_PATH);
  const timeoutMs = Number(flags.timeout) || 25000;
  syncCatalog({ outPath, timeoutMs }).catch((err) => {
    console.error(`[ERROR] ${err.message}`);
    process.exit(1);
  });
}
