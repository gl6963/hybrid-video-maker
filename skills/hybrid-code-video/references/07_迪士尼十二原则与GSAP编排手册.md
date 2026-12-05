# 07｜迪士尼十二原则 × `table-video` 连续 MG × GSAP 3.15 编排手册

> **核心理念**：画面之所以让人觉得“灵活生动”，**绝不是靠粒子和镜头每秒匀速蠕动**，而是靠 **迪士尼十二原则的物理因果** + **极端动静反差（爆发 + 停稳）** + **同物变形与群像编排** + **GSAP 3.15 确定性时间轴**的精准协作。

---

## 一、GSAP 3.15 离线确定性渲染铁律（必读！）

本技能已在 `assets/starter/vendor/gsap/` 离线内置 **GSAP 3.15.1 全家桶**（含 `CustomEase`、`CustomBounce`、`CustomWiggle`、`MorphSVGPlugin`、`DrawSVGPlugin`、`MotionPathPlugin`、`SplitText`），零 CDN 依赖。在 Headless Playwright 逐帧渲染与 `--determinism` 跨序跳帧校验下，必须遵守 3 条铁律：

1. **统一经由 `gsap-director.js` 驱动**：永远使用 `paused: true` 的时间轴，在 `window.render(t)` 里执行 `director.seek(t)`（底层调用 `tl.time(t, true)`，禁用 `suppressEvents: false` 引发的副作用回调）。
2. **严禁累积式副作用回调**：绝不在 `onStart` / `onComplete` / `onUpdate` 中做 `count++`、`arr.push()` 等依赖播放顺序的变更——所有画面元素必须纯粹由 `t` 时刻的声明式 `state` 或 SVG/DOM 属性决定。
3. **同源观测（生产与 QA 共用同一 `stateAt(t)`）**：每一帧绘制完核心主体后，调用 `stage.observeDraw({ id, layer, worldBox, contentVersion, process })` 写入内存 `WeakMap`，再通过 `stage.attachAuditBridge(...)` 暴露给 `audit-process.mjs`。

---

## 二、迪士尼十二原则的 V2.0 代码落点速查表

| # | 迪士尼原则 | `table-video` 实操纪律 | V2.0 代码原语与 GSAP 写法 | 典型反例（严禁） |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **挤压与拉伸**<br>Squash & Stretch | 软性/弹性体压扁回弹（触地压 9%、回弹 -2.5%）；**刚性卡片/纸条绝不做畸形拉伸，改用同节奏位移或倾角回正** | `CustomBounce`（`tv.stamp` + `tv.stamp-squash`）、`motion-kit.drop()`；刚性件用 `brakeTilt(dt, { dir, deg })` | 让带文字的纸条/仪表板拉扁拉长把字压变形 |
| **2** | **预备动作**<br>Anticipation | 发出前先微收、下切前先轻抬、砸印章前悬停微举（`0.10–0.16s`） | `director.anticipateStrike(...)` / `ease: 'tv.anticipate'` / `actionEnvelope(t, start)` | 毫无预兆地突然平移或瞬间闪现 |
| **3** | **舞台布局**<br>Staging | 单主角占画幅 `45%–65%`；**每件事换一次构图**；旧载体降亮、虚化或缩角让位 | `worldMap` 单画布站位 + 景深模糊 / 降亮退让 | 满屏 6 张等大卡片互相抢焦点；原地 `globalAlpha → 0` 清场 |
| **4** | **姿态与直画**<br>Pose-to-Pose vs Straight Ahead | **事件驱动 Pose-to-Pose**：由词点、到达、接触驱动，**静帧只是过程证据，绝不是拿来机械补间的关键帧** | `director.atWord('关键词', { lead: 0.10 })` + `events.json` 驱动主干；物理余波用 `sway/shake` 直算 | 先画 5 张静态页再两两做线性渐变切页 |
| **5** | **跟随与交叠**<br>Follow Through & Overlapping | **附属件滞后 `LAG`**（近 3 帧 `0.05s` / 中 5 帧 `0.083s` / 远 7 帧 `0.117s` @60fps）；**前动作收势未尽时下一动作已起势回接** | GSAP 相对时间轴 `"-=0.14"` / `"<+0.05"` + `director.registerRelay({ lag: LAG.near })` + `respond()` | 所有部件同一帧齐步停稳，再死等 0.5 秒才动下一组（“动-停-动”） |
| **6** | **缓入缓出**<br>Slow In & Slow Out | **按职责选曲线**：推镜、展开、转交、过程、离场、下落各有专用曲线，**禁拿 `smoothstep` 做镜头，禁全程匀速巡航** | 预注册 `'tv.camera'` / `'tv.burst'` / `'tv.reveal'` / `'tv.travel'` / `'tv.process'` / `'tv.leave'` / `'tv.fall'` | 全片统一用 `power1.inOut` 或线性 `lerp` |
| **7** | **弧线运动**<br>Arcs | 物体传递、飞入角标、相机进近走真实弧线并带微滚转 | `director.arcMove(target, pts, t0, { autoRotate: true })`（`MotionPathPlugin`）+ `cubicPath` / `splinePath` | 物体像电梯一样先横着直走再拐直角竖着直走 |
| **8** | **次级动作**<br>Secondary Action | 砸落触发底座晚 3 帧下压、挂牌余摆、周围小件微震、指示灯变色（**必有真实因果，禁无意义常驻微动**） | `press` / `sway` / `shake` / `CustomWiggle('tv.impact')` / `drawReactiveBadge` | 全程飘满无意义光尘来刷低静止率 |
| **9** | **时间与间距**<br>Timing & Spacing | **主动作时长 ≠ 整句配音时长！** 采用标杆级 **Snappy Burst + Clean Hold**：`0.25–0.45s` 高速爆发 + `0.4–1.0s` 干净读字/笑点停稳（读字按每秒 ~5 字计） | `director.burst(..., { dur: 0.34, ease: 'tv.burst' })` + `burstHold()` + `chain(beats)` 查空档 | 把 100px 小位移摊满整句 4 秒慢慢蠕动 |
| **10** | **适度夸张**<br>Exaggeration | **同物变形魔术** + **10–40 对象群体错峰编排**（合围、滚屏、波浪 3D 翻牌、磁吸聚拢） | `director.morphPath`（`MorphSVG`）+ `director.drawStroke`（`DrawSVG`）+ `director.crowdWave`（`stagger`）+ `morphPose({ flipY: true })` | 全片只是镜头平移去“参观固定摆好的盒子” |
| **11** | **立体与空间**<br>Solid Drawing | **先求主体最终变换，再由屏幕锚点反算相机**；支持 2.5D 图层爆炸（实体侧厚 + 随层高变虚实的投影）+ 屏幕弧长速度重排 | `solveFollowCamera` + `handoffCamera` + `createScreenArcMap` + `Three.js` 局部真 3D 道具 | 主体位移与相机位移互相抵消，导致主体在屏幕上原地不动 |
| **12** | **视觉魅力**<br>Appeal | 实体触感材质（暖宣纸/撕纸边/胶带/做旧红印章/牛皮纸吊牌/复古仪表）+ 刻意打破横平竖直的**手工微倾角（`±2°–6°`）** + `60fps` 丝滑过冲 | `tactile-kit.js`（`getPaperPattern` / `drawTornPaperRect` / `drawMaskingTape` / `drawInkStamp` / `drawKraftTag` / `drawRetroGaugePanel`）+ `microTilt()` | 冰冷纯色圆角矩形配 0° 死板水平网格 |

---

## 三、标准统一事件契约（`events.json`）写法示例

每个分段在写代码前，必须从 `storyboard.md` 的四问节拍表导出结构化的 `segments/seg_XX/events.json`，实现**导演意图 → GSAP 编排 → `audit-process.mjs` 过程审计**三方同源：

```json
{
  "schemaVersion": 2,
  "segmentId": "seg_01",
  "route": "mg",
  "novelty": "new_type",
  "duration": 26.2,
  "readingWindows": [[4.2, 5.1], [18.6, 19.6]],
  "events": [
    {
      "id": "e01_seal_drop",
      "time": [0.25, 0.62],
      "wordAnchor": "回车",
      "actor": "browser_bar",
      "kind": "anticipate-strike",
      "processKind": "geometry",
      "cause": "用户敲下回车触发地址解析",
      "stateChange": "地址栏实体纸条从左侧高速冲入并歪身刹停回正"
    },
    {
      "id": "e02_dns_wave_flip",
      "time": [7.1, 8.2],
      "wordAnchor": "DNS",
      "actor": "dns_cards",
      "kind": "crowd-wave",
      "processKind": "morph",
      "cause": "本地缓存未命中，发起多级递归查询",
      "stateChange": "12张白纸查询卡对角波浪3D翻面为牛皮纸IP路由吊牌并聚拢"
    }
  ],
  "relays": [
    {
      "id": "r01_base_press",
      "from": "browser_bar",
      "to": "desk_plate",
      "triggerTime": 0.56,
      "lag": 0.05,
      "kind": "rigid-feedback"
    }
  ]
}
```
