# 分段制作任务书 — `seg_XX`（V2.0）

> **子 Agent 权限铁律**：你担任本期项目的 **`seg_XX` 分段执行工程师**。
> 1. **只读范围**：`00_control/DESIGN.md`、`01_input/`、`02_design/storyboard.md`（仅执行 `## seg_XX` 小节）、`02_design/world_map.json`、`shared/`。
> 2. **唯一允许写入目录**：`segments/seg_XX/`（严禁修改 `00_control/ledger.json`、`shared/` 或其他分段目录；严禁越权代签人类确认）。
> 3. **防死锁红线**：严禁对已渲染 `out.mp4` 运行 `ffmpeg -c:v copy` + `-c:a aac` 重封装！一律先经 `shared/mech-sfx.py` 输出两遍 `-14.0 LUFS` 的 `audio/final.wav`，再经 `runtime/render.mjs --audio` 一次编码成片。

## 1. 本段锁定输入与对标契约
- **项目根目录**：`<PROJECT_ROOT>` · **分段 ID**：`seg_XX` · **制作路线**：`[MG / 混编 / ...]`
- **配音与词级时基**：`segments/seg_XX/audio/voice.wav`（`__.__s`，全片偏移 `__.__s`）· `segments/seg_XX/words.json`
- **上游哈希锚点**：`DESIGN_SHA = ______` · `STORYBOARD_SEG_SHA = ______`
- **锁定对标片与视觉基因**：
  - 动态对标：`[例：opus55-ep10-60s — 借鉴 0.32s爆发+0.6s停稳、3帧LAG、实体触感与微倾角；不借鉴原片配色与题材]`
  - 视觉基因：`① ______` · `② ______` · `③ ______`

## 2. 世界坐标与自净接缝硬约束
- **本段世界中心坐标**：`(wx, wy)` · **入镜首帧（`t = 0.000s`）**：[继承上段末帧世界位置与共享物件]
- **出镜自净（末 `0.45s`）**：通过真实空间移出、同物变形或物理收纳清空局部道具，严禁原地 `globalAlpha → 0` 淡出或残留孤立物体。

## 3. V2.0 实现要求（GSAP 3.15 × 迪士尼十二原则 × 同源过程观测）
1. 先导出结构化 **`segments/seg_XX/events.json`**（包含 `events[]`、`relays[]`、`readingWindows[]`），再编写 `segments/seg_XX/index.html`；
2. 必须引入自托管 `shared/fonts/fonts.css` + 离屏字体预热块，**严禁使用 `Microsoft YaHei / Consolas / SimHei`，严禁出现 `<=20px` 非装饰蚂蚁字**；
3. 使用 `shared/gsap-director.js`（离线 GSAP 3.15.1）、`shared/motion-kit.js`、`shared/tactile-kit.js` 与 `shared/hybrid-stage.js`（`ambientDust: false`），并在每帧绘制核心主体时调用 **`stage.observeDraw({ id, layer, worldBox, contentVersion, process })`**，最后挂载 **`stage.attachAuditBridge({ director, segmentId: 'seg_XX', renderFn })`**；
4. 底部单行字幕必须经 `loadSubtitlesFromWordsUrl('./words.json')` 实时生成，严禁手抄硬编码数组。

## 4. 五重硬门禁清单（未全过严禁回传）
- [ ] `python shared/mech-sfx.py --voice segments/seg_XX/audio/voice.wav --cues segments/seg_XX/sfx_cues.json --out segments/seg_XX/audio/final.wav`
- [ ] `node <skill>/scripts/runtime/render.mjs segments/seg_XX --determinism --size 1920x1080`（`6/6 0.00%` 差，产出 `qa/determinism.json`）
- [ ] `node <skill>/scripts/runtime/render.mjs segments/seg_XX --text-check --size 1920x1080 --out segments/seg_XX/qa/text`（`>=22px` 红线 0 越界）
- [ ] `node <skill>/scripts/audit-process.mjs segments/seg_XX --out segments/seg_XX/qa/process-audit.json --size 1920x1080`（Tier 1 全绿 + `provenanceVerified: true`，审阅 Tier 2 诊断）
- [ ] `node <skill>/scripts/runtime/render.mjs segments/seg_XX --out segments/seg_XX/out.mp4 --size 1920x1080 --fps <30|60> --workers 3 --audio segments/seg_XX/audio/final.wav --crf 16`
- [ ] `node <skill>/scripts/runtime/stillness.mjs --video segments/seg_XX/out.mp4 --out segments/seg_XX/qa/stillness --benchmark opus55-ep10-60s`（状态 `通过`）
- [ ] `node <skill>/scripts/runtime/inspect.mjs qa segments/seg_XX/out.mp4 --out segments/seg_XX/qa/tech --expect-size 1920x1080 --expect-fps <30|60> --expect-duration <DUR> --audio required`（9/9 全绿）
- [ ] 亲眼查看接触表 `qa/tech-sheet.png` 做去标签盲审，在 `qa/handoff_report.md` 如实列出观察并**诚实标注 `continuous1xPlayback: not-assessed`（待人工 1× 审看）**。
