#!/usr/bin/env node
// audit-process.mjs (V2.0) — 三层规则分级 + WeakMap 防造假过程审计 + 工艺硬门禁
//
// 核心理念（吸收 Table-VideoSOP 过程 QA + ai拆解三层治理）：
// - Tier 1 硬约束（不通过 exit 2，阻断总装）：
//     1) 字号红线：实测 DOM/SVG/Canvas 非装饰文字 <=20px 必须为 0（硬底线 >=22px）
//     2) 字体红线：禁止使用系统默认 Microsoft YaHei / Consolas / SimHei
//     3) WeakMap 同源溯源：核验 sampleAt(t) 确实来自真实舞台绘制而非手写 visible:true
//     4) D1 同节点硬换字/无过程突变核查（排除 subtitle-cue / source-footage / data-readout）
// - Tier 2 推荐基线（输出 diagnostic 疑点，绝不把风格偏好硬编码成误杀）：
//     1) 动作事件覆盖率（画面移动对象是否均已登记在 director.actions / events.json）
//     2) 景别跨度与世界位移活力（zoomMax/zoomMin >= 1.55 或 camSpan >= 700px）
//     3) GSAP / 物理原语命中统计（burstHold / anticipate / MorphSVG / DrawSVG / stagger / drop / dampedStep / sway / brakeTilt）
//     4) 合成屏幕匀速巡航 / 相机与主体抵消线索
//     5) Three.js 复杂遮挡诚实标注 unknown 边界
// - 诚实证据边界：无论工具如何通过，visualAcceptance 永远保持 "not-assessed"（需人工 1× 实看）。
//
// 用法:
//   node audit-process.mjs <seg_dir_or_html> --out <qa/process-audit.json> [--video <out.mp4>] [--every 0.25] [--size 1920x1080]

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { loadChromium, launch, serve, resolveTarget, openPage, parseSize, args, die } from './runtime/lib/browser.mjs';
import { textHook } from './runtime/lib/text-hook.mjs';

const { pos, opt } = args(process.argv.slice(2));
if (!pos[0]) {
  die('用法: node audit-process.mjs <seg_dir_or_html> [--out <qa/process-audit.json>] [--video <out.mp4>] [--every 0.25] [--size 1920x1080]');
}

const target = resolveTarget(pos[0]);
const { w: W, h: H } = parseSize(opt.size || '1920x1080');
const EVERY = Math.max(0.1, Number(opt.every || 0.25));
const MIN_FONT_PX = Number(opt['min-font'] || 21); // <= 20px 触发 Tier 1 违禁红线
const outPath = path.resolve(opt.out || path.join(target.root, 'qa', 'process-audit.json'));
fs.mkdirSync(path.dirname(outPath), { recursive: true });

const sha256File = (p) => (p && fs.existsSync(p) ? crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0, 16) : null);
const entryFull = path.join(target.root, target.rel);
const entryHash = sha256File(entryFull);
const videoHash = opt.video ? sha256File(path.resolve(opt.video)) : null;

// 1. 源码级静态扫描（默认系统字体 & 过量 globalAlpha 原地淡变线索）
const srcText = fs.readFileSync(entryFull, 'utf8');
const bannedFontRe = /\b(Microsoft\s+YaHei|SimHei|SimSun|Consolas)\b/gi;
const bannedFontHits = [...srcText.matchAll(bannedFontRe)].map((m) => m[0]);
const globalAlphaHits = [...srcText.matchAll(/\.globalAlpha\s*=/g)].length;

const chromium = await loadChromium(target.root);
const { server, port } = await serve(target.root);
const browser = await launch(chromium);

const hardFailures = [];
const diagnostics = [];

try {
  const page = await openPage(browser, { port, rel: target.rel, w: W, h: H, dpr: 1, init: textHook });
  const dur = Number(opt.duration || await page.evaluate(() => window.DUR || 0));
  if (!(dur > 0)) die('页面缺少有效的 window.DUR，请设置或传入 --duration');

  const hasBridge = await page.evaluate(() => Boolean(window.__V2_AUDIT_BRIDGE));
  const tinyTextHits = [];
  const defaultFontRuntimeHits = new Set();
  const samples = [];

  for (let t = 0; t < dur - 1e-4; t = +(t + EVERY).toFixed(4)) {
    const stepData = await page.evaluate((sec) => {
      window.__msrText?.reset?.();
      let observed = null;
      if (window.__V2_AUDIT_BRIDGE?.sampleAt) {
        observed = window.__V2_AUDIT_BRIDGE.sampleAt(sec);
      } else {
        window.render(sec);
      }
      const texts = window.__msrText ? window.__msrText.collect() : [];
      // 同步检查 DOM 文字真实 computed fontFamily 与 data-decor 豁免
      const domFonts = [];
      for (const el of document.querySelectorAll('#stage *')) {
        if (el.closest('#font-preloader') || el.hasAttribute('data-decor')) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.01) continue;
        if (el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) {
          domFonts.push({ text: el.textContent.trim().slice(0, 24), font: cs.fontFamily, size: parseFloat(cs.fontSize) || 0 });
        }
      }
      return { sec, observed, texts, domFonts };
    }, t);

    for (const item of stepData.texts) {
      if (item.size > 0 && item.size < MIN_FONT_PX && String(item.text || '').trim().length > 0) {
        if (tinyTextHits.length < 30) {
          tinyTextHits.push({ t, size: +item.size.toFixed(1), text: String(item.text).slice(0, 30), src: item.src });
        }
      }
    }
    for (const df of stepData.domFonts) {
      if (bannedFontRe.test(df.font)) defaultFontRuntimeHits.add(`${df.font} (${df.text})`);
      bannedFontRe.lastIndex = 0;
    }
    if (stepData.observed) samples.push(stepData.observed);
  }

  const meta = hasBridge ? await page.evaluate(() => window.__V2_AUDIT_BRIDGE.exportMeta()) : null;

  // --- Tier 1 硬约束核验 ---
  if (tinyTextHits.length > 0) {
    hardFailures.push({
      tier: 1,
      code: 'ANT_TEXT_VIOLATION',
      message: `检测到 ${tinyTextHits.length} 处 <=20px 蚂蚁字（V2.0 1080p 硬底线 >=22px）`,
      samples: tinyTextHits.slice(0, 8),
    });
  }
  if (bannedFontHits.length > 0 || defaultFontRuntimeHits.size > 0) {
    hardFailures.push({
      tier: 1,
      code: 'SYSTEM_DEFAULT_FONT',
      message: `检测到系统默认字体（必须改用 assets/fonts/fonts.css 自托管字体池）`,
      sourceHits: [...new Set(bannedFontHits)],
      runtimeHits: [...defaultFontRuntimeHits].slice(0, 5),
    });
  }

  let provenanceOk = true;
  const d1HardSwaps = [];
  const threeUnknownObjects = new Set();
  const trajectories = new Map();
  let minZoom = Infinity, maxZoom = -Infinity;
  let minCamX = Infinity, maxCamX = -Infinity, minCamY = Infinity, maxCamY = -Infinity;

  if (hasBridge && samples.length) {
    const prevById = new Map();
    for (const s of samples) {
      if (!s.provenanceVerified) provenanceOk = false;
      const cam = s.camera || { x: 0, y: 0, zoom: 1 };
      minZoom = Math.min(minZoom, cam.zoom ?? 1);
      maxZoom = Math.max(maxZoom, cam.zoom ?? 1);
      minCamX = Math.min(minCamX, cam.x ?? 0);
      maxCamX = Math.max(maxCamX, cam.x ?? 0);
      minCamY = Math.min(minCamY, cam.y ?? 0);
      maxCamY = Math.max(maxCamY, cam.y ?? 0);

      for (const obj of s.objects || []) {
        if (obj.visibility === 'unknown') threeUnknownObjects.add(obj.id);
        if (!trajectories.has(obj.id)) trajectories.set(obj.id, []);
        trajectories.get(obj.id).push({ t: s.t, ...obj });

        // D1 同节点硬换字核查（排除 subtitle-cue / source-footage / data-readout）
        const prev = prevById.get(obj.id);
        const checkD1 = !['subtitle-cue', 'source-footage', 'data-readout'].includes(obj.d1Category);
        if (checkD1 && prev && prev.visibility === 'visible' && obj.visibility === 'visible') {
          if (prev.contentVersion != null && obj.contentVersion != null && prev.contentVersion !== obj.contentVersion) {
            const hasProcess = Boolean(obj.process && typeof obj.process.progress === 'number' && obj.process.progress > 0 && obj.process.progress < 1);
            const prevHasProcess = Boolean(prev.process && typeof prev.process.progress === 'number' && prev.process.progress > 0 && prev.process.progress < 1);
            if (!hasProcess && !prevHasProcess) {
              d1HardSwaps.push({
                id: obj.id,
                t: s.t,
                fromVersion: prev.contentVersion,
                toVersion: obj.contentVersion,
              });
            }
          }
        }
        prevById.set(obj.id, obj);
      }
    }

    if (!provenanceOk) {
      hardFailures.push({
        tier: 1,
        code: 'PROVENANCE_UNVERIFIED',
        message: '部分采样帧未通过 WeakMap 同次绘制溯源认证（禁止手写伪造观测结果）',
      });
    }
    if (d1HardSwaps.length > 0) {
      hardFailures.push({
        tier: 1,
        code: 'D1_CONTENT_HARD_SWAP',
        message: `检测到 ${d1HardSwaps.length} 处 D1 同节点无过程内容硬替换（必须配套 mask/path/morph/geometry 过程）`,
        samples: d1HardSwaps.slice(0, 6),
      });
    }
  } else {
    diagnostics.push({
      tier: 2,
      code: 'NO_AUDIT_BRIDGE',
      message: '页面未接入 stage.attachAuditBridge()，过程观测与动作覆盖审计降级为未覆盖（unverified）',
    });
  }

  // --- Tier 2 推荐基线诊断（绝不误杀合理风格，但精准暴露偷懒与平庸） ---
  const zoomRatio = Number.isFinite(minZoom) && minZoom > 0 ? +(maxZoom / minZoom).toFixed(3) : 1;
  const camSpanPx = Number.isFinite(minCamX) ? +Math.hypot(maxCamX - minCamX, maxCamY - minCamY).toFixed(1) : 0;

  if (hasBridge && dur >= 15 && zoomRatio < 1.55 && camSpanPx < 700) {
    diagnostics.push({
      tier: 2,
      code: 'LOW_CAMERA_VITALITY',
      message: `镜头景别跨度偏窄 (zoomRatio=${zoomRatio}×, camSpan=${camSpanPx}px)；若非刻意固定机位，建议加入近读/全景跃迁或大跨度空间横移`,
    });
  }

  const prims = meta?.motionPrimitives || {};
  const totalPrimHits = Object.values(prims).reduce((a, b) => a + Number(b || 0), 0);
  if (hasBridge && totalPrimHits < 3) {
    diagnostics.push({
      tier: 2,
      code: 'LOW_PHYSICS_PRIMITIVES',
      message: `物理/GSAP 灵动原语调用极少 (total=${totalPrimHits})，请核查是否退化为普通线性插值`,
    });
  }

  if (globalAlphaHits > 6) {
    diagnostics.push({
      tier: 2,
      code: 'EXCESSIVE_GLOBAL_ALPHA',
      message: `源码中出现 ${globalAlphaHits} 处 globalAlpha 赋值，请核查是否存在“原地淡入淡出换 PPT”退化`,
    });
  }

  // 动作-对象覆盖率 + 屏幕匀速巡航诊断
  const declaredActors = new Set((meta?.director?.actions || []).map((a) => a.actor));
  const uncoveredMovingObjects = [];
  const constantCruiseClues = [];
  for (const [id, traj] of trajectories.entries()) {
    const vis = traj.filter((p) => p.visibility === 'visible' && p.screenBox);
    if (vis.length < 3) continue;
    let totalMove = 0;
    const speeds = [];
    for (let i = 1; i < vis.length; i++) {
      const d = Math.hypot(vis[i].screenBox.x - vis[i - 1].screenBox.x, vis[i].screenBox.y - vis[i - 1].screenBox.y);
      totalMove += d;
      if (d > 2) speeds.push(d / Math.max(0.01, vis[i].t - vis[i - 1].t));
    }
    if (totalMove > 45 && declaredActors.size > 0 && !declaredActors.has(id)) {
      uncoveredMovingObjects.push({ id, totalScreenMovePx: +totalMove.toFixed(1) });
    }
    if (speeds.length >= 6) {
      const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
      const variance = speeds.reduce((a, b) => a + (b - mean) ** 2, 0) / speeds.length;
      const cv = mean > 1 ? Math.sqrt(variance) / mean : 0;
      if (mean > 25 && cv < 0.08) {
        constantCruiseClues.push({ id, meanPxPerSec: +mean.toFixed(1), speedCV: +cv.toFixed(3) });
      }
    }
  }
  if (uncoveredMovingObjects.length) {
    diagnostics.push({
      tier: 2,
      code: 'UNCOVERED_OBJECT_MOTION',
      message: `${uncoveredMovingObjects.length} 个显著移动的渲染对象未在 director.actions / events.json 中登记对应 actor`,
      items: uncoveredMovingObjects,
    });
  }
  if (constantCruiseClues.length) {
    diagnostics.push({
      tier: 2,
      code: 'CONSTANT_SPEED_CRUISING',
      message: `检测到 ${constantCruiseClues.length} 个对象疑似全程匀速巡航（速度变异系数 < 0.08），请核对是否误用线性缓动`,
      items: constantCruiseClues,
    });
  }
  if (threeUnknownObjects.size) {
    diagnostics.push({
      tier: 2,
      code: 'THREEJS_VISIBILITY_UNKNOWN',
      message: `Three.js 3D 对象 (${[...threeUnknownObjects].join(', ')}) 存在深度/自遮挡，按诚实边界保留 visibility='unknown'，需靠抽帧与 1× 观看核验`,
    });
  }

  const passed = hardFailures.length === 0;
  const report = {
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    entry: entryFull,
    entryHash,
    videoHash,
    duration: dur,
    passed,
    visualAcceptance: 'not-assessed', // 铁律：工具永不替人签发审美通过
    tier1HardGates: {
      passed,
      failureCount: hardFailures.length,
      failures: hardFailures,
    },
    tier2Diagnostics: {
      count: diagnostics.length,
      items: diagnostics,
    },
    metrics: {
      sampleCount: samples.length,
      provenanceBridgeActive: hasBridge,
      provenanceVerified: hasBridge ? provenanceOk : false,
      zoomRange: Number.isFinite(minZoom) ? [+minZoom.toFixed(3), +maxZoom.toFixed(3)] : null,
      zoomRatio,
      camSpanPx,
      observedObjects: trajectories.size,
      declaredActions: meta?.director?.actions?.length || 0,
      declaredRelays: meta?.director?.relays?.length || 0,
      motionPrimitives: prims,
      globalAlphaSourceCount: globalAlphaHits,
    },
  };

  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`[audit-process] ${passed ? 'PASS (Tier 1 全过)' : 'FAIL (Tier 1 阻断)'} | hardFailures=${hardFailures.length} | tier2Diagnostics=${diagnostics.length} | zoomRatio=${zoomRatio}x | camSpan=${camSpanPx}px | primitives=${totalPrimHits} | out=${outPath}`);
  if (hardFailures.length) {
    console.error('Tier 1 硬约束违规:\n  - ' + hardFailures.map((f) => `[${f.code}] ${f.message}`).join('\n  - '));
  }
  if (diagnostics.length) {
    console.warn('Tier 2 过程诊断提示:\n  - ' + diagnostics.map((d) => `[${d.code}] ${d.message}`).join('\n  - '));
  }
  await browser.close().catch(() => {});
  server.close();
  process.exit(passed ? 0 : 2);
} catch (err) {
  await browser.close().catch(() => {});
  server.close();
  die(`audit-process 运行失败: ${err?.message || err}`);
}
