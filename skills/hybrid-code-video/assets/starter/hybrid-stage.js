// hybrid-stage.js — 同轴四层混合舞台控制器
// L1 Canvas (底纹/网格/粒子/辉光精灵) + L2 Three.js (透明真3D英雄道具) + L3 SVG (可动机械器官) + L4 DOM (真实截图窗/光标/PIP/单行字幕)
// 所有图层严格共享同一个世界相机 cam = { x, y, zoom, rot }，100% 纯时间确定性。

import { seededRng } from './motion-kit.js';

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

  // Split an oversized token slice (> maxChars, no punctuation) at natural balanced boundaries (never 1-2 char orphans)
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
    // Punctuation-aware path: split each original sentence on natural punctuation, merge short adjacent clauses <= maxChars, map to exact word timestamps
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
      // Merge short adjacent clauses inside the same sentence if combined weight <= maxChars and pause < pauseGap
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
    // Fallback when only words[] is provided: split on pauses first, then balanced splitLongTokens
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

export function createHybridStage({
  stageEl,
  W = 1920,
  H = 1080,
  palette = {},
  mode = 'pure', // 'pure' | 'pip'
  THREE = null,  // 传入本地 import * as THREE from 'three' 时自动激活真 3D 透明同轴层
  seed = 42,
} = {}) {
  const P = {
    bg: '#F1EEE7',
    ink: '#111214',
    muted: '#6E7480',
    accent: '#E53924',
    accent2: '#16A34A',
    ...palette,
  };

  // 适配预览窗口缩放，保持内部取帧严格 W×H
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

  // L1: Canvas 2D 环境与高频粒子画布
  const l1Canvas = stageEl.querySelector('#l1-canvas');
  l1Canvas.width = W; l1Canvas.height = H;
  const ctx = l1Canvas.getContext('2d');

  // 预烘焙柔和辉光精灵（比实时 shadowBlur 快 10 倍且确定性更好）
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

  // 环境视差微尘（确定性种子生成）
  const rng = seededRng(seed);
  const dust = Array.from({ length: 72 }, () => ({
    wx: (rng() - 0.2) * 4200,
    wy: (rng() - 0.5) * 1800,
    r: 1.4 + rng() * 2.4,
    spd: 12 + rng() * 22,
    ph: rng() * Math.PI * 2,
  }));

  // L2: Three.js 透明正交同轴层（1 Three 单位 === 1 世界像素，与 SVG/Canvas 严丝合缝对齐！）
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

  // L3: Inline SVG 世界层 & L4: DOM 世界层与屏幕 HUD 层
  const svgWorld = stageEl.querySelector('#svg-world');
  const domWorld = stageEl.querySelector('#dom-world');
  const subEl = stageEl.querySelector('#hud-subtitle');
  const pipKeepout = mode === 'pip' ? { x0: 1500, y0: 650, cx: 1714, cy: 862, r: 150 } : null;

  // 同步所有层的世界相机矩阵：screenPos = center + Rotate(rot) * Scale(zoom) * (worldPos - cam)
  function beginFrame(t, cam) {
    const cx = W / 2 + (cam.shakeX || 0);
    const cy = H / 2 + (cam.shakeY || 0);
    const rotDeg = ((cam.rot || 0) * 180) / Math.PI;

    // 1. Canvas 底色、世界网格与微尘
    ctx.save();
    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.translate(cx, cy);
    ctx.rotate(cam.rot || 0);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    const hw = (W / 2) / cam.zoom + 280;
    const hh = (H / 2) / cam.zoom + 280;
    const x0 = Math.floor((cam.x - hw) / 140) * 140;
    const x1 = Math.ceil((cam.x + hw) / 140) * 140;
    const y0 = Math.floor((cam.y - hh) / 140) * 140;
    const y1 = Math.ceil((cam.y + hh) / 140) * 140;

    ctx.strokeStyle = 'rgba(17,18,20,0.055)';
    ctx.lineWidth = 1 / cam.zoom;
    ctx.beginPath();
    for (let x = x0; x <= x1; x += 140) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
    for (let y = y0; y <= y1; y += 140) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(17,18,20,0.15)';
    ctx.lineWidth = 1.4 / cam.zoom;
    ctx.beginPath();
    for (let x = Math.floor(x0 / 280) * 280; x <= x1; x += 280) {
      for (let y = Math.floor(y0 / 280) * 280; y <= y1; y += 280) {
        ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y);
        ctx.moveTo(x, y - 6); ctx.lineTo(x, y + 6);
      }
    }
    ctx.stroke();

    // 环境微尘（持续微动层）
    ctx.fillStyle = 'rgba(17,18,20,0.10)';
    for (const d of dust) {
      const dx = d.wx + Math.sin(t * 0.45 + d.ph) * d.spd;
      const dy = d.wy - ((t * d.spd * 0.6) % 360);
      ctx.beginPath();
      ctx.arc(dx, dy, d.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. SVG 世界矩阵对齐
    if (svgWorld) {
      svgWorld.setAttribute(
        'transform',
        `translate(${cx.toFixed(2)}, ${cy.toFixed(2)}) rotate(${rotDeg.toFixed(3)}) scale(${cam.zoom.toFixed(4)}) translate(${(-cam.x).toFixed(2)}, ${(-cam.y).toFixed(2)})`
      );
    }

    // 3. DOM 世界矩阵对齐（切记不在内部缩放文字上加 will-change）
    if (domWorld) {
      domWorld.style.transformOrigin = '0 0';
      domWorld.style.transform =
        `translate(${cx.toFixed(2)}px, ${cy.toFixed(2)}px) rotate(${rotDeg.toFixed(3)}deg) scale(${cam.zoom.toFixed(4)}) translate(${(-cam.x).toFixed(2)}px, ${(-cam.y).toFixed(2)}px)`;
    }

    // 4. Three.js 正交视锥同步（注意 Three Y 轴向上，世界坐标 Y 轴向下：worldToThree(wx, wy) = (wx, -wy)）
    if (three) {
      const { camera } = three;
      camera.left = (-W / 2) / cam.zoom;
      camera.right = (W / 2) / cam.zoom;
      camera.top = (H / 2) / cam.zoom;
      camera.bottom = (-H / 2) / cam.zoom;
      camera.position.set(cam.x - (cam.shakeX || 0) / cam.zoom, -cam.y + (cam.shakeY || 0) / cam.zoom, 800);
      camera.rotation.set(0, 0, -(cam.rot || 0));
      camera.updateProjectionMatrix();
    }
  }

  function endFrame({ renderThree = true } = {}) {
    ctx.restore();
    if (three && renderThree) {
      three.renderer.render(three.scene, three.camera);
    }
  }

  function drawGlow(kind, wx, wy, r = 90, alpha = 0.85) {
    const sp = sprites[kind] || sprites.accent;
    if (alpha <= 0.005 || r <= 1) return;
    const prev = ctx.globalAlpha;
    ctx.globalAlpha = prev * alpha;
    ctx.drawImage(sp, wx - r, wy - r, r * 2, r * 2);
    ctx.globalAlpha = prev;
  }

  // 在屏幕 HUD 层绘制箭尖锁死枢轴的 ~125px 实体大光标
  function drawOversizedCursor(screenCtx, sx, sy, scale = 1) {
    screenCtx.save();
    screenCtx.translate(sx, sy);
    screenCtx.scale(scale * 5.2, scale * 5.2);
    screenCtx.translate(-5.1, -3.4); // 严格以箭头尖端为缩放旋转枢轴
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

  // SVG 独立部件确定性变换助手（支持指定部件局部枢轴 ox, oy）
  function setSvgPart(el, { x = 0, y = 0, rot = 0, sx = 1, sy = 1, ox = 0, oy = 0 } = {}) {
    if (!el) return;
    el.setAttribute(
      'transform',
      `translate(${(x + ox).toFixed(2)}, ${(y + oy).toFixed(2)}) rotate(${rot.toFixed(2)}) scale(${sx.toFixed(4)}, ${sy.toFixed(4)}) translate(${(-ox).toFixed(2)}, ${(-oy).toFixed(2)})`
    );
  }

  // Headless 原语 ①：SVG 路径确定性描边生长（自动缓存总长，避免每帧重复测长）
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

  // Headless 原语 ②：沿 SVG 路径采样坐标与切线角度（用于沿轨运动自动对齐朝向）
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

  // Headless 原语 ③：将 HUD/DOM 标签钉死在 3D/SVG 世界坐标点上（同轴防漂移）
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

  // 单行底部字幕直接切换（遵循 D1 豁免边界：句末去标点，不做淡入淡出）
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

  function worldToScreen(cam, wx, wy) {
    const dx = (wx - cam.x) * cam.zoom;
    const dy = (wy - cam.y) * cam.zoom;
    const c = Math.cos(cam.rot || 0), s = Math.sin(cam.rot || 0);
    return {
      x: W / 2 + dx * c - dy * s + (cam.shakeX || 0),
      y: H / 2 + dx * s + dy * c + (cam.shakeY || 0),
    };
  }

  return {
    W, H, P, ctx, three, pipKeepout,
    beginFrame, endFrame, drawGlow, drawOversizedCursor,
    setSvgPart, drawSvgPath, sampleSvgPath, pinDomToWorld,
    setSubtitle, worldToScreen,
  };
}
