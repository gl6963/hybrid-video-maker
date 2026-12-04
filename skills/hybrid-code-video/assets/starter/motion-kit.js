// motion-kit.js — 多要素连续空间物理与镜头工程引擎 (100% 纯时间函数 t)
// 融合：Table-VideoSOP (ease.camera, LAG, drop, dampedStep, chain, solveFollowCamera) + LeaderAI (对数缩放插值 kfZoom)

export const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const lerpLog = (a, b, k) => Math.exp(lerp(Math.log(Math.max(1e-4, a)), Math.log(Math.max(1e-4, b)), k));
export const window01 = (t, start, end) => (end <= start ? (t >= start ? 1 : 0) : clamp01((t - start) / (end - start)));

// 确定性伪随机数（严禁 Math.random）
export function seededRng(seed = 7) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 1000000) / 1000000;
  };
}

export function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (u) => ((ax * u + bx) * u + cx) * u;
  const Y = (u) => ((ay * u + by) * u + cy) * u;
  const dX = (u) => (3 * ax * u + 2 * bx) * u + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let u = x;
    for (let i = 0; i < 6; i++) {
      const d = dX(u);
      if (Math.abs(d) < 1e-6) break;
      u -= (X(u) - x) / d;
    }
    return Y(clamp01(u));
  };
}

// 职责专用曲线（严禁拿默认 smoothstep 做镜头！）
export const ease = {
  camera: cubicBezier(0.30, 0.00, 0.25, 1.00), // 起步果断，~26% 处达 2.4x 峰速，长尾落定
  push: cubicBezier(0.35, 0.10, 0.25, 1.00),
  reveal: cubicBezier(0.16, 1.00, 0.30, 1.00),
  travel: cubicBezier(0.22, 0.72, 0.22, 1.00),
  process: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  leave: cubicBezier(0.50, 0.00, 0.75, 0.40),
  fall: (p) => p * p,
};

// 附属件因果滞后（60fps 帧单位换算秒）
export const LAG = { near: 3 / 60, mid: 5 / 60, far: 7 / 60 };

export const seg = (t, start, end, e = ease.process) => e(window01(t, start, end));

export const bump = (t, start, dur) => {
  if (!(dur > 0)) return 0;
  const u = (t - start) / dur;
  return u > 0 && u < 1 ? Math.sin(u * Math.PI) : 0;
};

// 受力过冲阶跃（默认单次利落过冲；对 zeta >= 1 临界/过阻尼与 omega <= 0 做安全防护）
export function dampedStep(dt, { zeta = 0.55, omega = 9.5 } = {}) {
  if (dt <= 0 || !(omega > 0)) return 0;
  const z = Math.max(0.01, zeta);
  if (z < 1) {
    const wd = omega * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * omega * dt) * (Math.cos(wd * dt) + ((z * omega) / wd) * Math.sin(wd * dt));
  }
  if (Math.abs(z - 1) < 1e-6) {
    return 1 - Math.exp(-omega * dt) * (1 + omega * dt);
  }
  const s = Math.sqrt(z * z - 1);
  const r1 = -omega * (z - s);
  const r2 = -omega * (z + s);
  return 1 - (r2 * Math.exp(r1 * dt) - r1 * Math.exp(r2 * dt)) / (r2 - r1);
}

// 接触后余摆
export function sway(dt, { hz = 1.4, decay = 3.2, span = 1.5 } = {}) {
  return dt > 0 && dt < span ? Math.sin(dt * 2 * Math.PI * hz) * Math.exp(-dt * decay) : 0;
}

// 瞬态受压与指数回弹
export function press(dt, { rise = 0.05, tau = 0.11, span = 0.55 } = {}) {
  return dt > 0 && dt < span ? Math.sin(Math.min(1, dt / rise) * Math.PI / 2) * Math.exp(-dt / tau) : 0;
}

// 重物撞击震动
export function shake(dt, { hz = 9, decay = 11, span = 0.36 } = {}) {
  return dt > 0 && dt < span ? Math.sin(dt * 2 * Math.PI * hz) * Math.exp(-dt * decay) : 0;
}

// 多事件滞后响应叠加（支持 maxAbs 幅度上限保护，避免密集事件叠加导致过度抖动）
export function respond(t, events, fn, { lag = LAG.near, maxAbs = null } = {}) {
  if (!Array.isArray(events) || !events.length) return 0;
  let sum = 0;
  for (const e of events) {
    const dt = t - e.t - lag;
    if (dt > 0) sum += fn(dt, e);
  }
  if (maxAbs != null && maxAbs > 0) {
    sum = Math.max(-maxAbs, Math.min(maxAbs, sum));
  }
  return sum;
}

// 蓄力预备压缩 -> 释放拉伸 -> 微回正
export function actionEnvelope(t, start, { anticipation = 0.14, release = 0.16, squash = 0.07, stretch = 0.05, settle = 0.02 } = {}) {
  const ant = seg(t, start - anticipation, start) * (1 - seg(t, start, start + 0.06));
  return squash * ant - stretch * bump(t, start, release) + settle * bump(t, start + release, release);
}

// 重力落体（可见下落 >=0.3s，触地 9% 压扁、-2.5% 回弹、3 帧滞后底座受压）
export function drop(t, t0, t1, height) {
  if (!(t1 > t0)) {
    throw new RangeError(`drop requires t1 > t0 (got t0=${t0}, t1=${t1})`);
  }
  if (t < t0) return { y: -height, squash: 0, contact: false, follower: 0, visible: false };
  if (t < t1) {
    const u = (t - t0) / (t1 - t0);
    return { y: -height * (1 - u * u), squash: -0.05 * u * u, contact: false, follower: 0, visible: true };
  }
  const dt = t - t1;
  let squash = 0;
  if (dt < 0.05) squash = 0.09 * (dt / 0.05);
  else if (dt < 0.15) squash = 0.09 + (-0.025 - 0.09) * ((dt - 0.05) / 0.10);
  else if (dt < 0.34) squash = -0.025 * (1 - (dt - 0.15) / 0.19);
  const lag = dt - LAG.near;
  const follower = lag > 0 && lag < 0.38 ? Math.sin((Math.PI * lag) / 0.17) * Math.exp(-lag / 0.16) : 0;
  return { y: 0, squash, contact: true, follower, visible: true };
}

// 排时间表与死空档扫描器：自动词前起势、交叠收尾，并返回所有 > maxGap 秒的未覆盖死窗！
export function chain(beats, { lead = 0.12, overlap = 0.18, maxGap = 0.50, totalDur = null, readingWindows = [] } = {}) {
  const sorted = [...beats].sort((a, b) => (a.at ?? a.start) - (b.at ?? b.start));
  const schedule = sorted.map((b, idx) => {
    const start = b.start ?? Math.max(0, b.at - lead);
    const dur = b.dur ?? 0.65;
    const end = b.end ?? start + dur;
    const prev = idx > 0 ? sorted[idx - 1] : null;
    return { ...b, start, end, overlappedWithPrev: prev ? start < (prev.end ?? (prev.at - lead + (prev.dur ?? 0.65))) - overlap * 0.2 : false };
  });

  const isExempt = (t0, t1) => readingWindows.some(([rs, re]) => t0 >= rs - 0.05 && t1 <= re + 0.05);
  const gaps = [];
  let cursor = 0;
  for (const item of schedule) {
    if (item.start - cursor > maxGap && !isExempt(cursor, item.start)) {
      gaps.push({ start: +cursor.toFixed(3), end: +item.start.toFixed(3), duration: +(item.start - cursor).toFixed(3) });
    }
    cursor = Math.max(cursor, item.end);
  }
  if (totalDur !== null && totalDur - cursor > maxGap && !isExempt(cursor, totalDur)) {
    gaps.push({ start: +cursor.toFixed(3), end: +totalDur.toFixed(3), duration: +(totalDur - cursor).toFixed(3) });
  }
  return { schedule, gaps };
}

// 屏幕锚点反算相机公式（Table-VideoSOP 镜头推进核心：防止主体位移与相机位移互相抵消！）
export function solveFollowCamera({ wx, wy, screenX = 960, screenY = 540, zoom = 1, rot = 0, W = 1920, H = 1080 }) {
  return {
    x: wx - (screenX - W / 2) / zoom,
    y: wy - (screenY - H / 2) / zoom,
    zoom,
    rot,
  };
}

// 对数缩放多关键帧世界相机求值器
export function evalCameraTrack(t, keys) {
  if (!keys?.length) return { x: 0, y: 0, zoom: 1, rot: 0 };
  if (t <= keys[0].t) return { x: keys[0].x, y: keys[0].y, zoom: keys[0].zoom ?? 1, rot: keys[0].rot ?? 0 };
  for (let i = 1; i < keys.length; i++) {
    const k1 = keys[i];
    if (t <= k1.t) {
      const k0 = keys[i - 1];
      const fn = k1.ease || ease.camera;
      const p = fn(window01(t, k0.t, k1.t));
      return {
        x: lerp(k0.x, k1.x, p),
        y: lerp(k0.y, k1.y, p),
        zoom: lerpLog(k0.zoom ?? 1, k1.zoom ?? 1, p),
        rot: lerp(k0.rot ?? 0, k1.rot ?? 0, p),
      };
    }
  }
  const last = keys[keys.length - 1];
  return { x: last.x, y: last.y, zoom: last.zoom ?? 1, rot: last.rot ?? 0 };
}

// 声明式相机轨道封装（无皮肤 Headless 原语：自动解析 follow 目标锚点并按时间排序求值）
export function createCameraRig(rawKeys = [], { W = 1920, H = 1080 } = {}) {
  const resolved = [...rawKeys]
    .sort((a, b) => a.t - b.t)
    .map((k) => {
      const zoom = Math.max(1e-4, k.zoom ?? 1);
      const rot = k.rot ?? 0;
      if (k.follow) {
        const solved = solveFollowCamera({
          wx: k.follow.wx,
          wy: k.follow.wy,
          screenX: k.follow.screenX ?? W / 2,
          screenY: k.follow.screenY ?? H / 2,
          zoom,
          rot,
          W,
          H,
        });
        return { t: k.t, ...solved, ease: k.ease };
      }
      return { t: k.t, x: k.x ?? 0, y: k.y ?? 0, zoom, rot, ease: k.ease };
    });
  return {
    keys: resolved,
    at: (t) => evalCameraTrack(t, resolved),
  };
}
