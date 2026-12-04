# 分段制作任务书 — `seg_XX`

> **子 Agent 权限铁律**：你担任本期项目的 **`seg_XX` 分段执行工程师**。
> 1. **只读范围**：`00_control/DESIGN.md`、`01_input/`、`02_design/storyboard.md`（仅执行 `## seg_XX` 小节）、`shared/`。
> 2. **唯一允许写入目录**：`segments/seg_XX/`（严禁修改 `00_control/ledger.json`、`shared/` 或其他分段目录；若需新增跨段公共零件，在回传报告中向总控提出）。
> 3. **禁止越权**：不重问用户风格或分段，不改配音与原文，不删减剧本承诺的因果动作。
> 4. **防死锁硬红线（严禁 MP4 音轨重封装）**：**严禁**对已渲染的 `out.mp4` 运行 `ffmpeg -c:v copy` + `-c:a aac` 替换音轨（Windows `ffmpeg 9.1` 已知会无限死锁在 48 字节！）。一律先用 `shared/mech-sfx.py`（两遍精确 `loudnorm` 锁定 `-14.0 LUFS / ≤ -1.8 dBTP`）产出 `segments/seg_XX/audio/final.wav`，再经 `runtime/render.mjs --audio` 一次渲染成片；若音轨响度不达标，只修正 `final.wav` 后重跑 `runtime/render.mjs`，严禁原地 remux！

## 1. 本段锁定输入与时基
- **项目根目录**：`<PROJECT_ROOT>`
- **分段 ID**：`seg_XX`
- **配音切片与词级时间轴**：`segments/seg_XX/audio/voice.wav`（时长 `__.__s`，全片偏移 `offset = __.__s`）· `segments/seg_XX/words.json`
- **上游基准摘要（由 `ledger.mjs` 校验）**：`DESIGN_SHA = ______` · `STORYBOARD_SEG_SHA = ______`
- **本期锁定对标形式基因（必须贯穿本段，严禁自由发挥跑偏）**：
  - 来源：`[local/web/hybrid: ________]`
  - 3 条形式基因：`① ______` · `② ______` · `③ ______`

## 2. 首尾接棒与自净接缝硬约束（Self-Closing Seam）
- **首帧建立状态（`t = 0.000s`）**：[必须与上段末帧像素对齐的世界底图、活轴坐标（如 `splitX`）、相机 `(x, y, zoom)` 与已登记交接物件]
- **末帧自净交接状态（`t = DUR`）**：
  - 本段最后 `0.45s` 内必须通过物理/几何过程将本段专属局部道具干净收回或移出画外，严禁在末帧残留未登记的孤立道具导致下一段首帧跳变；
  - 末帧只保留全片共享基底、精确对齐的活轴坐标与剧本明确登记移交下段的共享物件。

## 3. 实现与前置体检要求（未全过严禁回传）
1. 基于 `shared/hybrid-stage.js`、`shared/motion-kit.js` 与本片已冻结的 `shared/props.js`（如有，直接 `import` 复用跨段核心风格部件，避免各段画风打架；全局原语可直接调用 `drawSvgPath` / `sampleSvgPath` / `pinDomToWorld` / `createCameraRig`）实现同轴四层 `segments/seg_XX/index.html`（纯函数 `window.render(t)`，`READY` 等待全部字体/贴图/3D 模型与 `./words.json` 就绪）。**字幕单一真相源红线**：底部单行字幕必须通过 `loadSubtitlesFromWordsUrl('./words.json')`（或 `buildSubtitlesFromWords()`）从 `segments/seg_XX/words.json` 直接生成，**严禁在 HTML 里手抄硬编码 `const SUBS = [...]` 时间数组**，避免上游重对齐后字幕与声音脱节。
2. 编写 `segments/seg_XX/sfx_cues.json`，运行 `python shared/mech-sfx.py --voice segments/seg_XX/audio/voice.wav --cues segments/seg_XX/sfx_cues.json --out segments/seg_XX/audio/final.wav`（自带两遍精确 `-14.0 LUFS` 与实测打印，无需再手调响度）。
3. 调用技能内置运行时 `<skill>/scripts/runtime/` 依次跑通，并在 `segments/seg_XX/qa/handoff_report.md` 贴出真实结果：
   - [ ] `node <skill>/scripts/runtime/render.mjs segments/seg_XX --determinism --size 1920x1080`（6/6 帧完全一致，自动写出含 `entryHash` 的 `segments/seg_XX/qa/determinism.json`）
   - [ ] `node <skill>/scripts/runtime/render.mjs segments/seg_XX --still ... --size 1920x1080 --out segments/seg_XX/qa --sheet`（每 2–3 秒接触表，已肉眼排查无文字溢出、无遮挡、无箭头错位、未侵入 `PIP_KEEPOUT`）
   - [ ] `node <skill>/scripts/runtime/render.mjs segments/seg_XX --out segments/seg_XX/out.mp4 --size 1920x1080 --fps 30 --workers 3 --audio segments/seg_XX/audio/final.wav --crf 16`
   - [ ] `node <skill>/scripts/runtime/stillness.mjs --video segments/seg_XX/out.mp4 --out segments/seg_XX/qa/stillness --benchmark ep08-d07-v04`（状态为 `通过`，写出含 `videoHash` 的 `stillness.json`）
   - [ ] `node <skill>/scripts/runtime/inspect.mjs qa segments/seg_XX/out.mp4 --out segments/seg_XX/qa/tech --expect-size 1920x1080 --expect-fps 30 --expect-duration <DUR> --audio required`（9/9 项技术检查全绿，退出码 `0`，写出含 `videoHash` 的 `tech-qa.json`）
   - [ ] 回传以上 3 份真实报告路径，由总控运行 `ledger.mjs record-qa` 核验哈希并入账；若任一项未通过，必须先阅读自动生成的 `segments/seg_XX/qa/repair_ticket.md`（及局部 3 帧对照图），严格在 Preserve List 约束内仅修病灶时间窗，连续 3 轮未过则按熔断指令上报总控换视觉方案。
   - [ ] **去标签盲审自诊**：遮去解释小字后，器物动作本身能否演明本段 `A 致 B 变` 因果关系？未经过人工 1× 观看的观感项明示为“待总控与用户 1× 审看”。
