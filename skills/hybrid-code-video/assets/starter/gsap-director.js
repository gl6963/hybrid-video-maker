// gsap-director.js (V2.0) — GSAP 3.15 确定性导演内核 × 迪士尼十二原则 × Table-VideoSOP 职责曲线
//
// 核心工程铁律：
// 1. 离线加载 ./vendor/gsap/（零 CDN 依赖），默认注册 CustomEase / CustomBounce / CustomWiggle / MorphSVG / DrawSVG / MotionPath / SplitText；
// 2. 100% 纯时间确定性：所有动画挂载于 paused Timeline，window.render(t) 每次调用 director.seek(t) 精确驱动 tl.time(t, true)；
//    严禁在 onStart / onComplete 中写累积式状态副作用！
// 3. 统一事件协议桥接：原生消费 events.json / words.json，将词点标签、动作覆盖与接力滞后直接沉淀给 audit-process.mjs。

import { gsap } from './vendor/gsap/index.js';
import { CustomEase } from './vendor/gsap/CustomEase.js';
import { CustomBounce } from './vendor/gsap/CustomBounce.js';
import { CustomWiggle } from './vendor/gsap/CustomWiggle.js';
import { MorphSVGPlugin } from './vendor/gsap/MorphSVGPlugin.js';
import { DrawSVGPlugin } from './vendor/gsap/DrawSVGPlugin.js';
import { MotionPathPlugin } from './vendor/gsap/MotionPathPlugin.js';
import { SplitText } from './vendor/gsap/SplitText.js';
import { LAG, __motionTelemetry } from './motion-kit.js';

let registered = false;

export function ensureGsapRegistered() {
  if (registered) return;
  registered = true;
  gsap.registerPlugin(
    CustomEase,
    CustomBounce,
    CustomWiggle,
    MorphSVGPlugin,
    DrawSVGPlugin,
    MotionPathPlugin,
    SplitText
  );
  // 离线确定性渲染配置：禁止实时帧率追赶插值
  gsap.ticker.lagSmoothing(0);
  if (typeof gsap.ticker.sleep === 'function') gsap.ticker.sleep();

  // 预注册 Table-VideoSOP + 标杆灵动脉冲职责曲线族（迪士尼第 6 原则：按职责选曲线）
  CustomEase.create('tv.camera', 'M0,0 C0.30,0 0.25,1 1,1');     // 起步果断，26%处 2.4x 峰速，长尾落定
  CustomEase.create('tv.push', 'M0,0 C0.35,0.10 0.25,1 1,1');   // 镜头轻推
  CustomEase.create('tv.reveal', 'M0,0 C0.16,1 0.30,1 1,1');    // 利落展开到位
  CustomEase.create('tv.travel', 'M0,0 C0.22,0.72 0.22,1 1,1'); // 快速转交归位（看落点）
  CustomEase.create('tv.process', 'M0,0 C0.42,0 0.58,1 1,1');   // 过程清晰可读
  CustomEase.create('tv.leave', 'M0,0 C0.50,0 0.75,0.40 1,1');  // 加速退场
  CustomEase.create('tv.fall', 'M0,0 C0.55,0 0.90,0.35 1,1');   // 重力加速下落
  CustomEase.create('tv.burst', 'M0,0 C0.12,1.18 0.24,1.06 0.48,1 0.66,1 0.84,1 1,1'); // 0.3s 爆发过冲 + 利落刹停
  CustomEase.create('tv.anticipate', 'M0,0 C0.14,-0.16 0.26,-0.18 0.36,0.08 0.50,1.08 0.72,1 1,1'); // 蓄力反向压缩 -> 弹射过冲

  // 重物砸落（带独立 squash 挤压通道，迪士尼第 1 原则）
  CustomBounce.create('tv.stamp', { strength: 0.32, squash: 2.2, squashID: 'tv.stamp-squash' });
  CustomWiggle.create('tv.impact', { wiggles: 5, type: 'easeOut' });
}

export function findWordTime(wordsData, keyword, { occurrence = 1, fallback = 0 } = {}) {
  const words = Array.isArray(wordsData) ? wordsData : (wordsData?.words || []);
  const norm = (s) => String(s || '').replace(/[^\w\u4e00-\u9fff]+/g, '').toLowerCase();
  const target = norm(keyword);
  if (!target || !words.length) return fallback;

  let hit = 0;
  for (let i = 0; i < words.length; i++) {
    let acc = '';
    for (let j = i; j < Math.min(words.length, i + 8); j++) {
      acc += norm(words[j].word || words[j].text);
      if (acc === target || acc.includes(target)) {
        hit++;
        if (hit === occurrence) return Number(words[i].start) || fallback;
        break;
      }
      if (acc.length > target.length + 6) break;
    }
  }
  return fallback;
}

export function createGsapDirector({
  duration = 10,
  wordsData = null,
  eventsSpec = null,
  initialState = {},
} = {}) {
  ensureGsapRegistered();

  // 深拷贝初始状态，确保每次 seek(t) 从精确声明态求值
  const state = structuredClone(initialState);
  const tl = gsap.timeline({ paused: true, smoothChildTiming: false });
  const declaredActions = [];
  const declaredRelays = [];
  const readingWindows = Array.isArray(eventsSpec?.readingWindows) ? [...eventsSpec.readingWindows] : [];

  function registerAction(meta) {
    declaredActions.push({
      id: meta.id || `act_${declaredActions.length + 1}`,
      actor: meta.actor || 'unknown',
      kind: meta.kind || 'burst',
      start: Number(meta.start ?? 0),
      end: Number(meta.end ?? (Number(meta.start ?? 0) + Number(meta.dur ?? 0.35))),
      ease: meta.ease || 'tv.burst',
      wordAnchor: meta.wordAnchor || null,
      processKind: meta.processKind || null,
    });
  }

  function registerRelay({ id, from, to, triggerTime, lag = LAG.near, kind = 'follow' }) {
    declaredRelays.push({
      id: id || `relay_${declaredRelays.length + 1}`,
      from,
      to,
      triggerTime: Number(triggerTime),
      lag: Number(lag),
      kind,
    });
  }

  function atWord(keyword, { lead = 0.10, occurrence = 1, fallback = 0 } = {}) {
    const wt = findWordTime(wordsData, keyword, { occurrence, fallback });
    return Math.max(0, +(wt - lead).toFixed(3));
  }

  // 迪士尼原则编排原语 ①：Snappy Burst + Clean Hold（爆发入场 + 刹停定格）
  function burst(target, fromVars, toVars, atSec, { dur = 0.34, ease = 'tv.burst', actor = 'prop', id = null, wordAnchor = null } = {}) {
    __motionTelemetry.record('gsap.burst');
    tl.fromTo(target, { ...fromVars }, { ...toVars, duration: dur, ease, immediateRender: false }, atSec);
    registerAction({ id, actor, kind: 'burst', start: atSec, end: atSec + dur, ease, wordAnchor });
    return tl;
  }

  // 迪士尼原则编排原语 ②：Anticipate Strike（预备压缩/微举 -> 高速弹射/砸落 -> 附属件晚 3 帧滞后回应）
  function anticipateStrike(target, {
    from,
    anticipation,
    to,
    atSec,
    antDur = 0.12,
    strikeDur = 0.28,
    ease = 'tv.burst',
    actor = 'prop',
    follower = null,
    followerVars = null,
    followerLag = LAG.near,
    id = null,
  }) {
    __motionTelemetry.record('gsap.anticipateStrike');
    const tAnt = Math.max(0, atSec - antDur);
    tl.fromTo(target, { ...from }, { ...anticipation, duration: antDur, ease: 'power2.in', immediateRender: false }, tAnt);
    tl.to(target, { ...to, duration: strikeDur, ease, immediateRender: false }, atSec);
    registerAction({ id, actor, kind: 'anticipate-strike', start: tAnt, end: atSec + strikeDur, ease });
    if (follower && followerVars) {
      const tLag = atSec + strikeDur * 0.55 + followerLag;
      tl.to(follower, { ...followerVars, duration: 0.32, ease: 'tv.impact', immediateRender: false }, tLag);
      registerRelay({ from: actor, to: follower._auditId || 'follower', triggerTime: atSec + strikeDur * 0.55, lag: followerLag, kind: 'rigid-feedback' });
    }
    return tl;
  }

  // 迪士尼原则编排原语 ③：Crowd Stagger Wave（10–40 对象错峰群体波浪调度）
  function crowdWave(targets, fromVars, toVars, atSec, {
    dur = 0.32,
    amount = 0.45,
    from = 'start',
    grid = 'auto',
    ease = 'tv.burst',
    actor = 'crowd',
    id = null,
  } = {}) {
    __motionTelemetry.record('gsap.crowdWave');
    tl.fromTo(
      targets,
      { ...fromVars },
      { ...toVars, duration: dur, ease, stagger: { amount, from, grid }, immediateRender: false },
      atSec
    );
    registerAction({ id, actor, kind: 'crowd-wave', start: atSec, end: atSec + dur + amount, ease, processKind: 'geometry' });
    return tl;
  }

  // 迪士尼原则编排原语 ④：真实路径生长（DrawSVGPlugin，规避旧 pathLength 虚线全显坑）
  function drawStroke(svgPathTarget, atSec, { dur = 0.42, from = '0%', to = '100%', ease = 'tv.process', actor = 'path', id = null } = {}) {
    __motionTelemetry.record('gsap.drawStroke');
    tl.fromTo(svgPathTarget, { drawSVG: from }, { drawSVG: to, duration: dur, ease, immediateRender: false }, atSec);
    registerAction({ id, actor, kind: 'draw-path', start: atSec, end: atSec + dur, ease, processKind: 'path' });
    return tl;
  }

  // 迪士尼原则编排原语 ⑤：同物矢量变形（MorphSVGPlugin）
  function morphPath(svgPathTarget, targetShape, atSec, { dur = 0.45, ease = 'tv.travel', actor = 'morph', id = null } = {}) {
    __motionTelemetry.record('gsap.morphPath');
    tl.to(svgPathTarget, { morphSVG: targetShape, duration: dur, ease, immediateRender: false }, atSec);
    registerAction({ id, actor, kind: 'morph', start: atSec, end: atSec + dur, ease, processKind: 'morph' });
    return tl;
  }

  // 迪士尼原则编排原语 ⑥：弧线运动（MotionPathPlugin）
  function arcMove(target, pathPoints, atSec, { dur = 0.55, autoRotate = false, ease = 'tv.travel', actor = 'arc', id = null } = {}) {
    __motionTelemetry.record('gsap.arcMove');
    tl.to(target, { motionPath: { path: pathPoints, curviness: 1.35, autoRotate }, duration: dur, ease, immediateRender: false }, atSec);
    registerAction({ id, actor, kind: 'arc-move', start: atSec, end: atSec + dur, ease, processKind: 'geometry' });
    return tl;
  }

  // 确定性任意时间跳转求值（供 window.render(t) 调用）
  function seek(t) {
    const clamped = Math.max(0, Math.min(duration, Number(t) || 0));
    tl.time(clamped, true);
    return state;
  }

  function getAuditMeta() {
    return {
      gsapVersion: gsap.version,
      duration,
      eventsSpec: eventsSpec || null,
      actions: declaredActions,
      relays: declaredRelays,
      readingWindows,
      motionPrimitives: __motionTelemetry.snapshot(),
    };
  }

  return {
    gsap,
    tl,
    state,
    seek,
    atWord,
    burst,
    anticipateStrike,
    crowdWave,
    drawStroke,
    morphPath,
    arcMove,
    registerAction,
    registerRelay,
    getAuditMeta,
    LAG,
  };
}

export {
  gsap,
  CustomEase,
  CustomBounce,
  CustomWiggle,
  MorphSVGPlugin,
  DrawSVGPlugin,
  MotionPathPlugin,
  SplitText,
};
