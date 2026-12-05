// motion-kit.js (V2.0) — 多要素连续空间物理、弧线相机与灵动节奏引擎 (100% 纯时间函数 t)
// 深度融合：Table-VideoSOP (ease.camera, LAG, drop, dampedStep, chain, cubicPath, splinePath, createScreenArcMap, followCamera, handoffCamera)
// + 迪士尼十二原则 & 标杆动静反差 (burstHold, microTilt, brakeTilt, staggerWave, morphPose)

export const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const lerpLog = (a, b, k) => Math.exp(lerp(Math.log(Math.max(1e-4, a)), Math.log(Math.max(1e-4, b)), k));
export const window01 = (t, start, end) => (end <= start ? (t >= start ? 1 : 0) : clamp01((t - start) / (end - start)));

// 运行态原语使用追踪器（供 V2.0 audit-process.mjs 统计物理原语真实命中，不改变任何渲染结果）
export const __motionTelemetry = {
  hits: new Map(),
  record(name) {
    this.hits.set(name, (this.hits.get(name) || 0) + 1);
  },
  snapshot() {
    return Object.fromEntries(this.hits.entries());
  },
  reset() {
    this.hits.clear();
  },
};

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
  burst: cubicBezier(0.14, 1.00, 0.22, 1.00),  // 极端动静反差爆发曲线
  anticipate: (p) => {
    const s = 1.70158;
    return p * p * ((s + 1) * p - s);
  },
  backOut: (p, overshoot = 1.45) => {
    const q = p - 1;
    return 1 + q * q * ((overshoot + 1) * q + overshoot);
  },
};

// 附属件因果滞后（60fps 帧单位换算秒，任意渲染帧率通用）
export const LAG = { near: 3 / 60, mid: 5 / 60, far: 7 / 60 };

export const seg = (t, start, end, e = ease.process) => e(window01(t, start, end));

export const bump = (t, start, dur) => {
  if (!(dur > 0)) return 0;
  const u = (t - start) / dur;
  return u > 0 && u < 1 ? Math.sin(u * Math.PI) : 0;
};

// V2.0 原语 ①：极端动静反差（Snappy Burst + Clean Hold）
// 0.25–0.42s 高速爆发并带利落过冲，随后立刻干净停稳，复现标杆灵动脉冲波形
export function burstHold(t, t0, { burst = 0.34, overshoot = 1.35 } = {}) {
  __motionTelemetry.record('burstHold');
  if (t <= t0) return 0;
  const u = clamp01((t - t0) / Math.max(0.05, burst));
  if (u >= 1) return 1;
  return ease.backOut(u, overshoot);
}

// V2.0 原语 ②：确定性手工微倾角（打破横平竖直程序僵硬感）
export function microTilt(index = 0, seed = 42, maxDeg = 4.5) {
  __motionTelemetry.record('microTilt');
  const rng = seededRng(seed * 97 + index * 31 + 13);
  const sign = rng() > 0.5 ? 1 : -1;
  const mag = 1.2 + rng() * Math.max(0.5, maxDeg - 1.2);
  return +(sign * mag).toFixed(2);
}

// V2.0 原语 ③：刚性道具冲入刹停歪身回正弹簧（迪士尼挤压拉伸的刚性件替代方案）
export function brakeTilt(dt, { dir = 1, deg = 5.5, hz = 2.6, decay = 6.2, span = 0.85 } = {}) {
  __motionTelemetry.record('brakeTilt');
  if (dt <= 0 || dt >= span) return 0;
  return dir * deg * Math.sin(dt * Math.PI * 2 * hz) * Math.exp(-dt * decay);
}

// V2.0 原语 ④：10–40 对象群体波浪编排（线性 / 对角网格 / 放射）
export function staggerWave(t, index, total, {
  t0 = 0,
  step = 0.032,
  dur = 0.34,
  pattern = 'linear', // 'linear' | 'diagonal' | 'center' | 'reverse'
  cols = 6,
  overshoot = 1.15,
} = {}) {
  __motionTelemetry.record('staggerWave');
  let order = index;
  if (pattern === 'reverse') {
    order = Math.max(0, total - 1 - index);
  } else if (pattern === 'diagonal') {
    const r = Math.floor(index / Math.max(1, cols));
    const c = index % Math.max(1, cols);
    order = r + c;
  } else if (pattern === 'center') {
    const mid = (total - 1) / 2;
    order = Math.abs(index - mid);
  }
  const start = t0 + order * step;
  const raw = window01(t, start, start + dur);
  const eased = raw >= 1 ? 1 : raw <= 0 ? 0 : ease.backOut(raw, overshoot);
  return { raw, eased, started: t >= start, done: raw >= 1, start };
}

// V2.0 原语 ⑤：同物变形魔术位姿插值（支持 3D 翻面换背板材质 + 缩放/角标缩角）
export function morphPose(t, t0, t1, fromPose, toPose, { flipY = false, easeFn = ease.travel } = {}) {
  __motionTelemetry.record('morphPose');
  const p = seg(t, t0, t1, easeFn);
  const flipDeg = flipY ? lerp(0, 180, p) : 0;
  return {
    p,
    x: lerp(fromPose.x ?? 0, toPose.x ?? 0, p),
    y: lerp(fromPose.y ?? 0, toPose.y ?? 0, p),
    scale: lerp(fromPose.scale ?? 1, toPose.scale ?? 1, p),
    rot: lerp(fromPose.rot ?? 0, toPose.rot ?? 0, p),
    flipDeg,
    showingBack: flipY ? flipDeg >= 90 : p >= 0.5,
    scaleX: flipY ? Math.max(0.02, Math.abs(Math.cos((flipDeg * Math.PI) / 180))) : 1,
  };
}

// 受力过冲阶跃（默认单次利落过冲；对 zeta >= 1 临界/过阻尼与 omega <= 0 做安全防护）
export function dampedStep(dt, { zeta = 0.55, omega = 9.5 } = {}) {
  __motionTelemetry.record('dampedStep');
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
  __motionTelemetry.record('sway');
  return dt > 0 && dt < span ? Math.sin(dt * 2 * Math.PI * hz) * Math.exp(-dt * decay) : 0;
}

// 瞬态受压与指数回弹
export function press(dt, { rise = 0.05, tau = 0.11, span = 0.55 } = {}) {
  __motionTelemetry.record('press');
  return dt > 0 && dt < span ? Math.sin(Math.min(1, dt / rise) * Math.PI / 2) * Math.exp(-dt / tau) : 0;
}

// 重物撞击震动
export function shake(dt, { hz = 9, decay = 11, span = 0.36 } = {}) {
  __motionTelemetry.record('shake');
  return dt > 0 && dt < span ? Math.sin(dt * 2 * Math.PI * hz) * Math.exp(-dt * decay) : 0;
}

// 多事件滞后响应叠加（支持 maxAbs 幅度上限保护）
export function respond(t, events, fn, { lag = LAG.near, maxAbs = null } = {}) {
  __motionTelemetry.record('respond');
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
  __motionTelemetry.record('actionEnvelope');
  const ant = seg(t, start - anticipation, start) * (1 - seg(t, start, start + 0.06));
  return squash * ant - stretch * bump(t, start, release) + settle * bump(t, start + release, release);
}

// 重力落体（可见下落 >=0.3s，触地 9% 压扁、-2.5% 回弹、3 帧滞后底座受压）
export function drop(t, t0, t1, height) {
  __motionTelemetry.record('drop');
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

// 排时间表与死空档扫描器：自动词前起势、交叠收尾，并返回所有 > maxGap 秒的未覆盖死窗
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

// 2D/3D 贝塞尔弧线路径（迪士尼第 7 原则：弧线运动，消除直线折返机械感）
export function cubicPath(controlPoints) {
  if (!Array.isArray(controlPoints) || controlPoints.length !== 4) {
    throw new TypeError('cubicPath requires 4 control points ([x,y] or [x,y,z])');
  }
  const dim = controlPoints[0].length;
  return (uRaw) => {
    const u = clamp01(uRaw), q = 1 - u;
    const out = new Array(dim);
    for (let i = 0; i < dim; i++) {
      out[i] = q ** 3 * controlPoints[0][i]
        + 3 * q ** 2 * u * controlPoints[1][i]
        + 3 * q * u ** 2 * controlPoints[2][i]
        + u ** 3 * controlPoints[3][i];
    }
    return out;
  };
}

// Catmull-Rom 连续样条路径（多路径点共享切线，经过中间点不自动归零刹停）
export function splinePath(points, { tension = 0 } = {}) {
  if (!Array.isArray(points) || points.length < 2) {
    throw new TypeError('splinePath requires >= 2 waypoints');
  }
  const dim = points[0].length;
  const n = points.length;
  const tangents = points.map((_, i) => {
    const pPrev = points[Math.max(0, i - 1)];
    const pNext = points[Math.min(n - 1, i + 1)];
    const factor = (1 - tension) * (i === 0 || i === n - 1 ? 1 : 0.5);
    return pPrev.map((v, j) => (pNext[j] - v) * factor);
  });
  return (uRaw) => {
    const u = clamp01(uRaw) * (n - 1);
    const idx = Math.min(n - 2, Math.floor(u));
    const s = u - idx;
    const out = new Array(dim);
    for (let j = 0; j < dim; j++) {
      out[j] = (2 * s ** 3 - 3 * s ** 2 + 1) * points[idx][j]
        + (s ** 3 - 2 * s ** 2 + s) * tangents[idx][j]
        + (-2 * s ** 3 + 3 * s ** 2) * points[idx + 1][j]
        + (s ** 3 - s ** 2) * tangents[idx + 1][j];
    }
    return out;
  };
}

// 屏幕弧长重排映射（防止大幅变焦/透视导致前半段挤死或后半段失衡）
export function createScreenArcMap({ steps = 128, sample }) {
  const cum = [0];
  let prev = sample(0);
  for (let i = 1; i <= steps; i++) {
    const cur = sample(i / steps);
    const dist = Math.hypot((cur.x ?? cur[0] ?? 0) - (prev.x ?? prev[0] ?? 0), (cur.y ?? cur[1] ?? 0) - (prev.y ?? prev[1] ?? 0));
    cum.push(cum[i - 1] + dist);
    prev = cur;
  }
  const total = cum[steps];
  return {
    total,
    at(sRaw) {
      const s = clamp01(sRaw);
      if (!(total > 1e-6)) return s;
      const target = s * total;
      let lo = 0, hi = steps;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cum[mid] < target) lo = mid + 1;
        else hi = mid;
      }
      const i = Math.max(1, lo);
      const segLen = cum[i] - cum[i - 1];
      const frac = segLen > 1e-9 ? (target - cum[i - 1]) / segLen : 0;
      return (i - 1 + frac) / steps;
    },
  };
}

// 屏幕锚点反算相机公式（先求主体最终变换，再反算相机，防相互抵消）
export function solveFollowCamera({ wx, wy, screenX = 960, screenY = 540, zoom = 1, rot = 0, W = 1920, H = 1080 }) {
  __motionTelemetry.record('solveFollowCamera');
  const c = Math.cos(rot), s = Math.sin(rot);
  const dx = (screenX - W / 2) / zoom;
  const dy = (screenY - H / 2) / zoom;
  return {
    x: wx - (dx * c + dy * s),
    y: wy - (-dx * s + dy * c),
    zoom,
    rot,
  };
}

// 相机无缝交接（从跟拍平滑转入全景或目标构图，不在接点停稳重启）
export function handoffCamera({ followAt, destination, start, end, easeFn = ease.camera }) {
  __motionTelemetry.record('handoffCamera');
  const destAt = typeof destination === 'function' ? destination : () => destination;
  return (t) => {
    if (t <= start) return followAt(t);
    if (t >= end) return destAt(t);
    const u = seg(t, start, end, easeFn);
    const a = followAt(t);
    const b = destAt(t);
    return {
      x: lerp(a.x, b.x, u),
      y: lerp(a.y, b.y, u),
      zoom: lerpLog(a.zoom ?? 1, b.zoom ?? 1, u),
      rot: lerp(a.rot ?? 0, b.rot ?? 0, u),
    };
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

// 声明式相机轨道封装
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
