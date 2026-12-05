#!/usr/bin/env node
// Level-1 Automated Engineering Unit Tests for hybrid-video-maker
// Run: node tests/level1-engineering.test.mjs

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SKILL_DIR = path.join(REPO_ROOT, 'skills', 'hybrid-code-video');
const LEDGER = path.join(SKILL_DIR, 'scripts', 'ledger.mjs');
const AUDIT = path.join(SKILL_DIR, 'scripts', 'audit-storyboard.mjs');
const REPAIR = path.join(SKILL_DIR, 'scripts', 'build_repair_ticket.mjs');
const MOTION_URL = pathToFileURL(path.join(SKILL_DIR, 'assets', 'starter', 'motion-kit.js')).href;
const STAGE_URL = pathToFileURL(path.join(SKILL_DIR, 'assets', 'starter', 'hybrid-stage.js')).href;

const motion = await import(MOTION_URL);
const stageMod = await import(STAGE_URL);

const sha16 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0, 16);
const runNode = (script, args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', windowsHide: true });

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}\n         ${err.message}`);
    failed++;
  }
}

console.log('=== Hybrid Video Maker · Level-1 Engineering Unit Tests ===\n');

console.log('[Suite A] ledger.mjs cascading hash invalidation & QA trust chain');
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hcv-l1-'));
try {
  const proj = path.join(tmpRoot, 'proj');
  const initRes = runNode(LEDGER, ['init', proj, '--mode', 'pure']);
  assert.equal(initRes.status, 0, initRes.stderr);

  const designPath = path.join(proj, '00_control', 'DESIGN.md');
  const voicePath = path.join(proj, '01_input', 'voice.wav');
  const wordsPath = path.join(proj, '01_input', 'words.json');
  const sbPath = path.join(proj, '02_design', 'storyboard.md');
  const propsPath = path.join(proj, 'shared', 'props.js');

  const validStoryboard = `# 全片空间镜头表
| 段落 | 空间策略 |
| seg_01 | 2.5D |
| seg_02 | Three.js |

## seg_01
- 本段看点：钥匙插入机械锁触发锁舌开启
- 失败判据：若只显示卡片无锁舌位移则判定失败

| 节拍 | 口播 | ①疑问 | ②器物 | ③因果 | ④卡点 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| B1 | 发出请求 | 令牌怎么验 | [母题:机械锁] SVG | 钥匙推入 → 锁舌弹开 | @令牌 推镜 |

## seg_02
- 本段看点：数据管道分流进入处理核心
- 失败判据：若管线无颗粒流向则判定失败

| 节拍 | 口播 | ①疑问 | ②器物 | ③因果 | ④卡点 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| B1 | 路由转发 | 数据去哪了 | [母题:分流阀] Three.js | 阀门旋转 → 颗粒转向 | @路由 侧移 |
`;

  fs.writeFileSync(designPath, '# DESIGN v1\n', 'utf8');
  fs.writeFileSync(voicePath, Buffer.from('FAKE_WAV_V1'));
  fs.writeFileSync(wordsPath, JSON.stringify({
    words: [
      { word: '令牌', start: 0.2, end: 0.6 },
      { word: '路由', start: 1.2, end: 1.6 },
    ],
    segments: [{ text: '令牌路由' }],
  }), 'utf8');
  fs.writeFileSync(sbPath, validStoryboard, 'utf8');
  fs.writeFileSync(propsPath, 'export const PROPS_VER = 1;\n', 'utf8');

  const setupSeg = (segId, htmlText, mp4Bytes) => {
    const dir = path.join(proj, 'segments', segId);
    fs.mkdirSync(path.join(dir, 'qa'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), htmlText, 'utf8');
    fs.writeFileSync(path.join(dir, 'out.mp4'), Buffer.from(mp4Bytes));
    const entryHash = sha16(path.join(dir, 'index.html'));
    const videoHash = sha16(path.join(dir, 'out.mp4'));
    const detPath = path.join(dir, 'qa', 'determinism.json');
    const stPath = path.join(dir, 'qa', 'stillness.json');
    const techPath = path.join(dir, 'qa', 'tech-qa.json');
    fs.writeFileSync(detPath, JSON.stringify({ entryHash, passed: true, generatedAt: new Date().toISOString() }));
    fs.writeFileSync(stPath, JSON.stringify({ videoHash, status: '通过', measured: { ratio: 0.2, composition: { holdShare: 0.05 }, cuts: [] } }));
    fs.writeFileSync(techPath, JSON.stringify({ videoHash, passed: true, failed: 0, allSpecChecked: true, unchecked: [] }));
    return { dir, detPath, stPath, techPath };
  };

  const s1 = setupSeg('seg_01', '<html>seg01 v1</html>', 'MP4_SEG01_V1');
  const s2 = setupSeg('seg_02', '<html>seg02 v1</html>', 'MP4_SEG02_V1');

  assert.equal(runNode(LEDGER, ['approve', proj, '--target', 'design', '--note', 'ok']).status, 0);
  assert.equal(runNode(LEDGER, ['approve', proj, '--target', 'storyboard', '--note', 'ok']).status, 0);

  test('A1: reject bare string QA pass flags', () => {
    const res = runNode(LEDGER, ['record-qa', proj, '--seg', 'seg_01', '--determinism', 'pass', '--stillness', 'pass', '--tech', 'pass']);
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /信任链校验失败/);
  });

  test('A2: reject QA report with mismatched videoHash', () => {
    const badTech = path.join(s1.dir, 'qa', 'bad-tech.json');
    fs.writeFileSync(badTech, JSON.stringify({ videoHash: 'deadbeef00000000', passed: true, failed: 0 }));
    const res = runNode(LEDGER, ['record-qa', proj, '--seg', 'seg_01', '--determinism', s1.detPath, '--stillness', s1.stPath, '--tech', badTech]);
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /videoHash/);
    fs.unlinkSync(badTech);
  });

  const lockBoth = () => {
    for (const [id, s] of [['seg_01', s1], ['seg_02', s2]]) {
      const rq = runNode(LEDGER, ['record-qa', proj, '--seg', id, '--determinism', s.detPath, '--stillness', s.stPath, '--tech', s.techPath]);
      assert.equal(rq.status, 0, rq.stderr);
      const ap = runNode(LEDGER, ['approve', proj, '--target', id, '--note', 'verified']);
      assert.equal(ap.status, 0, ap.stderr);
    }
  };

  test('A3: accept hash-verified QA reports and pass picture-lock gate', () => {
    lockBoth();
    const gate = runNode(LEDGER, ['check-gate', proj, '--gate', 'picture-lock']);
    assert.equal(gate.status, 0, gate.stderr);
  });

  const readLedger = () => JSON.parse(fs.readFileSync(path.join(proj, '00_control', 'ledger.json'), 'utf8'));

  test('A4: editing seg_01/index.html invalidates only seg_01', () => {
    fs.writeFileSync(path.join(s1.dir, 'index.html'), '<html>seg01 v2 modified</html>', 'utf8');
    runNode(LEDGER, ['sync', proj]);
    const st = readLedger();
    assert.equal(st.segments.seg_01.status, 'stale-qa');
    assert.equal(st.segments.seg_02.status, 'locked');
    assert.notEqual(runNode(LEDGER, ['check-gate', proj, '--gate', 'picture-lock']).status, 0);
    fs.writeFileSync(path.join(s1.dir, 'index.html'), '<html>seg01 v1</html>', 'utf8');
    runNode(LEDGER, ['sync', proj]);
    assert.equal(readLedger().segments.seg_01.status, 'locked');
  });

  test('A5: editing storyboard seg_02 invalidates only seg_02', () => {
    fs.writeFileSync(sbPath, validStoryboard.replace('阀门旋转 → 颗粒转向', '阀门旋转 90° → 颗粒分流'), 'utf8');
    runNode(LEDGER, ['sync', proj]);
    const st = readLedger();
    assert.equal(st.segments.seg_01.status, 'locked');
    assert.equal(st.segments.seg_02.status, 'stale-qa');
    fs.writeFileSync(sbPath, validStoryboard, 'utf8');
    runNode(LEDGER, ['sync', proj]);
    assert.equal(readLedger().segments.seg_02.status, 'locked');
  });

  test('A6: editing words.json cascades stale-qa to all segments', () => {
    fs.writeFileSync(wordsPath, JSON.stringify({
      words: [{ word: '令牌', start: 0.25, end: 0.65 }, { word: '路由', start: 1.25, end: 1.65 }],
      segments: [{ text: '令牌路由' }],
    }), 'utf8');
    runNode(LEDGER, ['sync', proj]);
    const st = readLedger();
    assert.equal(st.segments.seg_01.status, 'stale-qa');
    assert.equal(st.segments.seg_02.status, 'stale-qa');
    fs.writeFileSync(wordsPath, JSON.stringify({
      words: [{ word: '令牌', start: 0.2, end: 0.6 }, { word: '路由', start: 1.2, end: 1.6 }],
      segments: [{ text: '令牌路由' }],
    }), 'utf8');
    runNode(LEDGER, ['sync', proj]);
    assert.equal(readLedger().segments.seg_01.status, 'locked');
  });

  test('A7: editing shared/props.js cascades stale-qa to all segments', () => {
    fs.writeFileSync(propsPath, 'export const PROPS_VER = 2;\n', 'utf8');
    runNode(LEDGER, ['sync', proj]);
    const st = readLedger();
    assert.equal(st.segments.seg_01.status, 'stale-qa');
    assert.equal(st.segments.seg_02.status, 'stale-qa');
  });

  console.log('\n[Suite B] audit-storyboard.mjs dual pass states');

  test('B1: omit --words emits PASS_WITHOUT_ALIGNMENT', () => {
    const res = runNode(AUDIT, ['--storyboard', sbPath]);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /PASS_WITHOUT_ALIGNMENT/);
  });

  test('B2: --require-alignment without --words exits 2', () => {
    const res = runNode(AUDIT, ['--storyboard', sbPath, '--require-alignment']);
    assert.equal(res.status, 2);
  });

  test('B3: valid --words emits full PASS', () => {
    const res = runNode(AUDIT, ['--storyboard', sbPath, '--words', wordsPath]);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /剧本硬门禁 PASS：/);
    assert.doesNotMatch(res.stdout, /PASS_WITHOUT_ALIGNMENT/);
  });
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}

console.log('\n[Suite C] motion-kit.js boundary guards & createCameraRig');

test('C1: drop throws RangeError when t1 <= t0', () => {
  assert.throws(() => motion.drop(1, 2, 2, 100), RangeError);
  assert.throws(() => motion.drop(1, 3, 2, 100), RangeError);
  const mid = motion.drop(1.5, 1, 2, 100);
  assert.ok(Number.isFinite(mid.y) && mid.visible === true);
});

test('C2: bump & dampedStep never return NaN on boundary inputs', () => {
  assert.equal(motion.bump(1, 1, 0), 0);
  assert.equal(motion.bump(1, 1, -2), 0);
  for (const opts of [{ zeta: 0.55 }, { zeta: 1.0 }, { zeta: 1.8 }, { omega: 0 }, { omega: -5 }]) {
    assert.ok(Number.isFinite(motion.dampedStep(0.4, opts)));
  }
});

test('C3: respond clamps with maxAbs and ignores non-arrays', () => {
  const evs = Array.from({ length: 20 }, (_, i) => ({ t: i * 0.01 }));
  assert.equal(motion.respond(1.0, evs, () => 1, { lag: 0 }), 20);
  assert.equal(motion.respond(1.0, evs, () => 1, { lag: 0, maxAbs: 3.5 }), 3.5);
  assert.equal(motion.respond(1.0, evs, () => -1, { lag: 0, maxAbs: 2.2 }), -2.2);
  assert.equal(motion.respond(1.0, null, () => 1), 0);
});

test('C4: createCameraRig sorts keyframes and solves follow screen anchor', () => {
  const rig = motion.createCameraRig([
    { t: 4, follow: { wx: 500, wy: -200, screenX: 600, screenY: 400 }, zoom: 2 },
    { t: 0, x: 0, y: 0, zoom: 1 },
  ]);
  assert.equal(rig.keys[0].t, 0);
  const cam4 = rig.at(4);
  const sx = 960 + (500 - cam4.x) * cam4.zoom;
  const sy = 540 + (-200 - cam4.y) * cam4.zoom;
  assert.ok(Math.abs(sx - 600) < 0.01 && Math.abs(sy - 400) < 0.01);
});

console.log('\n[Suite D] hybrid-stage.js headless primitives');

test('D1: drawSvgPath / sampleSvgPath / pinDomToWorld', () => {
  const mockCanvas = () => ({
    width: 0, height: 0,
    getContext: () => ({
      createRadialGradient: () => ({ addColorStop() {} }),
      fillRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
      beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() {}, drawImage() {},
    }),
  });
  globalThis.window = { innerWidth: 1920, innerHeight: 1080, addEventListener() {} };
  globalThis.location = { search: '' };
  globalThis.document = { createElement: () => mockCanvas() };

  const stageEl = { style: {}, querySelector: (sel) => (sel === '#l1-canvas' ? mockCanvas() : null) };
  const stage = stageMod.createHybridStage({ stageEl });

  let lenCalls = 0;
  const mockPath = {
    style: {},
    getTotalLength: () => { lenCalls++; return 200; },
    getPointAtLength: (d) => ({ x: d, y: 0 }),
  };
  stage.drawSvgPath(mockPath, 0.25);
  stage.drawSvgPath(mockPath, 0.75, { reverse: true });
  assert.equal(lenCalls, 1);
  assert.equal(mockPath.style.strokeDasharray, '200.00');
  assert.equal(mockPath.style.strokeDashoffset, '-50.00');

  const pt = stage.sampleSvgPath(mockPath, 0.5);
  assert.equal(pt.x, 100);
  assert.ok(Math.abs(pt.angleDeg) < 0.01);

  const domEl = { style: {} };
  const pinned = stage.pinDomToWorld(domEl, { x: 100, y: 50, zoom: 2, rot: 0 }, 150, 75, { offsetY: -20, anchor: 'bottom-center' });
  assert.equal(pinned.x, 1060);
  assert.equal(pinned.y, 570);
  assert.equal(domEl.style.left, '1060.00px');
  assert.equal(domEl.style.top, '570.00px');
  assert.equal(domEl.style.transform, 'translate(-50%, -100%)');
});

console.log('\n[Suite E] build_repair_ticket.mjs & ledger auto-ticket + 3-strike circuit breaker');
const tmpE = fs.mkdtempSync(path.join(os.tmpdir(), 'hcv-l1-repair-'));
try {
  const proj = path.join(tmpE, 'proj');
  assert.equal(runNode(LEDGER, ['init', proj, '--mode', 'pure']).status, 0);
  fs.writeFileSync(path.join(proj, '00_control', 'DESIGN.md'), '# DESIGN\n', 'utf8');
  fs.writeFileSync(path.join(proj, '01_input', 'voice.wav'), Buffer.from('WAV'));
  fs.writeFileSync(path.join(proj, '01_input', 'words.json'), JSON.stringify({
    words: [
      { word: '开场', start: 0.5, end: 1.2 },
      { word: '控制单元', start: 12.6, end: 13.8 },
      { word: '发送指令信号', start: 14.0, end: 15.9 },
      { word: '结束', start: 18.0, end: 19.0 },
    ],
  }), 'utf8');
  fs.writeFileSync(path.join(proj, '02_design', 'storyboard.md'), `# 全片空间镜头表
| 段落 | 空间策略 |
| seg_01 | 2.5D |

## seg_01
- 本段看点：CPU 控制单元向算术模块发出指令脉冲
- 失败判据：若只见粒子闪烁不见信号穿过总线即判失败

| 节拍 | 口播 | ①疑问 | ②器物 | ③因果 | ④卡点 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| B1 | 控制单元发送指令信号 | 信号怎么传 | [母题:CPU控制单元] SVG | 脉冲激发 → 总线逐节点点亮 | @控制单元 推近 |
`, 'utf8');

  const segDir = path.join(proj, 'segments', 'seg_01');
  fs.mkdirSync(path.join(segDir, 'qa'), { recursive: true });
  fs.writeFileSync(path.join(segDir, 'index.html'), '<html>cpu</html>', 'utf8');
  fs.writeFileSync(path.join(segDir, 'out.mp4'), Buffer.from('STUB_MP4'));
  const entryHash = sha16(path.join(segDir, 'index.html'));
  const videoHash = sha16(path.join(segDir, 'out.mp4'));
  const detPath = path.join(segDir, 'qa', 'determinism.json');
  const stFailPath = path.join(segDir, 'qa', 'stillness.json');
  const techPassPath = path.join(segDir, 'qa', 'tech-qa.json');
  fs.writeFileSync(detPath, JSON.stringify({ entryHash, passed: true }));
  fs.writeFileSync(techPassPath, JSON.stringify({ videoHash, passed: true, failed: 0, checks: [] }));
  fs.writeFileSync(stFailPath, JSON.stringify({
    videoHash,
    duration: 20.0,
    status: '未通过',
    reasons: ['12.5–16.2 秒构图 3.7 秒没变'],
    measured: {
      stillRuns: [],
      composition: { holdShare: 0.2, holds: [{ start: 12.5, end: 16.2, duration: 3.7 }] },
      cuts: [{ t: 7.4, kept: 0.12, registered: false }],
    },
  }));

  test('E1: ledger record-qa failure auto-generates surgical repair_ticket with spoken words, storyboard beat & preserve windows', () => {
    const r1 = runNode(LEDGER, ['record-qa', proj, '--seg', 'seg_01', '--determinism', detPath, '--stillness', stFailPath, '--tech', techPassPath, '--no-frames']);
    assert.equal(r1.status, 2);
    const ticketJson = JSON.parse(fs.readFileSync(path.join(segDir, 'qa', 'repair_ticket.json'), 'utf8'));
    const ticketMd = fs.readFileSync(path.join(segDir, 'qa', 'repair_ticket.md'), 'utf8');
    assert.equal(ticketJson.status, 'REPAIR_REQUIRED');
    assert.equal(ticketJson.attempt, 1);
    assert.equal(ticketJson.circuitBreakerTripped, false);
    const compIssue = ticketJson.issues.find((i) => i.source === 'stillness:composition');
    assert.ok(compIssue, 'missing composition issue');
    assert.match(compIssue.spoken, /控制单元/);
    assert.equal(compIssue.matchedBeats[0]?.beatId, 'B1');
    assert.ok(ticketJson.preserveWindows.length >= 2, 'should compute non-failing preserve windows');
    assert.match(ticketMd, /Preserve List/);
    assert.match(ticketMd, /CPU 控制单元向算术模块发出指令脉冲/);
  });

  test('E2: 3 consecutive QA failures trip CIRCUIT_BREAKER_TRIPPED (exit code 3)', () => {
    const r2 = runNode(LEDGER, ['record-qa', proj, '--seg', 'seg_01', '--determinism', detPath, '--stillness', stFailPath, '--tech', techPassPath, '--no-frames']);
    assert.equal(r2.status, 2);
    const r3 = runNode(LEDGER, ['record-qa', proj, '--seg', 'seg_01', '--determinism', detPath, '--stillness', stFailPath, '--tech', techPassPath, '--no-frames']);
    assert.equal(r3.status, 3);
    const ticketJson = JSON.parse(fs.readFileSync(path.join(segDir, 'qa', 'repair_ticket.json'), 'utf8'));
    assert.equal(ticketJson.attempt, 3);
    assert.equal(ticketJson.circuitBreakerTripped, true);
    assert.equal(ticketJson.status, 'CIRCUIT_BREAKER_TRIPPED');
  });

  test('E3: standalone build_repair_ticket emits NO_ISSUES when all QA reports pass', () => {
    const stPassPath = path.join(segDir, 'qa', 'stillness-pass.json');
    fs.writeFileSync(stPassPath, JSON.stringify({ videoHash, duration: 20.0, status: '通过', measured: { stillRuns: [], composition: { holds: [] }, cuts: [] } }));
    const res = runNode(REPAIR, ['--project', proj, '--seg', 'seg_01', '--stillness', stPassPath, '--tech', techPassPath, '--determinism', detPath, '--no-frames']);
    assert.equal(res.status, 0, res.stderr);
    const tj = JSON.parse(fs.readFileSync(path.join(segDir, 'qa', 'repair_ticket.json'), 'utf8'));
    assert.equal(tj.status, 'NO_ISSUES');
    assert.equal(tj.issues.length, 0);
  });
} finally {
  fs.rmSync(tmpE, { recursive: true, force: true });
}

// ───────────────────────────── Suite F: V2.0 Engine & Governance ─────────────────────────────
console.log('\n[Suite F] V2.0 GSAP 3.15 determinism, motion primitives, 3-state honest ledger & BGM prompt');

const GSAP_DIR = path.join(SKILL_DIR, 'assets', 'starter', 'gsap-director.js');
const BGM_GEN = path.join(SKILL_DIR, 'scripts', 'gen_bgm_prompt.mjs');

const gsapMod = await import(pathToFileURL(GSAP_DIR).href);

test('F1: vendored GSAP 3.15.1 + gsap-director seek(t) is 100% deterministic across random jumps', () => {
  const dir = gsapMod.createGsapDirector({
    duration: 5.0,
    initialState: { x: -500, scale: 0.5 },
  });
  dir.burst(dir.state, { x: -500, scale: 0.5 }, { x: 0, scale: 1.0 }, 0.2, { dur: 0.36, ease: 'tv.burst', actor: 'card' });
  const a1 = { ...dir.seek(0.38) };
  dir.seek(4.2);
  dir.seek(0.0);
  const a2 = { ...dir.seek(0.38) };
  assert.equal(a1.x, a2.x);
  assert.equal(a1.scale, a2.scale);
  assert.equal(dir.getAuditMeta().actions.length, 1);
});

test('F2: motion-kit V2 primitives (burstHold, microTilt, brakeTilt, staggerWave, morphPose, cubicPath, handoffCamera)', () => {
  assert.equal(motion.burstHold(0.0, 0.2), 0);
  assert.equal(motion.burstHold(1.0, 0.2, { burst: 0.34 }), 1);
  assert.equal(motion.microTilt(0, 42, 4.5), motion.microTilt(0, 42, 4.5));
  assert.ok(Math.abs(motion.microTilt(0, 42, 4.5)) <= 4.5);
  assert.equal(motion.brakeTilt(-0.1), 0);
  const sw = motion.staggerWave(1.0, 3, 12, { t0: 0.5, step: 0.05, dur: 0.3, pattern: 'diagonal', cols: 4 });
  assert.equal(sw.started, true);
  assert.equal(sw.done, true);
  const mp = motion.morphPose(0.5, 0, 1, { x: 0 }, { x: 100 }, { flipY: true });
  assert.ok(mp.p > 0.5 && mp.showingBack === true);
  assert.equal(motion.morphPose(1, 0, 1, { x: 0 }, { x: 100 }).x, 100);
  const arc = motion.cubicPath([[0, 0], [50, -100], [150, -100], [200, 0]]);
  assert.equal(arc(0)[0], 0);
  assert.equal(arc(1)[0], 200);
  const ho = motion.handoffCamera({
    followAt: () => ({ x: 0, y: 0, zoom: 1, rot: 0 }),
    destination: { x: 100, y: 0, zoom: 2, rot: 0 },
    start: 1, end: 2,
  });
  assert.equal(ho(1).x, 0);
  assert.equal(ho(2).zoom, 2);
});

const tmpF = fs.mkdtempSync(path.join(os.tmpdir(), 'hvm-test-f-'));
try {
  const proj = path.join(tmpF, 'v2_proj');
  runNode(LEDGER, ['init', proj, '--mode', 'pure']);
  fs.writeFileSync(path.join(proj, '00_control', 'DESIGN.md'), '# DESIGN V2\n', 'utf8');
  fs.writeFileSync(path.join(proj, '01_input', 'voice.wav'), Buffer.from('WAV_V2'));
  fs.writeFileSync(path.join(proj, '01_input', 'words.json'), JSON.stringify({
    words: [
      { word: 'DNS', start: 0.2, end: 0.6 },
      { word: '解析', start: 0.6, end: 1.0 },
      { word: '门牌号', start: 2.2, end: 2.8 },
    ],
  }), 'utf8');
  fs.writeFileSync(path.join(proj, '02_design', 'storyboard.md'), `# 全片空间镜头表
| 段 | 策略 |
| seg_01 | 连续大画布 |

## 全片世界坐标总图 (World Map)
- seg_01: (0,0)

## seg_01｜DNS
- **制作路线**：\`MG\` · **风险分级**：\`new_type\`
- **本段看点**：封条擦写变形为 DNS 门牌吊牌
- **失败判据**：若无变形过程直接换字即判失败

| 节拍 | 口播 | ①疑问 | ②器物 | ③因果 | ④卡点 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| B1 | DNS 解析门牌号 | 怎么找 | [母题:吊牌] [变形:封条变吊牌] GSAP + Canvas | 封条擦写 → 翻面变门牌 | @DNS @门牌号 |
`, 'utf8');

  test('F3: audit-storyboard V2 validates 4-pool/morph tags and rejects AIGC spoofing empirical evidence', () => {
    const ok = runNode(AUDIT, ['--storyboard', path.join(proj, '02_design', 'storyboard.md'), '--words', path.join(proj, '01_input', 'words.json'), '--require-alignment']);
    assert.equal(ok.status, 0, ok.stderr);
    const badSb = path.join(tmpF, 'bad_aigc.md');
    fs.writeFileSync(badSb, fs.readFileSync(path.join(proj, '02_design', 'storyboard.md'), 'utf8').replace('[母题:吊牌]', '[AIGC:真实新闻截图]'), 'utf8');
    const bad = runNode(AUDIT, ['--storyboard', badSb, '--words', path.join(proj, '01_input', 'words.json')]);
    assert.equal(bad.status, 2);
  });

  test('F4: ledger V2 enforces 3-state honest verification and blocks agent self-approval', () => {
    const segDir = path.join(proj, 'segments', 'seg_01');
    fs.mkdirSync(segDir, { recursive: true });
    fs.writeFileSync(path.join(segDir, 'index.html'), '<html>v2</html>', 'utf8');
    fs.writeFileSync(path.join(segDir, 'out.mp4'), Buffer.from('MP4_V2'));
    runNode(LEDGER, ['sync', proj]);

    const rev = runNode(LEDGER, ['record-review', proj, '--seg', 'seg_01', '--notes', '接触表已复核']);
    assert.equal(rev.status, 0, rev.stderr);
    const lj = JSON.parse(fs.readFileSync(path.join(proj, '00_control', 'ledger.json'), 'utf8'));
    assert.equal(lj.segments.seg_01.agentReview.continuous1xPlayback, 'not-assessed');
    assert.equal(lj.segments.seg_01.verification.agentReview, 'inspected-stills-only');
    assert.equal(lj.segments.seg_01.verification.humanApproval, 'pending');

    const forged = runNode(LEDGER, ['approve', proj, '--target', 'design', '--actor', 'agent', '--note', 'self-approve']);
    assert.equal(forged.status, 2, 'must reject --actor agent');
  });

  test('F5: gen_bgm_prompt emits bilingual frame-accurate BGM director prompt', () => {
    const r = runNode(BGM_GEN, ['--project', proj, '--bpm', '108']);
    assert.equal(r.status, 0, r.stderr);
    const promptFile = path.join(proj, 'out', 'v2_proj_bgm_prompt.md');
    assert.ok(fs.existsSync(promptFile));
    const txt = fs.readFileSync(promptFile, 'utf8');
    assert.match(txt, /108 BPM/);
    assert.match(txt, /NO vocals/);
  });
} finally {
  fs.rmSync(tmpF, { recursive: true, force: true });
}

// ───────────────────────────── Suite G: V2.1 Express Flow Modes & 3-Tier BGM Prompt Engine ─────────────────────────────
console.log('\n[Suite G] V2.1 express-2 / express-3 flow gates & 3-tier duration-adaptive BGM prompt engine');

const tmpG = fs.mkdtempSync(path.join(os.tmpdir(), 'hvm-test-g-'));
try {
  const proj = path.join(tmpG, 'v21_proj');
  runNode(LEDGER, ['init', proj, '--mode', 'pure', '--flow', 'express-2']);
  fs.writeFileSync(path.join(proj, '00_control', 'DESIGN.md'), '# DESIGN Recipe α\n暖琥珀 精密机械齿轮 珐琅徽章\n', 'utf8');
  fs.writeFileSync(path.join(proj, '01_input', 'voice.wav'), Buffer.from('WAV_V21'));
  fs.writeFileSync(path.join(proj, '01_input', 'words.json'), JSON.stringify({
    words: [
      { word: '齿轮', start: 0.2, end: 0.6 },
      { word: '啮合', start: 1.4, end: 1.9 },
    ],
  }), 'utf8');
  fs.writeFileSync(path.join(proj, '02_design', 'storyboard.md'), `# 全片空间镜头表
## seg_01｜开篇
- 本段看点：齿轮啮合启动
## seg_02｜核心
- 本段看点：双向阀门咬合
## seg_03｜收尾
- 本段看点：全景复盘收束
`, 'utf8');

  const seg1 = path.join(proj, 'segments', 'seg_01');
  fs.mkdirSync(path.join(seg1, 'qa'), { recursive: true });
  fs.writeFileSync(path.join(seg1, 'index.html'), '<html>s1</html>', 'utf8');
  fs.writeFileSync(path.join(seg1, 'out.mp4'), Buffer.from('MP4_S1'));
  const hEntry = sha16(path.join(seg1, 'index.html'));
  const hVid = sha16(path.join(seg1, 'out.mp4'));
  const detP = path.join(seg1, 'qa', 'det.json');
  const stP = path.join(seg1, 'qa', 'st.json');
  const techP = path.join(seg1, 'qa', 'tech.json');
  fs.writeFileSync(detP, JSON.stringify({ entryHash: hEntry, passed: true }));
  fs.writeFileSync(stP, JSON.stringify({ videoHash: hVid, status: '通过', measured: { ratio: 0.15, composition: { holdShare: 0 }, cuts: [] } }));
  fs.writeFileSync(techP, JSON.stringify({ videoHash: hVid, passed: true, failed: 0 }));

  test('G1: express-2 requires Step 2A set-ref + seg_01 technical QA, skips mid-approvals, still enforces final picture-lock', () => {
    // Missing Step 2A refSelection -> must block
    const g0 = runNode(LEDGER, ['check-gate', proj, '--gate', 'batch-parallel']);
    assert.equal(g0.status, 2);
    // Lock Step 2A recipe -> still blocked until seg_01 passes real QA
    runNode(LEDGER, ['set-ref', proj, '--source', 'hybrid', '--ref', 'recipe-alpha', '--genes', 'V1;M3;M2']);
    const g1 = runNode(LEDGER, ['check-gate', proj, '--gate', 'batch-parallel']);
    assert.equal(g1.status, 2);
    // Record real hash-verified QA on seg_01 -> express-2 unlocks batch-parallel without manual design/storyboard/seg_01 pause!
    const qaRes = runNode(LEDGER, ['record-qa', proj, '--seg', 'seg_01', '--determinism', detP, '--stillness', stP, '--tech', techP]);
    assert.equal(qaRes.status, 0, qaRes.stderr);
    const g2 = runNode(LEDGER, ['check-gate', proj, '--gate', 'batch-parallel']);
    assert.equal(g2.status, 0, g2.stderr);
    // Final gate MUST still block without real human picture-lock!
    const gFin = runNode(LEDGER, ['check-gate', proj, '--gate', 'final']);
    assert.equal(gFin.status, 2);
  });

  test('G2: express-3 blocks batch-parallel until human approves seg_01 pilot, then passes', () => {
    const sw = runNode(LEDGER, ['set-flow', proj, '--flow', 'express-3', '--note', '长片留30s首段安全阀']);
    assert.equal(sw.status, 0, sw.stderr);
    const gBlocked = runNode(LEDGER, ['check-gate', proj, '--gate', 'batch-parallel']);
    assert.equal(gBlocked.status, 2);
    const app = runNode(LEDGER, ['approve', proj, '--target', 'seg_01', '--note', '首段30s样片满意，并发后段']);
    assert.equal(app.status, 0, app.stderr);
    const gPass = runNode(LEDGER, ['check-gate', proj, '--gate', 'batch-parallel']);
    assert.equal(gPass.status, 0, gPass.stderr);
  });

  test('G3: gen_bgm_prompt routes Tier A (<=175s), Tier B (3-10m loop), Tier C (>10m 3-act suite) & strips copyright artist refs', () => {
    // Tier A (147s -> exact 2:30 single track) + copyright sanitizer check
    const outA = path.join(proj, 'out', 'tierA.md');
    const rA = runNode(BGM_GEN, ['--project', proj, '--duration', '147', '--style', '像周杰伦原声 暖琥珀齿轮', '--out', outA]);
    assert.equal(rA.status, 0, rA.stderr);
    const txtA = fs.readFileSync(outA, 'utf8');
    assert.match(txtA, /档位 A/);
    assert.match(txtA, /2:30/);
    assert.doesNotMatch(txtA, /周杰伦/);

    // Tier B (420s = 7min -> ~2:00 seamless loop + --bgm-loop)
    const outB = path.join(proj, 'out', 'tierB.md');
    const rB = runNode(BGM_GEN, ['--project', proj, '--duration', '420', '--bpm', '104', '--out', outB]);
    assert.equal(rB.status, 0, rB.stderr);
    const txtB = fs.readFileSync(outB, 'utf8');
    assert.match(txtB, /档位 B/);
    assert.match(txtB, /无缝循环/);
    assert.match(txtB, /--bgm-loop/);

    // Tier C (960s = 16min -> 3-act suite + bgm_chapters.json + --bgm-map)
    const outC = path.join(proj, 'out', 'tierC.md');
    const rC = runNode(BGM_GEN, ['--project', proj, '--duration', '960', '--out', outC]);
    assert.equal(rC.status, 0, rC.stderr);
    const txtC = fs.readFileSync(outC, 'utf8');
    assert.match(txtC, /档位 C/);
    assert.match(txtC, /Loop A/);
    assert.match(txtC, /Loop B/);
    assert.match(txtC, /Loop C/);
    assert.match(txtC, /--bgm-map/);
    const chapFile = path.join(proj, 'out', 'v21_proj_bgm_chapters.json');
    assert.ok(fs.existsSync(chapFile), 'Tier C must emit chapters manifest JSON');
    const chapJson = JSON.parse(fs.readFileSync(chapFile, 'utf8'));
    assert.equal(chapJson.chapters.length, 3);
  });
} finally {
  fs.rmSync(tmpG, { recursive: true, force: true });
}

console.log(`\n=== SUMMARY: ${passed} PASSED, ${failed} FAILED ===`);
process.exit(failed ? 1 : 0);
