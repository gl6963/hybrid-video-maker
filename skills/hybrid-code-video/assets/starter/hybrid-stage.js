// hybrid-stage.js (V2.0) — 同轴五层混合舞台控制器 + WeakMap 防造假过程观测器 + 确定性 AIGC 帧序列承载
// L0.5 AIGC 帧序列/高精底图 + L1 Canvas (纸纹/网格/实体触感/粒子) + L2 Three.js (透明真3D英雄道具)
// + L3 SVG (可动机械器官/MorphSVG/DrawSVG) + L4 DOM (真实截图窗/光标/PIP/单行字幕)
//
// V2.0 关键升级：
// 1. 默认关闭常驻漂浮微尘（ambientDust: false），杜绝靠粒子微动把 stillness 刷绿的“伪动态”作弊；
// 2. 支持程序化纸纹基底（paperTexture: true）与 world_map.json 绝对世界坐标总图；
// 3. 内置 WeakMap 防造假同次绘制观测器（observeDraw）：仅由真实舞台绘制入口登记的对象可获得 verified 几何与内容版本认证，
//    Three.js 复杂遮挡诚实标注 visibility: 'unknown'，直接供 audit-process.mjs 核查动作覆盖、屏幕匀速、相机抵消与 D1 硬换字；
// 4. 支持 POOL_3_AIGC 确定性帧序列（preloadAigcClips / drawAigcClip），100% 通过 --determinism 跨序校验。

import { seededRng, __motionTelemetry } from './motion-kit.js';
import { getPaperPattern } from './tactile-kit.js';

// 从 words.json 直接动态切分单行字幕轨（单一真相源：优先按 segments 原句标点断句、防跨词/孤字断行，严禁手抄硬编码 SUBS）
export function buildSubtitlesFromWords(wordsData, { maxChars = 20, pauseGap = 0.42 } = {}) {
  const words = Array.isArray(wordsData) ? wordsData : (wordsData?.words || []);
  const segments = Array.isArray(wordsData) ? [] : (wordsData?.segments || []);
  if (!words.length) return [];

  const norm = (s) => String(s || '').replace(/[^\w\u4e00-\u9fff]+/g, '').toLowerCase();
  const weightOf = (s) => {
    const cjk = (String(s).match(/[\u4e00-\u9fff]/g) || []).length;
    const asc = (String(s).match(/[A-Za-z0-9]+(?:\.[0-9]+)?/g) || []).reduce((acc, t) => acc + Math.max(1.5, t.length * 0.6), 0);
    return cjk + asc;
  };
  const joinTokens = (toks) => {
    let text = '';
    for (let i = 0; i < toks.length; i++) {
      const w = String(toks[i].word || '').trim();
      if (!w) continue;
      const prev = i > 0 ? String(toks[i - 1].word || '').trim() : '';
      const needSpace = prev && /[A-Za-z0-9]$/.test(prev) && /^[A-Za-z0-9]/.test(w);
      text += (needSpace ? ' ' : '') + w;
    }
    return text.replace(/[，。！？；：、,.!?;:]+$/g, '').trim();
  };

  const splitLongTokens = (toks, fallbackText = '') => {
    const totalW = toks.reduce((a, t) => a + weightOf(t.word), 0);
    if (totalW <= maxChars || toks.length <= 2) {
      const text = fallbackText ? fallbackText.replace(/[，。！？；：、,.!?;:]+$/g, '').trim() : joinTokens(toks);
      return [{ start: Number(toks[0].start), end: Math.max(Number(toks[0].start) + 0.25, Number(toks[toks.length - 1].end)), text }];
    }
    const numParts = Math.ceil(totalW / maxChars);
    const targetW = totalW / numParts;
    const BREAK_AFTER = new Set(['的', '了', '在', '把', '向', '和', '与', '到', '让', '被', '给', '就', '却', '但', '而', '从', '对', '用', '为']);
    const out = [];
    let startIdx = 0;
    for (let p = 0; p < numParts - 1; p++) {
      let bestIdx = -1;
      let bestScore = -1e9;
      let acc = 0;
      const minLeft = Math.max(4, targetW * 0.55);
      const maxLeft = Math.min(maxChars, targetW * 1.25);
      for (let i = startIdx; i < toks.length - 2; i++) {
        acc += weightOf(toks[i].word);
        if (acc < minLeft) continue;
        if (acc > maxLeft) break;
        const gap = Math.max(0, Number(toks[i + 1].start) - Number(toks[i].end));
        const distPenalty = Math.abs(acc - targetW) * 0.35;
        const wordBonus = BREAK_AFTER.has(String(toks[i].word).slice(-1)) ? 1.8 : 0;
        const asciiBoundary = (/[A-Za-z0-9]$/.test(toks[i].word) !== /^[A-Za-z0-9]/.test(toks[i + 1].word)) ? 1.2 : 0;
        const score = gap * 12 + wordBonus + asciiBoundary - distPenalty;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i + 1;
        }
      }
      if (bestIdx <= startIdx) {
        acc = 0;
        bestIdx = startIdx + 1;
        while (bestIdx < toks.length - 2 && acc + weightOf(toks[bestIdx].word) <= targetW) {
          acc += weightOf(toks[bestIdx].word);
          bestIdx++;
        }
      }
      const slice = toks.slice(startIdx, bestIdx);
      out.push({ start: Number(slice[0].start), end: Math.max(Number(slice[0].start) + 0.25, Number(slice[slice.length - 1].end)), text: joinTokens(slice) });
      startIdx = bestIdx;
    }
    const tail = toks.slice(startIdx);
    if (tail.length) {
      out.push({ start: Number(tail[0].start), end: Math.max(Number(tail[0].start) + 0.25, Number(tail[tail.length - 1].end)), text: joinTokens(tail) });
    }
    return out;
  };

  const cues = [];
  if (segments.length > 0) {
    let pos = 0;
    const n = words.length;
    for (const seg of segments) {
      const rawClauses = String(seg.text || '')
        .split(/[，。！？；：、,!?;]+/)
        .map((c) => c.trim())
        .filter(Boolean);
      const mapped = [];
      for (const cl of rawClauses) {
        const target = norm(cl);
        if (!target) continue;
        const slice = [];
        let consumed = '';
        while (pos < n && consumed.length < target.length) {
          slice.push(words[pos]);
          consumed += norm(words[pos].word);
          pos++;
        }
        if (slice.length) mapped.push({ text: cl, toks: slice, weight: weightOf(cl) });
      }
      const merged = [];
      for (const item of mapped) {
        const prev = merged[merged.length - 1];
        const gap = prev ? Number(item.toks[0].start) - Number(prev.toks[prev.toks.length - 1].end) : 999;
        if (prev && prev.weight + item.weight + 1 <= maxChars && gap < pauseGap) {
          prev.text = `${prev.text} ${item.text}`;
          prev.toks = prev.toks.concat(item.toks);
          prev.weight += item.weight + 1;
        } else {
          merged.push({ ...item });
        }
      }
      for (const m of merged) {
        if (m.weight <= maxChars) {
          cues.push({
            start: Number(m.toks[0].start),
            end: Math.max(Number(m.toks[0].start) + 0.25, Number(m.toks[m.toks.length - 1].end)),
            text: m.text.replace(/[，。！？；：、,.!?;:]+$/g, '').trim(),
          });
        } else {
          cues.push(...splitLongTokens(m.toks));
        }
      }
    }
  } else {
    let group = [];
    for (const w of words) {
      const gap = group.length ? Number(w.start) - Number(group[group.length - 1].end) : 0;
      if (group.length && gap >= pauseGap) {
        cues.push(...splitLongTokens(group));
        group = [];
      }
      group.push(w);
    }
    if (group.length) cues.push(...splitLongTokens(group));
  }

  for (let i = 0; i < cues.length - 1; i++) {
    if (cues[i].end > cues[i + 1].start) {
      cues[i].end = Math.max(cues[i].start + 0.1, cues[i + 1].start - 0.02);
    }
  }
  return cues;
}

export async function loadSubtitlesFromWordsUrl(url = './words.json', opts = {}) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
  const data = await res.json();
  return buildSubtitlesFromWords(data, opts);
}

// WeakMap 防造假绘制溯源表：只认证经由真实舞台 beginFrame -> observeDraw -> endFrame 产生的帧记录
const PROVENANCE_STORE = new WeakMap();

export function isProvenanceVerified(frameRecord) {
  return Boolean(frameRecord && PROVENANCE_STORE.has(frameRecord));
}

export function createHybridStage({
  stageEl,
  W = 1920,
  H = 1080,
  palette = {},
  mode = 'pure',         // 'pure' | 'pip'
  THREE = null,
  seed = 42,
  ambientDust = false,   // V2.0 默认关闭常驻微尘，根除伪动态刷绿！
  showGrid = true,
  paperTexture = false,  // 开启实体暖纸/磨砂纤维底纹
  worldMap = null,       // 可选 02_design/world_map.json 绝对世界坐标地图
} = {}) {
  const P = {
    bg: '#F4EFE6',
    ink: '#171614',
    muted: '#6E7480',
    accent: '#DF3821',
    accent2: '#16A34A',
    gridColor: 'rgba(23,22,20,0.055)',
    crossColor: 'rgba(23,22,20,0.14)',
    ...palette,
  };

  const fit = () => {
    const q = new URLSearchParams(location.search);
    const vw = +(q.get('w') || window.innerWidth || W);
    const vh = +(q.get('h') || window.innerHeight || H);
    stageEl.style.width = `${W}px`;
    stageEl.style.height = `${H}px`;
    stageEl.style.transformOrigin = 'top left';
    stageEl.style.transform = `scale(${Math.min(vw / W, vh / H)})`;
  };
  fit();
  window.addEventListener('resize', fit);

  const l1Canvas = stageEl.querySelector('#l1-canvas');
  l1Canvas.width = W; l1Canvas.height = H;
  const ctx = l1Canvas.getContext('2d');

  function makeGlowSprite(hex, radius = 96) {
    const c = document.createElement('canvas');
    c.width = c.height = radius * 2;
    const gctx = c.getContext('2d');
    const n = parseInt(hex.replace('#', ''), 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const grad = gctx.createRadialGradient(radius, radius, 0, radius, radius, radius);
    grad.addColorStop(0, `rgba(255,255,255,0.95)`);
    grad.addColorStop(0.22, `rgba(${r},${g},${b},0.65)`);
    grad.addColorStop(0.6, `rgba(${r},${g},${b},0.16)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, radius * 2, radius * 2);
    return c;
  }
  const sprites = {
    accent: makeGlowSprite(P.accent),
    accent2: makeGlowSprite(P.accent2),
  };

  const rng = seededRng(seed);
  const dust = ambientDust ? Array.from({ length: 56 }, () => ({
    wx: (rng() - 0.2) * 4200,
    wy: (rng() - 0.5) * 1800,
    r: 1.4 + rng() * 2.2,
    spd: 12 + rng() * 20,
    ph: rng() * Math.PI * 2,
  })) : [];

  // L0.5: POOL_3_AIGC 确定性帧序列仓库
  const aigcClips = new Map();
  async function preloadAigcClips(clipManifestList = []) {
    for (const item of clipManifestList) {
      const metaRes = await fetch(item.metaUrl);
      if (!metaRes.ok) throw new Error(`AIGC meta load failed: ${item.metaUrl}`);
      const meta = await metaRes.json();
      const baseDir = item.metaUrl.replace(/\/[^/]+$/, '');
      const imgs = [];
      for (const rel of meta.frames || []) {
        const img = new Image();
        img.decoding = 'sync';
        img.src = `${baseDir}/${rel}`;
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = () => reject(new Error(`AIGC frame failed: ${img.src}`));
        });
        imgs.push(img);
      }
      aigcClips.set(item.id || meta.id, { meta, imgs });
    }
  }

  function drawAigcClip(clipId, localT, rect, {
    blurPx = 0,
    radius = 0,
    alpha = 1,
    loop = false,
    cover = true,
    auditId = null,
  } = {}) {
    const clip = aigcClips.get(clipId);
    if (!clip || !clip.imgs.length || alpha <= 0.005) return false;
    const fps = clip.meta.fps || 30;
    const total = clip.imgs.length;
    let idx = Math.floor(Math.max(0, localT) * fps);
    idx = loop ? (idx % total) : Math.min(total - 1, idx);
    const img = clip.imgs[idx];

    ctx.save();
    ctx.globalAlpha *= alpha;
    if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
    if (radius > 0) {
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y, rect.w, rect.h, radius);
      ctx.clip();
    }
    if (cover) {
      const ir = img.width / img.height;
      const rr = rect.w / rect.h;
      let sx = 0, sy = 0, sw = img.width, sh = img.height;
      if (ir > rr) { sw = img.height * rr; sx = (img.width - sw) / 2; }
      else { sh = img.width / rr; sy = (img.height - sh) / 2; }
      ctx.drawImage(img, sx, sy, sw, sh, rect.x, rect.y, rect.w, rect.h);
    } else {
      ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h);
    }
    ctx.restore();

    if (auditId) {
      observeDraw({
        id: auditId,
        layer: 'aigc',
        d1Category: 'source-footage',
        worldBox: { x: rect.x, y: rect.y, w: rect.w, h: rect.h },
        opacity: alpha,
        contentVersion: `${clipId}#f${idx}`,
      });
    }
    return true;
  }

  // L2: Three.js 透明正交同轴层
  const l2Canvas = stageEl.querySelector('#l2-webgl');
  let three = null;
  if (THREE && l2Canvas) {
    l2Canvas.width = W; l2Canvas.height = H;
    const renderer = new THREE.WebGLRenderer({ canvas: l2Canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(W, H, false);
    renderer.setPixelRatio(1);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, -2000, 2000);
    camera.position.set(0, 0, 800);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
    keyLight.position.set(320, 480, 700);
    const rimLight = new THREE.DirectionalLight(0xffe4d6, 0.85);
    rimLight.position.set(-450, -240, 420);
    const ambLight = new THREE.AmbientLight(0xffffff, 0.72);
    scene.add(keyLight, rimLight, ambLight);
    three = { THREE, renderer, scene, camera };
  }

  const svgWorld = stageEl.querySelector('#svg-world');
  const domWorld = stageEl.querySelector('#dom-world');
  const subEl = stageEl.querySelector('#hud-subtitle');
  const pipKeepout = mode === 'pip' ? { x0: 1500, y0: 650, cx: 1714, cy: 862, r: 150 } : null;

  // 当前帧观测状态（每次 beginFrame 重置，endFrame 封存并写入 WeakMap 溯源）
  let currentCam = { x: 0, y: 0, zoom: 1, rot: 0 };
  let currentTime = 0;
  let currentObserved = [];
  let lastVerifiedFrame = null;
  let currentAlphaFades = 0;

  function worldToScreen(cam, wx, wy) {
    const dx = (wx - cam.x) * cam.zoom;
    const dy = (wy - cam.y) * cam.zoom;
    const c = Math.cos(cam.rot || 0), s = Math.sin(cam.rot || 0);
    return {
      x: W / 2 + dx * c - dy * s + (cam.shakeX || 0),
      y: H / 2 + dx * s + dy * c + (cam.shakeY || 0),
    };
  }

  // 同次绘制登记器：由实际渲染路径调用，自动换算屏幕包围框并诚实标定可见性边界
  function observeDraw({
    id,
    layer = 'canvas',          // 'canvas' | 'svg' | 'dom' | 'three' | 'aigc'
    d1Category = 'mg',         // 'mg' | 'overlay' | 'data-readout' | 'subtitle-cue' | 'source-footage'
    worldBox = null,           // { x, y, w, h }（中心或左上均可，默认 center: true）
    screenBox = null,          // 若为屏幕固定 HUD/DOM 可直接传 { x, y, w, h }
    center = true,
    rotDeg = 0,
    opacity = 1,
    contentVersion = null,     // 真实渲染文字或版本标识（用于捕捉 D1 同节点硬换字）
    process = null,            // { kind: 'geometry'|'mask'|'path'|'morph'|'occlusion'|'source-copy', progress: 0..1 }
    sourceId = null,           // 同址分出/复制时的源对象 ID
  }) {
    if (!id) return;
    let sbox = null;
    if (screenBox) {
      sbox = {
        x0: screenBox.x, y0: screenBox.y,
        x1: screenBox.x + screenBox.w, y1: screenBox.y + screenBox.h,
        w: screenBox.w, h: screenBox.h,
      };
    } else if (worldBox) {
      const cxW = center ? worldBox.x : worldBox.x + worldBox.w / 2;
      const cyW = center ? worldBox.y : worldBox.y + worldBox.h / 2;
      const pt = worldToScreen(currentCam, cxW, cyW);
      const sw = worldBox.w * currentCam.zoom;
      const sh = worldBox.h * currentCam.zoom;
      sbox = {
        x0: pt.x - sw / 2, y0: pt.y - sh / 2,
        x1: pt.x + sw / 2, y1: pt.y + sh / 2,
        w: sw, h: sh,
      };
    }
    const inViewport = sbox ? (sbox.x1 > 0 && sbox.x0 < W && sbox.y1 > 0 && sbox.y0 < H && sbox.w > 1 && sbox.h > 1) : false;
    // Three.js WebGL 存在自遮挡与复杂透视，按 V2.0 诚实边界返回 'unknown'，绝不假装 verified
    const visibility = layer === 'three'
      ? 'unknown'
      : (opacity <= 0.01 || !inViewport ? 'hidden' : 'visible');

    currentObserved.push({
      id,
      layer,
      d1Category,
      visibility,
      opacity: +Number(opacity).toFixed(4),
      rotDeg: +Number(rotDeg).toFixed(2),
      screenBox: sbox ? {
        x: +((sbox.x0 + sbox.x1) / 2).toFixed(2),
        y: +((sbox.y0 + sbox.y1) / 2).toFixed(2),
        w: +sbox.w.toFixed(2),
        h: +sbox.h.toFixed(2),
      } : null,
      contentVersion: contentVersion ?? null,
      process: process || null,
      sourceId: sourceId || null,
    });
  }

  function beginFrame(t, cam) {
    currentTime = Number(t) || 0;
    currentCam = { x: cam.x ?? 0, y: cam.y ?? 0, zoom: cam.zoom ?? 1, rot: cam.rot ?? 0, shakeX: cam.shakeX ?? 0, shakeY: cam.shakeY ?? 0 };
    currentObserved = [];
    currentAlphaFades = 0;

    const cx = W / 2 + currentCam.shakeX;
    const cy = H / 2 + currentCam.shakeY;
    const rotDeg = (currentCam.rot * 180) / Math.PI;

    ctx.save();
    if (paperTexture) {
      ctx.fillStyle = getPaperPattern(ctx, { baseColor: P.bg, seed });
    } else {
      ctx.fillStyle = P.bg;
    }
    ctx.fillRect(0, 0, W, H);
    ctx.translate(cx, cy);
    ctx.rotate(currentCam.rot);
    ctx.scale(currentCam.zoom, currentCam.zoom);
    ctx.translate(-currentCam.x, -currentCam.y);

    if (showGrid) {
      const hw = (W / 2) / currentCam.zoom + 280;
      const hh = (H / 2) / currentCam.zoom + 280;
      const x0 = Math.floor((currentCam.x - hw) / 140) * 140;
      const x1 = Math.ceil((currentCam.x + hw) / 140) * 140;
      const y0 = Math.floor((currentCam.y - hh) / 140) * 140;
      const y1 = Math.ceil((currentCam.y + hh) / 140) * 140;

      ctx.strokeStyle = P.gridColor;
      ctx.lineWidth = 1 / currentCam.zoom;
      ctx.beginPath();
      for (let x = x0; x <= x1; x += 140) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
      for (let y = y0; y <= y1; y += 140) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
      ctx.stroke();

      ctx.strokeStyle = P.crossColor;
      ctx.lineWidth = 1.4 / currentCam.zoom;
      ctx.beginPath();
      for (let x = Math.floor(x0 / 280) * 280; x <= x1; x += 280) {
        for (let y = Math.floor(y0 / 280) * 280; y <= y1; y += 280) {
          ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y);
          ctx.moveTo(x, y - 6); ctx.lineTo(x, y + 6);
        }
      }
      ctx.stroke();
    }

    if (ambientDust && dust.length) {
      ctx.fillStyle = 'rgba(23,22,20,0.09)';
      for (const d of dust) {
        const dx = d.wx + Math.sin(t * 0.45 + d.ph) * d.spd;
        const dy = d.wy - ((t * d.spd * 0.6) % 360);
        ctx.beginPath();
        ctx.arc(dx, dy, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (svgWorld) {
      svgWorld.setAttribute(
        'transform',
        `translate(${cx.toFixed(2)}, ${cy.toFixed(2)}) rotate(${rotDeg.toFixed(3)}) scale(${currentCam.zoom.toFixed(4)}) translate(${(-currentCam.x).toFixed(2)}, ${(-currentCam.y).toFixed(2)})`
      );
    }

    if (domWorld) {
      domWorld.style.transformOrigin = '0 0';
      domWorld.style.transform =
        `translate(${cx.toFixed(2)}px, ${cy.toFixed(2)}px) rotate(${rotDeg.toFixed(3)}deg) scale(${currentCam.zoom.toFixed(4)}) translate(${(-currentCam.x).toFixed(2)}px, ${(-currentCam.y).toFixed(2)}px)`;
    }

    if (three) {
      const { camera } = three;
      camera.left = (-W / 2) / currentCam.zoom;
      camera.right = (W / 2) / currentCam.zoom;
      camera.top = (H / 2) / currentCam.zoom;
      camera.bottom = (-H / 2) / currentCam.zoom;
      camera.position.set(currentCam.x - currentCam.shakeX / currentCam.zoom, -currentCam.y + currentCam.shakeY / currentCam.zoom, 800);
      camera.rotation.set(0, 0, -currentCam.rot);
      camera.updateProjectionMatrix();
    }
  }

  function endFrame({ renderThree = true } = {}) {
    ctx.restore();
    if (three && renderThree) {
      three.renderer.render(three.scene, three.camera);
    }
    const frameRecord = {
      t: currentTime,
      camera: { ...currentCam },
      objects: currentObserved.slice(),
      provenance: 'stage-weakmap-verified',
      alphaFadeEvents: currentAlphaFades,
    };
    PROVENANCE_STORE.set(frameRecord, { stageId: stageEl?.id || 'stage', ts: currentTime });
    lastVerifiedFrame = frameRecord;
    return frameRecord;
  }

  function getLastObservedFrame() {
    return lastVerifiedFrame;
  }

  function drawGlow(kind, wx, wy, r = 90, alpha = 0.85) {
    const sp = sprites[kind] || sprites.accent;
    if (alpha <= 0.005 || r <= 1) return;
    const prev = ctx.globalAlpha;
    ctx.globalAlpha = prev * alpha;
    ctx.drawImage(sp, wx - r, wy - r, r * 2, r * 2);
    ctx.globalAlpha = prev;
  }

  function drawOversizedCursor(screenCtx, sx, sy, scale = 1) {
    screenCtx.save();
    screenCtx.translate(sx, sy);
    screenCtx.scale(scale * 5.2, scale * 5.2);
    screenCtx.translate(-5.1, -3.4);
    screenCtx.shadowColor = 'rgba(17,18,20,0.32)';
    screenCtx.shadowBlur = 14;
    screenCtx.shadowOffsetY = 7;
    screenCtx.beginPath();
    screenCtx.moveTo(5.1, 3.4);
    screenCtx.lineTo(19.4, 11.7);
    screenCtx.quadraticCurveTo(20.1, 12.6, 19.0, 13.5);
    screenCtx.lineTo(12.7, 14.3);
    screenCtx.lineTo(9.6, 19.9);
    screenCtx.quadraticCurveTo(8.5, 20.6, 7.8, 19.5);
    screenCtx.closePath();
    screenCtx.fillStyle = '#141518';
    screenCtx.fill();
    screenCtx.shadowColor = 'transparent';
    screenCtx.strokeStyle = '#FFFFFF';
    screenCtx.lineWidth = 1.4;
    screenCtx.lineJoin = 'round';
    screenCtx.stroke();
    screenCtx.restore();
  }

  function setSvgPart(el, { x = 0, y = 0, rot = 0, sx = 1, sy = 1, ox = 0, oy = 0 } = {}) {
    if (!el) return;
    el.setAttribute(
      'transform',
      `translate(${(x + ox).toFixed(2)}, ${(y + oy).toFixed(2)}) rotate(${rot.toFixed(2)}) scale(${sx.toFixed(4)}, ${sy.toFixed(4)}) translate(${(-ox).toFixed(2)}, ${(-oy).toFixed(2)})`
    );
  }

  const pathLenCache = new WeakMap();
  function getCachedPathLength(el) {
    if (!el || typeof el.getTotalLength !== 'function') return 0;
    if (pathLenCache.has(el)) return pathLenCache.get(el);
    const len = el.getTotalLength() || 0;
    pathLenCache.set(el, len);
    return len;
  }

  function drawSvgPath(el, progress, { reverse = false } = {}) {
    if (!el) return 0;
    const len = getCachedPathLength(el);
    if (!(len > 0)) return 0;
    const p = Math.max(0, Math.min(1, Number(progress) || 0));
    el.style.strokeDasharray = `${len.toFixed(2)}`;
    const offset = reverse ? -len * (1 - p) : len * (1 - p);
    el.style.strokeDashoffset = `${offset.toFixed(2)}`;
    return len;
  }

  function sampleSvgPath(pathEl, progress) {
    if (!pathEl || typeof pathEl.getPointAtLength !== 'function') return { x: 0, y: 0, angleDeg: 0 };
    const len = getCachedPathLength(pathEl);
    if (!(len > 0)) return { x: 0, y: 0, angleDeg: 0 };
    const p = Math.max(0, Math.min(1, Number(progress) || 0));
    const d = p * len;
    const eps = Math.min(1, len * 0.005);
    const pt = pathEl.getPointAtLength(d);
    const p0 = pathEl.getPointAtLength(Math.max(0, d - eps));
    const p1 = pathEl.getPointAtLength(Math.min(len, d + eps));
    const angleDeg = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
    return { x: pt.x, y: pt.y, angleDeg };
  }

  function pinDomToWorld(domEl, cam, wx, wy, { offsetX = 0, offsetY = 0, anchor = 'center' } = {}) {
    if (!domEl) return { x: 0, y: 0 };
    const pt = worldToScreen(cam, wx, wy);
    const sx = pt.x + offsetX;
    const sy = pt.y + offsetY;
    const anchorShift = anchor === 'top-left' ? 'translate(0, 0)' : anchor === 'bottom-center' ? 'translate(-50%, -100%)' : 'translate(-50%, -50%)';
    domEl.style.position = 'absolute';
    domEl.style.left = `${sx.toFixed(2)}px`;
    domEl.style.top = `${sy.toFixed(2)}px`;
    domEl.style.transform = anchorShift;
    return { x: sx, y: sy };
  }

  function setSubtitle(cues, t) {
    if (!subEl) return;
    const cue = cues.find((c) => t >= c.start && t < c.end);
    if (!cue) {
      subEl.style.display = 'none';
      return;
    }
    subEl.style.display = 'inline-flex';
    subEl.querySelector('.sub-txt').textContent = cue.text;
  }

  // 暴露给 audit-process.mjs 的同源状态采样桥（生产 render(t) 与审计严格共享一套求值）
  function attachAuditBridge({ director = null, segmentId = 'seg_01', route = 'mg', renderFn }) {
    window.__V2_AUDIT_BRIDGE = {
      schemaVersion: 2,
      segmentId,
      route,
      worldMap,
      isProvenanceVerified,
      exportMeta: () => ({
        segmentId,
        route,
        duration: window.DUR || 0,
        ambientDust,
        paperTexture,
        director: director ? director.getAuditMeta() : null,
        motionPrimitives: __motionTelemetry.snapshot(),
      }),
      sampleAt: (sec) => {
        renderFn(sec);
        const rec = getLastObservedFrame();
        return {
          ...(rec || { t: sec, camera: currentCam, objects: [], provenance: 'unverified' }),
          provenanceVerified: isProvenanceVerified(rec),
        };
      },
    };
  }

  return {
    W, H, P, ctx, three, pipKeepout, worldMap,
    beginFrame, endFrame, observeDraw, getLastObservedFrame, isProvenanceVerified, attachAuditBridge,
    preloadAigcClips, drawAigcClip,
    drawGlow, drawOversizedCursor,
    setSvgPart, drawSvgPath, sampleSvgPath, pinDomToWorld,
    setSubtitle, worldToScreen,
  };
}
