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

console.log(`\n=== SUMMARY: ${passed} PASSED, ${failed} FAILED ===`);
process.exit(failed ? 1 : 0);
