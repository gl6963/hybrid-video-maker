// tactile-kit.js (V2.0) — 高密度实体触感材质与可选反应式情绪挂件库 (100% 纯时间确定性)
// 解决“程序几何冰冷僵硬感”：提供暖宣纸/牛皮纸纤维纹、锯齿撕纸边、斜贴半透明胶带角、
// 做旧红印章砸落、红绳吊牌、复古机械三表盘仪表，以及可选 createReactiveBadge() 情绪代理。

import { seededRng, microTilt, dampedStep, shake, sway } from './motion-kit.js';

// 1. 预烘焙可平铺实体纸纹（宣纸 / 牛皮纸 / 深炭磨砂纸），100% 确定性种子，零运行时卡顿
const paperCache = new Map();
export function getPaperPattern(ctx, {
  baseColor = '#F4EFE6',
  grainAlpha = 0.045,
  fiberCount = 120,
  size = 256,
  seed = 101,
} = {}) {
  const key = `${baseColor}|${grainAlpha}|${fiberCount}|${size}|${seed}`;
  if (paperCache.has(key)) return paperCache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = baseColor;
  g.fillRect(0, 0, size, size);

  const rng = seededRng(seed);
  // 细微纸面颗粒
  for (let i = 0; i < size * 18; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const dark = rng() > 0.45;
    g.fillStyle = dark ? `rgba(28,24,18,${(grainAlpha * rng()).toFixed(4)})` : `rgba(255,252,245,${(grainAlpha * 1.1 * rng()).toFixed(4)})`;
    g.fillRect(x, y, 1.4, 1.4);
  }
  // 极细植物纸纤维
  g.lineWidth = 0.7;
  for (let i = 0; i < fiberCount; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 6 + rng() * 14;
    const ang = rng() * Math.PI * 2;
    g.strokeStyle = `rgba(92,76,56,${(grainAlpha * 0.7).toFixed(4)})`;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(ang + 0.3) * len * 0.5, y + Math.sin(ang + 0.3) * len * 0.5, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    g.stroke();
  }
  const pat = ctx.createPattern(c, 'repeat');
  paperCache.set(key, pat);
  return pat;
}

// 2. 锯齿撕纸边实体纸条/卡片（支持手工微倾角 + 实体投影）
export function drawTornPaperRect(ctx, {
  x = 0, y = 0, w = 420, h = 110,
  fill = '#FCF9F2',
  stroke = 'rgba(23,22,20,0.22)',
  rotDeg = 0,
  teethLeft = true,
  teethRight = true,
  toothSize = 8,
  shadow = true,
  seed = 17,
} = {}) {
  const rng = seededRng(seed);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((rotDeg * Math.PI) / 180);

  const hw = w / 2, hh = h / 2;
  ctx.beginPath();
  ctx.moveTo(-hw, -hh);
  ctx.lineTo(hw, -hh);

  if (teethRight) {
    const steps = Math.max(4, Math.round(h / toothSize));
    for (let i = 1; i <= steps; i++) {
      const py = -hh + (h * i) / steps;
      const px = hw + (i % 2 === 1 ? -(2.5 + rng() * 3.5) : (1.5 + rng() * 2.5));
      ctx.lineTo(px, py);
    }
  } else {
    ctx.lineTo(hw, hh);
  }

  ctx.lineTo(-hw, hh);

  if (teethLeft) {
    const steps = Math.max(4, Math.round(h / toothSize));
    for (let i = steps - 1; i >= 0; i--) {
      const py = -hh + (h * i) / steps;
      const px = -hw + (i % 2 === 1 ? (2.5 + rng() * 3.5) : -(1.5 + rng() * 2.5));
      ctx.lineTo(px, py);
    }
  } else {
    ctx.lineTo(-hw, -hh);
  }
  ctx.closePath();

  if (shadow) {
    ctx.shadowColor = 'rgba(20,16,12,0.16)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetX = 4;
    ctx.shadowOffsetY = 9;
  }
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.restore();
}

// 3. 半透明斜贴胶带角（用于真网页截图、证据窗、封条）
export function drawMaskingTape(ctx, {
  x = 0, y = 0, w = 96, h = 28,
  rotDeg = -28,
  color = 'rgba(235,216,168,0.74)',
  border = 'rgba(182,158,108,0.42)',
} = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((rotDeg * Math.PI) / 180);
  ctx.fillStyle = color;
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-w / 2, -h / 2);
  ctx.lineTo(w / 2, -h / 2 + 1);
  ctx.lineTo(w / 2 - 4, 0);
  ctx.lineTo(w / 2, h / 2);
  ctx.lineTo(-w / 2, h / 2 - 1);
  ctx.lineTo(-w / 2 + 4, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// 4. 做旧红印章砸落（自动包含 0.14s 悬停砸击过冲 + 印泥飞白肌理 + 微震）
export function drawInkStamp(ctx, {
  t = 0,
  hitAt = 0,
  x = 0, y = 0,
  text = '已验证',
  subText = '',
  color = '#D62828',
  rotDeg = -11,
  w = 210, h = 76,
  seed = 77,
} = {}) {
  const dt = t - hitAt;
  if (dt < -0.14) return { hit: false, shakeAmp: 0 };
  const pre = dt < 0 ? 1 + (-dt / 0.14) * 0.95 : 1 + (1 - dampedStep(dt, { zeta: 0.48, omega: 18 })) * 0.25;
  const alpha = dt < 0 ? Math.max(0.15, 1 + dt / 0.14) : 0.92;
  const shk = dt >= 0 ? shake(dt, { hz: 14, decay: 14, span: 0.28 }) : 0;

  ctx.save();
  ctx.translate(x + shk * 6, y + shk * 4);
  ctx.rotate(((rotDeg + shk * 2.2) * Math.PI) / 180);
  ctx.scale(pre, pre);
  ctx.globalAlpha = alpha;

  // 双框印章
  ctx.strokeStyle = color;
  ctx.lineWidth = 4.2;
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.lineWidth = 1.6;
  ctx.strokeRect(-w / 2 + 6, -h / 2 + 6, w - 12, h - 12);

  // 主字与副标拉开间距，确保 --text-check 零叠字且缩镜下仍 >=22px
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${subText ? 30 : 34}px 'Source Han Serif SC', 'IBM Plex Sans SC', serif`;
  ctx.fillText(text, 0, subText ? -18 : 1);
  if (subText) {
    ctx.font = `700 24px 'JetBrains Mono', 'IBM Plex Sans SC', monospace`;
    ctx.fillText(subText, 0, 20);
  }

  // 做旧飞白斑点（确定性种子）
  const rng = seededRng(seed);
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 28; i++) {
    ctx.fillStyle = `rgba(0,0,0,${(0.12 + rng() * 0.22).toFixed(2)})`;
    ctx.fillRect(-w / 2 + rng() * w, -h / 2 + rng() * h, 2 + rng() * 6, 1.5 + rng() * 3);
  }
  ctx.restore();
  return { hit: dt >= 0, shakeAmp: shk };
}

// 5. 红绳牛皮纸吊牌（支持受风/碰触物理余摆 sway）
export function drawKraftTag(ctx, {
  t = 0,
  hitAt = 0,
  x = 0, y = 0,
  w = 180, h = 104,
  title = 'TAG',
  price = '',
  rotDeg = 0,
  stringLen = 34,
  seed = 33,
} = {}) {
  const swing = hitAt != null ? sway(t - hitAt, { hz: 1.6, decay: 2.8, span: 1.6 }) * 9 : 0;
  const totalRot = rotDeg + swing;
  ctx.save();
  ctx.translate(x, y - h / 2 - stringLen);
  ctx.rotate((totalRot * Math.PI) / 180);

  // 红挂绳
  ctx.strokeStyle = '#C9302C';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, stringLen + 14);
  ctx.stroke();

  // 牛皮纸体（顶部切角）
  const topY = stringLen;
  const hw = w / 2, cut = 18;
  ctx.shadowColor = 'rgba(20,16,12,0.18)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#D9B98B';
  ctx.strokeStyle = '#8C6A3D';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-hw + cut, topY);
  ctx.lineTo(hw - cut, topY);
  ctx.lineTo(hw, topY + cut);
  ctx.lineTo(hw, topY + h);
  ctx.lineTo(-hw, topY + h);
  ctx.lineTo(-hw, topY + cut);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.stroke();

  // 穿绳圆孔金属圈
  ctx.fillStyle = '#F4EFE6';
  ctx.beginPath();
  ctx.arc(0, topY + 14, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#7A5930';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.fillStyle = '#1E1A15';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 30px 'IBM Plex Sans SC', sans-serif`;
  ctx.fillText(title, 0, topY + (price ? 48 : 62));
  if (price) {
    ctx.fillStyle = '#B8251E';
    ctx.font = `700 26px 'JetBrains Mono', monospace`;
    ctx.fillText(price, 0, topY + 86);
  }
  ctx.restore();
}

// 6. 复古机械仪表盘（带可动指针与状态指示灯，替代冰冷纯色数字卡片）
export function drawRetroGaugePanel(ctx, {
  x = 0, y = 0, w = 360, h = 160,
  rotDeg = 0,
  needleValues = [0.25, 0.72, 0.48], // 0..1
  labels = ['DNS', 'RTT', 'TLS'],
  activeColor = '#DF3821',
} = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((rotDeg * Math.PI) / 180);

  // 奶油红白机身
  ctx.shadowColor = 'rgba(18,16,14,0.22)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = '#EFE9DC';
  ctx.strokeStyle = '#23201C';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 18);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.stroke();

  // 顶部信号红装饰带
  ctx.fillStyle = activeColor;
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 3, -h / 2 + 3, w - 6, 22, [15, 15, 0, 0]);
  ctx.fill();

  const count = Math.min(3, needleValues.length);
  const gap = w / (count + 0.4);
  for (let i = 0; i < count; i++) {
    const gx = -((count - 1) * gap) / 2 + i * gap;
    const gy = 16;
    const r = Math.min(44, gap * 0.42);
    // 表盘凹槽
    ctx.fillStyle = '#FFFDF7';
    ctx.strokeStyle = '#23201C';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 警戒红弧
    ctx.strokeStyle = activeColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(gx, gy, r - 8, -Math.PI * 0.25, Math.PI * 0.12);
    ctx.stroke();

    // 机械指针
    const val = Math.max(0, Math.min(1, needleValues[i] ?? 0));
    const ang = -Math.PI * 0.85 + val * Math.PI * 0.95;
    ctx.strokeStyle = '#171614';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + Math.cos(ang) * (r - 10), gy + Math.sin(ang) * (r - 10));
    ctx.stroke();
    ctx.fillStyle = activeColor;
    ctx.beginPath();
    ctx.arc(gx, gy, 5, 0, Math.PI * 2);
    ctx.fill();

    // 表盘底标（>=22px）
    ctx.fillStyle = '#171614';
    ctx.textAlign = 'center';
    ctx.font = `700 22px 'JetBrains Mono', monospace`;
    ctx.fillText(labels[i] || '', gx, gy + r + 20);
  }
  ctx.restore();
}

// 7. 可选「常驻反应式情绪挂件（Reactive IP Badge）」
// 支持四态：'calm'（绿灯淡定）| 'alert'（黄灯警惕）| 'sweat'（红/黄灯 + 飙两滴蓝冷汗）| 'triumph'（绿灯亮星光）
export function drawReactiveBadge(ctx, {
  t = 0,
  x = 180,
  y = 920,
  scale = 1,
  mood = 'calm',
  name = 'CLIENT',
  avatarImg = null,
} = {}) {
  const ledMap = { calm: '#16A34A', alert: '#EAB308', sweat: '#EAB308', triumph: '#16A34A' };
  const led = ledMap[mood] || '#16A34A';
  const tilt = mood === 'sweat' ? Math.sin(t * 16) * 1.8 : 0;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((tilt * Math.PI) / 180);
  ctx.scale(scale, scale);

  // 工牌底卡
  ctx.shadowColor = 'rgba(18,16,14,0.22)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#FCF9F2';
  ctx.strokeStyle = '#171614';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-96, -54, 192, 108, 16);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.stroke();

  // 左侧头像或极简表情徽章
  ctx.save();
  ctx.beginPath();
  ctx.arc(-48, 0, 32, 0, Math.PI * 2);
  ctx.clip();
  if (avatarImg && avatarImg.complete) {
    ctx.drawImage(avatarImg, -80, -32, 64, 64);
  } else {
    ctx.fillStyle = mood === 'sweat' ? '#FFE8CC' : '#E9E2D2';
    ctx.fillRect(-80, -32, 64, 64);
    ctx.fillStyle = '#171614';
    // 表情眼睛
    if (mood === 'triumph') {
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = '#171614';
      ctx.beginPath();
      ctx.arc(-58, -4, 6, Math.PI, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-38, -4, 6, Math.PI, 0);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(-58, -4, 4.2, 0, Math.PI * 2);
      ctx.arc(-38, -4, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // 表情嘴
    ctx.strokeStyle = '#171614';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    if (mood === 'sweat' || mood === 'alert') {
      ctx.moveTo(-58, 14); ctx.quadraticCurveTo(-48, 8, -38, 14);
    } else {
      ctx.moveTo(-58, 10); ctx.quadraticCurveTo(-48, 18, -38, 10);
    }
    ctx.stroke();
  }
  ctx.restore();

  // 状态灯 + 名称（>=24px，确保手机端清晰可读）
  ctx.fillStyle = led;
  ctx.beginPath();
  ctx.arc(8, -18, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#171614';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 24px 'JetBrains Mono', 'IBM Plex Sans SC', monospace`;
  ctx.fillText(name, 24, -18);
  ctx.fillStyle = '#57534E';
  ctx.font = `600 24px 'IBM Plex Sans SC', sans-serif`;
  const tag = mood === 'sweat' ? '承压中' : mood === 'alert' ? '警觉' : mood === 'triumph' ? '已通关' : '在线';
  ctx.fillText(tag, 4, 22);

  // 紧张模式飙两滴蓝冷汗
  if (mood === 'sweat') {
    const dropOff = (t * 48) % 24;
    for (let i = 0; i < 2; i++) {
      const dx = 82 + i * 16;
      const dy = -48 + ((dropOff + i * 11) % 24);
      ctx.fillStyle = '#3B82F6';
      ctx.beginPath();
      ctx.moveTo(dx, dy - 10);
      ctx.quadraticCurveTo(dx + 7, dy + 4, dx, dy + 8);
      ctx.quadraticCurveTo(dx - 7, dy + 4, dx, dy - 10);
      ctx.fill();
    }
  }
  ctx.restore();
}

export { microTilt };
