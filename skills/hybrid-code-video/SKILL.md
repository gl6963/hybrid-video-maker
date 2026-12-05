---
name: hybrid-code-video
description: 多要素连续讲解动画总控技能 V2.0（GSAP 3.15 + 迪士尼十二原则 + HTML/CSS + SVG 可动机构 + Three.js 局部真3D + Canvas 触感材质 + 四轨多模态 AIGC 帧序列）。采用「上层导演与过程治理（观看过程/events.json/双轨定调/对标片契约/三层规则分级/WeakMap 过程审计/三态诚实账本）+ 下层多要素确定性执行 + 后置定制 BGM 导演提示词与侧链混音」架构。当用户已备好文稿与配音（或粗剪口播片），要求制作高质量、灵活生动、去 PPT 化的知识讲解/评测/复盘视频时调用。
---

# Hybrid Code-Video SOP V2.0（上层导演治理 × 下层多要素动效执行）

本技能只负责**「从定稿声音与文本 → 高表现力、灵活生动的多要素动态成片」**的视觉导演、程序化/多模态实现与过程级质量闭环。
**前置边界**：不代写口播稿、不擅改用户原文；必须以用户已确认的**「定稿文稿 + 配音音频」**（`pure` 模式）或**「粗剪口播视频 + 定稿文稿」**（`pip` 模式）作为起点。

---

## 一、支撑全流程的 5 根底层支柱（V2.0 铁律）

1. **先按画面增量定路线，不强迫全片硬画代码**
   - 规划阶段先判断每段最合适的媒材组合：**`POOL_1_CODE`**（GSAP/SVG/Canvas/Three.js 精确逻辑与可拆器物）、**`POOL_2_EMPIRICAL`**（真录屏/一手新闻网页截图，严禁编造）、**`POOL_3_AIGC`**（3–5 秒 AI 生视频钩子/生活隐喻奇观/高精底图，经 `prep_aigc_clip.mjs` 转确定性帧序列）、可选**常驻反应式情绪 IP 挂件**。
2. **从“分镜图”转向“观看过程 + 统一事件契约（`events.json`）”**
   - 静帧只是完整观看过程中的**状态证据**，绝不是拿来两两机械补间的关键帧。每段须先明确「本段看点 → 主对象因果变化 → 镜头观察路径 → 读字停稳窗」，沉淀为 `events.json` 驱动 GSAP 时间轴，并与 `audit-process.mjs` 共享同一 `stateAt(t)`。
3. **GSAP 3.15 × 迪士尼十二原则 × 实体触感与动静反差**
   - 离线内置 `assets/starter/vendor/gsap/`（`gsap@3.15.1` 含 `CustomEase`、`CustomBounce`、`CustomWiggle`、`MorphSVGPlugin`、`DrawSVGPlugin`、`MotionPathPlugin`、`SplitText`）与 `gsap-director.js`、`motion-kit.js`、`tactile-kit.js`。
   - 彻底告别“全程匀速微动刷低静止率”：默认关闭常驻漂浮微尘（`ambientDust: false`），推行 **Snappy Burst + Clean Hold（`0.25–0.45s` 高爆发过冲 + `0.4–1.0s` 干净读字停稳）**、`LAG`（3/5/7 帧 @60fps）因果滞后、同物变形、10–40 对象群体编排、实体触感与手工微倾角（`±2°–6°`）。
4. **三层规则分级 + `WeakMap` 过程审计 + 三态诚实验收账本**
   - **Tier 1 硬约束（`exit 2` 阻断）**：词级 `@卡点词` 100% 命中、确定性 `0.00%`、9/9 技术 QA、1080p 非装饰字号 `>=22px`（禁 `<=20px` 蚂蚁字）、禁默认系统字体（必须用 `assets/fonts/fonts.css` 自托管字体池）、`WeakMap` 同次绘制溯源认证、D1 禁无过程硬换字/纯淡入、`stillness` 硬门禁；
   - **Tier 2 推荐基线（输出诊断疑点，不误杀合理风格）**：动作事件覆盖率、镜头景别跨度（`>=1.55×` 或位移 `>=700px`）、GSAP/物理原语频次、合成屏幕匀速巡航、匀速伪动态预警、Three.js 诚实 `unknown` 遮挡边界；
   - **Tier 3 风格偏好（由本期 `DESIGN.md` 自由声明）**：连续长镜 vs 章间硬切、手工微倾角 vs 瑞士严格正交、60fps vs 30fps、是否启用反应式 IP；
   - **三态诚实验收（`ledger.mjs`）**：严格隔离 `technical`（工具硬门禁）/ `agentReview`（抽帧复核，明标 `continuous1xPlayback: "not-assessed"`）/ `humanApproval`（人类 1× 实看实听确认，**脚本与 Agent 严禁越权代签**）。
5. **新类型分级预演 + 四类返工归因进化**
   - 成熟复用类型直接进入首版预览；**仅全新交互类型或未解高返工风险（`novelty: new_type | high_risk`）才先跑局部预演**。每期交付后按四类返工归因复盘（规则没写 / 写了没执行→下沉工具 / 规则有问题→删减降级 / 判断失误→沉淀至 `benchmarks/INDEX.json`），防止 Prompt 膨胀。

---

## 二、标准 6 步主流程与三档人工确认模式（人只守关键决策点）

支持三种人工确认节奏（通过 `ledger.mjs init --flow <standard|express-2|express-3>` 或 `set-flow` 锁入账本）：

| 流程模式 | 适用场景 | 人类停顿确认点 | 严禁跳过的底线 |
| :--- | :--- | :--- | :--- |
| **`express-2`（极致直通 · 2 停点）** | `≤ 3 分钟`短片或成熟复用流派 | **必留 ①** Step 2A 配方拍板 → 全自动跑完 → **必留 ②** Step 6 终版 1× 实播验收 & BGM 选曲 | 5 重技术硬门禁全绿 + `humanApproval` 诚实保留 `pending` |
| **`express-3`（稳健直通 · 3 停点）** | `5–20 分钟`长教程或全新流派 | **必留 ①** Step 2A 配方拍板 → **加留 ③** Step 5 `seg_01` 30s 真实样片试看 → 并发直通 → **必留 ②** Step 6 终审 & BGM | 30s 首段替代抽象静帧与文字剧本，把长片返工锁死在第 1 段 |
| **`standard`（标准 5 停点）** | 强审校商业定制片 | Step 2A 选型 → Step 2B 静帧 → Step 3 剧本 → Step 5 `seg_01` → Step 6 终审 | 全节点哈希绑签 |

```text
① 锁时基/路线/建账 ─▶ ②A 5+5矩阵+多参考拍板(🛑必留①) ─▶ ②B DESIGN+静帧 ─▶ ③ 过程剧本+世界图
                                                                                   │
  ⑥ 总装+封面+成片驱动BGM三档提示词/循环侧链混音(🛑必留②) ◀── ⑤ 分批实现+五重门禁(express-3 🛑加留③) ◀── ④ 按需预演
```

### Step 1：定输入、锁词级时基、初判制作路线与建账
- 初始化账本：`node <skill>/scripts/ledger.mjs init <project> --mode <pure|pip> --flow <standard|express-2|express-3>`。
- 锁死 `01_input/words.json`（0.01s 词级时间戳，修正专有名词错拆）；所有分段必须用 `loadSubtitlesFromWordsUrl('./words.json')` 生成字幕，严禁手抄硬编码。
- 复制 `assets/fonts/` 到 `<project>/shared/fonts/`，并将 `assets/starter/`（含 `vendor/gsap/`、`gsap-director.js`、`motion-kit.js`、`tactile-kit.js`、`hybrid-stage.js`、`mech-sfx.py`）落盘至 `<project>/shared/`。

### Step 2A：内容驱动「`5 + 5`」双主源选型矩阵 + 多参考交互拍板（🛑 人工拍板点）
- 阅读 [06_设计流派词典与反默认红线.md](references/06_设计流派词典与反默认红线.md) 与 `benchmarks/INDEX.json`。
- **第一铁律：先有的放矢预设 5 个导演方向（`D1`–`D5`），严禁无方向随机拼图！**
  - 先通读本期定稿文稿的核心机制、情绪节奏与高频意象，主动推导出 **5 个彼此拉开梯度、同时又具备跨方向混搭潜力** 的视觉导演方向（`D1`–`D5`）。
- **第二铁律：按 `D1`–`D5` 定向召回「`5 + 5`」双主源矩阵（10 格 2×5 矩阵，同时兼具两大高完成度真源）**：
  - **上排（主源 1 · `V1`–`V5` · 817+ 线上真实视频总库）**：严格围绕 `D1`–`D5` 定向筛出 **5 个 100% 含可直下 `.mp4` 原片**的真实视频候选（主司**动态机理、运镜节奏与结构演进**，主动淘汰低质项）；
  - **下排（主源 2 · `M1`–`M5` · 顶级商业 MG 工作室真参考）**：严格围绕 `D1`–`D5` 定向检索一线商业工作室作品（Giant Ant / Oddfellows / Ordinary Folk / BUCK / Illo / Ravie 等，**严禁每期照搬同一批旧图**），经 `scripts/save_ref_image.mjs` 本地落盘并亲眼做**可动性筛图**（主司**色彩美学、材质光影与商业美术上限**）；
  - **第三铁律：显式设计「多参考交互配方」**：渲染带列标 `D1`–`D5` 与行标 `V1`–`V5` / `M1`–`M5` 的统一 2×5 选型矩阵板嵌入 Artifact，同时向用户提供**纵向同向直配**（如 `V1+M1`）与 **2–3 组横向跨列混搭配方**（如 `V1 机制 + M2 翻面徽章 + M3 暖光材质`），支持单选或任意多参考组合；自绘三方向 `render.mjs --directions` 仅作无外部参考时的兜底。
- **拍板后动作（硬门禁：未获拍板严禁提前下载原片）**：收到拍板后，对选中的主源 1 原片立即运行 `scripts/fetch_ref_video.mjs` 下载 `.mp4` 做 24 格接触表 + 节拍 + 运动热力图物理拆解，并将多参考职责分工（谁管动态/谁管材质/谁管局部机制/不借鉴项）写入 `ledger.mjs set-ref` 与 `DESIGN.md`。

### Step 2B：落盘 `DESIGN.md` + 真可动代表静帧（🛑 人工审阅点 ①）
- 按 [DESIGN.template.md](assets/templates/DESIGN.template.md) 写清画幅帧率（草稿 30fps / 终版推荐 60fps）、对标片契约、Tier 3 风格偏好、色板与 `>=22px` 大字阶梯、器物清单；
- 用**真实可拆分的 GSAP/SVG/Canvas/Three.js 代码部件**（严禁用 AI 整图冒充 MG）输出 1–3 张代表静帧并跑 `audit-process.mjs` 核验无蚂蚁字、无系统字体，交用户确认。

### Step 3：划大段 + 全片观看过程剧本与世界坐标总图（🛑 人工审阅点 ②）
- 阅读 [02_连续空间与镜头工程学.md](references/02_连续空间与镜头工程学.md) 与 [07_迪士尼十二原则与GSAP编排手册.md](references/07_迪士尼十二原则与GSAP编排手册.md)。
- 按 [storyboard.template.md](assets/templates/storyboard.template.md) 编写 `02_design/storyboard.md`（含《全片空间镜头表》《全片世界坐标总图》、每段制作路线与风险分级 `reusable / new_type / high_risk`、本段看点、失败判据、四问因果节拍表、跨段首尾接棒契约）及 `02_design/world_map.json`。
- 运行剧本硬门禁：`node <skill>/scripts/audit-storyboard.mjs --storyboard <project>/02_design/storyboard.md --words <project>/01_input/words.json --require-alignment`，全部 Tier 1 `PASS` 后交用户一次审阅，并在账本登记真实人类确认 `approve --target storyboard`。

### Step 4：新类型 / 高风险分级预演（按需）
- 仅对标为 `novelty: new_type` 或 `high_risk` 的首创交互/复杂 3D/AIGC 融合段，先做 6–10s 带原声局部预演并通过 `audit-process.mjs` 与 `stillness.mjs`；已验证成熟的复用类型直接跳过重复小样进入 Step 5。
- 若含 `POOL_3_AIGC` 视频/插画素材，运行 `scripts/prep_aigc_clip.mjs` 统一转为确定性帧序列。

### Step 5：分批派工实现 + 五重过程门禁与五层自诊
- **分批纪律**：先跑通第 1 批（首段或高风险样片），经五重门禁 + 用户确认后把跨段公共部件沉淀至 `shared/props.js`，再通过 `ledger.mjs check-gate --gate batch-parallel` 解锁并行子 Agent（按 [segment_task.template.md](assets/templates/segment_task.template.md) 严格隔离读写 `segments/seg_XX/`，10–15 分钟看门狗防卡死）。
- **每段必须产出 `segments/seg_XX/events.json` 与 `index.html`（接入 `stage.attachAuditBridge`）并跑通五重门禁**：
  1. **确定性检**：`runtime/render.mjs segments/seg_XX --determinism --size 1920x1080`（6/6 帧 0.00% 差）；
  2. **越界与大字检**：`runtime/render.mjs segments/seg_XX --text-check --size 1920x1080`（`>=22px` 红线）+ 接触表肉眼核查；
  3. **过程与工艺审计（V2.0 新增）**：`scripts/audit-process.mjs segments/seg_XX --out segments/seg_XX/qa/process-audit.json`（Tier 1 蚂蚁字/系统字体/WeakMap 溯源/D1 硬换字全绿 + 审阅 Tier 2 诊断）；
  4. **像素级动静反差门禁**：`runtime/stillness.mjs --video segments/seg_XX/out.mp4 --out segments/seg_XX/qa/stillness --benchmark opus55-ep10-60s`；
  5. **广播级 9 项技术 QA**：`runtime/inspect.mjs qa segments/seg_XX/out.mp4 --out segments/seg_XX/qa/tech --expect-size 1920x1080 --expect-fps <30|60> --expect-duration <DUR> --audio required`。
- 总控运行 `ledger.mjs record-qa` 核验全部哈希入账，并运行 `ledger.mjs record-review` 登记抽帧复核（诚实保持 `continuous1xPlayback: "not-assessed"`）；失败自动触发外科手术返修工单（3 次熔断回退方案层）。

### Step 6：总装锁画 + 成片驱动三档 BGM 提示词与无缝循环侧链混音 + 双 4K 封面 + 进化复盘（🛑 必留确认点 ②）
- 总控一键总装：`node <skill>/scripts/assemble.mjs --project <project>`（自动探测 60fps/30fps、零 AAC 漂移、接缝接触表 `seams_sheet.png`、两遍 `-14.0 LUFS`、Master SRT、9/9 QA）。
- **Step 6.5 成片驱动 BGM 提示词与循环侧链终混（深度适配单次 ≤ 3:00 精确到秒 + 可循环 AI 音乐模型）**：
  - 锁画后自动运行 `node <skill>/scripts/gen_bgm_prompt.mjs --project <project>`，脚本自动读取**已生成成片的 `ffprobe` 精确时长 `T`、`DESIGN.md` 视觉配色/质感、`words.json` 真实语速、`stillness.json` 动效活跃度**，并内置**版权词防撞净化**（杜绝歌手/歌名引用、去抽象乐理黑话），按 `T` 自动三档路由产出 `out/<slug>_bgm_prompt.md`：
    - **档位 A（`T ≤ 175s` 短片直出）**：精确到秒 `min(180, ceil(T)+3)` 一曲到底 + 3–4 段自然语言情绪推进；
    - **档位 B（`175s < T ≤ 600s` 中长片单轨循环）**：生成对齐 BPM 整数小节（约 `2:00`）、首尾呼应无缝可循环提示词，拿到音频后用 `assemble.mjs --bgm <bgm> --bgm-loop --bgm-xfade 2.5` 做 2.5s 平滑交叉淡化平铺全片 + 人声侧链闪避；
    - **档位 C（`T > 600s` 10–20 分钟超长教程多章组曲）**：自动拆分为 3 首同 BPM 同音色基底 ~`2:00` 能量分层循环曲并生成 `bgm_chapters.json`，用 `assemble.mjs --bgm-map <chapters.json>` 跨章 3s 交叉淡化无缝拼接 + 人声侧链终混！
- 输出横/竖双 4K 封面（`runtime/cover.mjs --guides`），交付人类 1× 实看实听与试听选曲后锁画。
- 交付后按 [postmortem.template.md](assets/templates/postmortem.template.md) 做四类返工归因；对用户 1× 认可的高质量片段，运行 `scripts/register_benchmark.mjs` 沉淀进 `benchmarks/INDEX.json`。

---

## 三、V2.0 核心脚本速查（全自包含，零外部依赖）

```powershell
# S_HYB = 本技能目录/scripts
# 1. 定调参考、AIGC 帧序列、剧本门禁与三态账本
node "$S_HYB/save_ref_image.mjs" --out <project>/02_design/refs --item "ref01|名称|URL或路径|备注"
node "$S_HYB/prep_aigc_clip.mjs" --in <clip.mp4> --out <project>/01_input/aigc/hook_01 --fps 60 --size 1920x1080
node "$S_HYB/audit-storyboard.mjs" --storyboard <project>/02_design/storyboard.md --words <project>/01_input/words.json --require-alignment
node "$S_HYB/ledger.mjs" init <project> --mode pure --flow express-2
node "$S_HYB/ledger.mjs" set-flow <project> --flow <standard|express-2|express-3> --note "<授权说明>"
node "$S_HYB/ledger.mjs" set-ref <project> --source <trackA|trackB|catalog> --ref "<ID>" --genes "<基因1;基因2;基因3>"
node "$S_HYB/ledger.mjs" record-qa <project> --seg seg_01 --determinism <det.json> --stillness <still.json> --tech <tech.json> --process <proc.json>
node "$S_HYB/ledger.mjs" record-review <project> --seg seg_01 --sheet <sheet.png> --notes "<抽帧观察>"
node "$S_HYB/ledger.mjs" approve <project> --target <design|storyboard|seg_01|picture-lock> --note "<真实人类原话>"
node "$S_HYB/ledger.mjs" check-gate <project> --gate <batch-parallel|picture-lock|final>

# 2. 五重分段渲染与过程审计（支持 30fps 草稿 / 60fps 终版）
python "<project>/shared/mech-sfx.py" --voice <seg>/audio/voice.wav --cues <seg>/sfx_cues.json --out <seg>/audio/final.wav
node "$S_HYB/runtime/render.mjs" <seg> --determinism --size 1920x1080
node "$S_HYB/runtime/render.mjs" <seg> --text-check --size 1920x1080 --out <seg>/qa/text
node "$S_HYB/audit-process.mjs" <seg> --out <seg>/qa/process-audit.json --size 1920x1080
node "$S_HYB/runtime/render.mjs" <seg> --out <seg>/out.mp4 --size 1920x1080 --fps 60 --workers 3 --audio <seg>/audio/final.wav --crf 16
node "$S_HYB/runtime/stillness.mjs" --video <seg>/out.mp4 --out <seg>/qa/stillness --benchmark opus55-ep10-60s
node "$S_HYB/runtime/inspect.mjs" qa <seg>/out.mp4 --out <seg>/qa/tech --expect-size 1920x1080 --expect-fps 60 --expect-duration <DUR> --audio required

# 3. 精确总装、成片驱动三档 BGM 提示词、无缝循环/多章侧链终混、双 4K 封面与对标库沉淀
node "$S_HYB/assemble.mjs" --project <project> [--bgm <bgm.wav> --bgm-loop --bgm-xfade 2.5 | --bgm-map <chapters.json>] [--bgm-duck-db -14]
node "$S_HYB/gen_bgm_prompt.mjs" --project <project>
node "$S_HYB/runtime/cover.mjs" <project>/cover.html --out <project>/out --name <slug> --guides
node "$S_HYB/register_benchmark.mjs" --id <id> --title "<标题>" --stillness <stillness.json> --borrow "<项1;项2>"
```

---

## 四、按阶段必读参考目录

| 当前阶段 | 必读知识库 / 模板 | 解决什么问题 |
| :--- | :--- | :--- |
| Step 2A 双轨定调与对标契约 | [06_设计流派词典与反默认红线.md](references/06_设计流派词典与反默认红线.md) · `benchmarks/INDEX.json` · [benchmark_contract.template.md](assets/templates/benchmark_contract.template.md) | 根除暗黑仪表盘默认味，正交三方向盲选或商业 MG 真参考可动性筛图，锁死借鉴/不借鉴边界 |
| Step 2B 设计基线与反卡片 | [01_器物隐喻与反卡片词典.md](references/01_器物隐喻与反卡片词典.md) · [DESIGN.template.md](assets/templates/DESIGN.template.md) | 大字底线（`>=22px`）、自托管字体池、三层规则偏好声明、高密度器物隐喻 |
| Step 3 观看过程剧本与大画布 | [02_连续空间与镜头工程学.md](references/02_连续空间与镜头工程学.md) · [storyboard.template.md](assets/templates/storyboard.template.md) | 先按画面增量定路线、全片世界坐标总图、风险分级预演、四问因果表与 `events.json` |
| Step 4–5 GSAP 动效与混合舞台 | [07_迪士尼十二原则与GSAP编排手册.md](references/07_迪士尼十二原则与GSAP编排手册.md) · [03_六层混合舞台与版式秩序.md](references/03_六层混合舞台与版式秩序.md) · [segment_task.template.md](assets/templates/segment_task.template.md) | GSAP 3.15 确定性 `seek(t)`、迪士尼十二原则、爆发停稳节奏、同物变形、群体编排与 `WeakMap` 同源观测 |
| Step 5–6 过程审计与进化复盘 | [04_五层自诊返修与四重门禁.md](references/04_五层自诊返修与四重门禁.md) · [postmortem.template.md](assets/templates/postmortem.template.md) | 五重硬门禁、三态诚实验收、五层病根定向返修、四类返工归因与对标库正向飞轮 |
