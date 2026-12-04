---
name: hybrid-code-video
description: 多要素连续讲解动画总控技能（HTML/CSS + SVG可动机构 + Three.js局部真3D + Canvas粒子 + 物理时间轴）。以已定稿的「文稿+配音」或「粗剪口播视频+文稿」为唯一起点，采用「一总控 + 首批先行 + 多分段并行子Agent + SHA-256段落哈希账本」架构，融合反卡片器物词典、四问因果节拍表、连续空间反算运镜、五层病根自诊与双硬门禁（stillness + 广播级QA）产出可编辑代码成片与双4K封面。当用户已备好文稿与配音（或粗剪口播片），要求制作高质量代码动画、动态B-roll讲解视频或去PPT化知识视频时调用。
---

# Hybrid Code-Video SOP（多要素连续讲解动画总控技能）

本技能只负责**「从定稿声音与文本 → 高密度多要素动态成片」**的视觉导演、程序化实现与质量闭环。
**前置边界**：不代写口播稿、不擅改用户原文、不代做前置口播创意；必须以用户已确认的**「定稿文稿 + 配音音频」**（模式 A：纯讲解动画）或**「粗剪口播视频 + 定稿文稿」**（模式 B：真人圆环画中画包装）作为起点。

---

## 一、支撑全流程的 4 根底层支柱（铁律）

1. **段落级哈希账本防偷跑（`scripts/ledger.mjs`）**
   - 全片唯一权威状态在 `00_control/ledger.json`。`DESIGN.md`、`storyboard.md` 的每个 `## seg_XX` 小节、配音文件与各段输出均计算 SHA-256 指纹。
   - **级联作废**：一旦修改某句配音或 `## seg_02` 剧本，系统自动仅将 `seg_02` 下游渲染与 QA 标为 `stale`（待重验），其余未改动段落保持锁定复用，严禁拿旧版本 QA 蒙混过关。
2. **一总控 + 首批先行 + 多分段并行（防跑偏提效架构）**
   - **短片（≤ 90s 或强连贯单场）**：当前总控对话独立完成，不开子 Agent。
   - **中长片（> 90s 或 ≥ 3 个自然大段）**：当前对话担任**唯一总控**（独占写入 `00_control/`、`DESIGN.md`、`storyboard.md`、`shared/` 公共组件库与最终总装）；分段子 Agent（通过 `invoke_subagent` 派发）**仅允许读写各自的 `segments/seg_XX/`**。
   - **分批放行硬门禁（`check-gate batch-parallel`）**：**严禁一上来全量并发！** 必须先单独跑通**第 1 批（`seg_01` 首段样片）**，经自动体检与用户审看确认画风、器物细节与动态节奏成立，把暴露出的共性修法沉淀进 `shared/` 后，总控才能解锁并同时派发 `seg_02..seg_N` 并行制作。
3. **多要素反卡片舞台 + 连续物理动作套件（`hybrid-stage.js` + `motion-kit.js`）**
   - **打破满屏卡片**：同轴挂载 `L1 Canvas 环境/粒子` + `L2 Three.js 局部真 3D 道具` + `L3 Inline SVG 可拆件机械器官` + `L4 HTML/CSS 真实证据窗/单行字幕`；纯文字矩形卡片严禁充当画面主角，同一几何母题全片最多用 2 次。
   - **消灭 PPT 停滞**：单章内连续空间推拉（零清场硬切），禁 D1 纯透明度淡入淡出，强制物理出处、`LAG`（3/5/7 帧）滞后受力、动作交叠回接与屏幕锚点反算跟拍，交审前必过 `stillness.mjs` 硬门禁。
4. **先看画面找茬，按五层病根返修（`references/04_五层自诊返修与四重门禁.md`）**
   - 脚本全绿只代表技术与静止度合规，**绝不等于片子好看**。交审前执行「去标签盲审」，发现问题严格按 **① 因果与揭示顺序 → ② 景别尺度与遮挡 → ③ 动作与相机时间预算 → ④ 视线接力方式 → ⑤ 弹簧/缓动参数** 的顺序返修，严禁靠乱调曲线或加无意义微动糊弄。

---

## 二、标准 6 步主流程（人只守关键决策点）

> **独立短动画快速通道**：若用户只要求做一段 ≤ 30s 的独立小动画，免除分段并发，走精简 3 步：`定 DESIGN 与静帧 → 写四问节拍剧本并审过 → 跑通带原声动画与体检交审`。

```text
① 锁时基与路线 ──▶ ②A 双源选品拍板 ──▶ ②B 定画风+真部件试动(🛑审①) ──▶ ③ 划大段+全片四问剧本(🛑审②)
                                                                                 │
   ⑥ 总装锁画+双4K封面交付(🛑审③) ◀──────── ⑤ 分批编码+四重体检自诊 ◀──────── ④ 关键状态图+高风险小样
```

### Step 1：定输入、锁词级时基与建账
- 核对输入文件与模式（`pure` 纯动画讲解 / `pip` 真人口播圆环画中画），初始化账本：`node <skill>/scripts/ledger.mjs init <project> --mode <pure|pip>`。
- 提取真实音频时长与 **0.01s 词级时间戳**（`01_input/words.json`），必须用定稿原文校对修正英文与专有名词识别错拆（如 `Antigravity`、`Three.js`、`Paid Pro`）；没有真实词点依据时，严禁凭字数瞎猜毫秒卡点。
- 生成单行动态规划字幕轨（每行 ≤ 20 字，句末去标点，专有名词原子保护；`pip` 模式自动读取人物圆环安全边界），**并在各分段 `index.html` 中直接调用 `hybrid-stage.js` 的 `loadSubtitlesFromWordsUrl('./words.json')` 消费词轴作为唯一真相源，严禁手抄硬编码字幕时间数组**。

### Step 2A：开源总库双轴选型 + 选中原片物理拆解（🛑 人工拍板点，已指定参考/同系列续作时跳过）
- 阅读 [05_开源总库选型与原片拆解.md](references/05_开源总库选型与原片拆解.md)。
- **阶段 1｜6 维 Visual DNA 双轴选型与可视化交审（严禁越权提前下原片）**：
  1. 先由总控结合本期文案与视觉审美定好硬过滤（如 `--aspect 16:9`、`--exclude-register playful`）与 3 个在「明暗基底 × 色温 × 呈现形式」上拉开梯度的视觉方向，运行 `node <skill>/scripts/match_styles.mjs --script <project>/01_input/script_final.md --out <project>/qa/style_candidates`（缺失或升级索引时自动调 `sync_catalog.mjs` 用真实封面像素为全部 **817+** 风格注入 6 维 Visual DNA）；
  2. 总控用 `read_file` 亲眼读完 `candidates_board.png` 与 `candidates_brief.md`，淘汰违和项后，**必须将 `candidates_board.png` 嵌入可视化 Artifact 直接呈现给用户**（严禁只甩本地文件路径），并附上 **《3 选 1 对标提案卡》**（支持单选或“形式借 A + 色调借 B”跨案例混搭），**停下来等待用户明确拍板！**
- **阶段 2｜用户拍板后才按需下原片拆解 + 写入账本（硬门禁：未获用户拍板严禁调用 `fetch_ref_video.mjs`）**：
  1. 收到用户拍板后，运行 `node <skill>/scripts/fetch_ref_video.mjs --ids "<选定ID>" --out <project>/02_design/ref_analysis`，仅下载拍板选中的参考原片 `.mp4` 与 `STYLE.md`/`prompt`，并自动调用 `runtime/inspect.mjs` 产出 **24 格接触表 `ref-sheet.png` + 切镜节拍 `ref-grid.json` + 运动热力图 `ref-heat.png`**；
  2. 总控用 `read_file` 亲眼读懂原片构图、转场机理与运动预算后，写入账本：`node <skill>/scripts/ledger.mjs set-ref <project> --source <catalog|hybrid> --ref "<ID>" --genes "<基因1;基因2;基因3>" --note "<用户拍板原话>"`。

### Step 2B：定视觉基线（`DESIGN.md`）+ 真可动部件试动（🛑 人工审阅点 ①）
- 阅读 [01_器物隐喻与反卡片词典.md](references/01_器物隐喻与反卡片词典.md) 与 [03_六层混合舞台与版式秩序.md](references/03_六层混合舞台与版式秩序.md)。
- 将 Step 2A 拍板的对标来源与 3 条形式基因落盘至 `00_control/DESIGN.md`（按 [DESIGN.template.md](assets/templates/DESIGN.template.md)），用**真实可拆分的 SVG/Three.js/Canvas 代码部件**（严禁用 AI 生成整张静态图冒充！）输出 1–3 张本片代表静帧。
- **试动铁律**：静态好看 ≠ 动起来成立。首次建立画风时，直接基于该真实部件源渲染一段 **6–10 秒带原配音的试动小样**（覆盖一次完整「起因→动作→滞后反馈→接棒」），跑过确定性与静止度初检后连同静帧交用户确认；同时将本片**跨 2 段以上复用**的 2–4 个核心风格器物/排版/底纹沉淀为当前项目专属的 `<project>/shared/props.js`（不做跨片固定外观库，保留每部片子的独立审美基因）。同系列续作沿用已确认 `DESIGN.md` 时可跳过此步。

### Step 3：划大段 + 全片四问文字剧本（🛑 人工审阅点 ②）
- 阅读 [02_连续空间与镜头工程学.md](references/02_连续空间与镜头工程学.md)。
- 总控按叙事任务划分制作大段（`seg_01..seg_N`），按 [storyboard.template.md](assets/templates/storyboard.template.md) **一次性写完全片 `02_design/storyboard.md`**：
  1. 文首必列 **《全片空间镜头表》**（明确哪几处上 2.5D 分层爆炸或 Three.js 真 3D、共几秒、观看收益）；
  2. 每段先写一句**看点**（谁对谁做了什么动作，写不出看点绝不画图）与**失败判据**；
  3. 按 **3–8 秒粒度**填写四问节拍表：①观众疑问、②非卡片具象器物与六层技术分工、③初态→`A 致 B 变`因果过程→终态、④精确词点与运镜路径；
  4. 明确跨段**首尾接棒契约**（共享物件坐标、进出方向、由哪段负责衔接）与未解高风险项（`risk: true`）。
- 运行剧本硬门禁：`node <skill>/scripts/audit-storyboard.mjs --storyboard <project>/02_design/storyboard.md --words <project>/01_input/words.json`，全部 `PASS` 后将简明视图交用户一次审阅确认，并在账本登记 `approve --target storyboard`。**未审过文字剧本，严禁提前批量写动画代码。**

### Step 4：关键状态覆盖 + 高风险局部小样（按需）
- 从可编辑部件源直接输出关键变化前后的真实过程截图（过程截图仅用于核对构图、尺度与遮挡，**严禁当作关键帧去生硬插值**）。
- 若某段标记了从未验证过的复杂机械耦合或 3D 穿插高风险（`risk: true`），先单独做几秒局部预演验证可行性；常规段落直接进入 Step 5。

### Step 5：分批派工实现 + 四重自动体检与五层自诊
- 阅读 [04_五层自诊返修与四重门禁.md](references/04_五层自诊返修与四重门禁.md)。
- **执行分批纪律与防卡死红线**：
  1. **第 1 批（`seg_01` 样片先行）**：先完成 `seg_01` 四层确定性编码 + 机械/物理拟音（复用 `assets/starter/mech-sfx.py` 拷入 `shared/mech-sfx.py`，自带两遍精确 `-14.0 LUFS` 响度），跑通下方四重门禁并用真实报告 JSON 登记 `ledger.mjs record-qa` 后交审；将修好的本片跨段公共器物、配色常量与运动封装冻结至 `shared/props.js`（`ledger.mjs` 自动将 `shared/` 与各段源码、`words.json` 纳入输入哈希依赖），登记 `approve --target seg_01`。
  2. **第 2 批（并行加速 + 10–15 分钟看门狗）**：运行 `node <skill>/scripts/ledger.mjs check-gate <project> --gate batch-parallel` 通过后，总控按 [segment_task.template.md](assets/templates/segment_task.template.md) 生成各段任务书（含**自净接缝契约**与**禁 `-c:v copy` MP4 重封装红线**），调用 `invoke_subagent` 并行启动 `seg_02..seg_N` 子 Agent。**看门狗纪律**：若某并行分段落后其余已完工分段超过 10–15 分钟，总控必须主动查 `manage_subagents list` 与该段输出文件状态，发现底层命令卡死立即 `kill` 并由总控接管补渲，严禁无限等待。
- **每段交回前必过的「四重硬门禁 + 盲审自诊」**（未全过严禁回传或交用户）：
  1. **确定性与空档检**：`motion-kit` 的 `chain(beats)` 零未处理 `>0.5s` 死空档 + `render.mjs --determinism` 跨序 6 帧 100% 一致；
  2. **越界与接触表读片检**：`render.mjs --text-check` 零文字溢出（`pip` 模式严查右下/右上人物圆环禁放区 `PIP_KEEPOUT`），并抽每 2–3 秒接触表 `sheet.png` 亲眼排查叠字、断线与指歪箭头；
  3. **反 PPT 静止度硬门禁**：运行 `stillness.mjs --video seg_XX.mp4 --benchmark ep08-d07-v04`（逐帧几乎不动 `< 40%`、构图 >2s 不变 `< 10%`、未登记章内一帧换场 `= 0`）；
  4. **去标签盲审与五层返修**：遮去解释小字核对器物因果是否自明；不达标按五层病根表返修。

### Step 6：总装锁画 + 声字终混 + 双 4K 封面交付（🛑 人工审阅点 ③）
- 总控运行 `ledger.mjs sync` 核验所有分段哈希均为最新 `current`，随后一键运行 `node <skill>/scripts/assemble.mjs --project <project>`：自动抽出全片跨段首尾帧生成 `qa/seams/seams_sheet.png`、按每段精确视频帧数对齐无损音轨并做两遍 `-14.0 LUFS / ≤ -1.8 dBTP` 终混、输出零 AAC 漂移的精确帧数总装成片与主字幕 `.srt`，并跑通内置 `runtime/inspect.mjs qa` 全部 9 项技术检查（真退出码 `0`）。
- 打开本地预览台（或交付全片审阅版）供用户 **1× 正常倍速审片“锁画（Picture Lock）”**：
  - 用户提出局部修改意见 → 只修改对应 `seg_XX` 并重跑该段与接缝检查，**不重渲无关段落**；
  - 凡未由人工实际 1× 观看或审听确认的感知项，如实标注“待人工 1× 审看/审听验证”，绝不伪造已通过。
- 锁画后，复用片中最具奇观感的真实器物主体（带 `runtime/cover.mjs --guides` 安全区越界检查），代码直出**横版 4K（3840×2160，核心锁在中央 4:3）**与**竖版 4K（2160×2880）**双封面，连同成片 MP4、字幕 `.srt` 与可复现源码工程一并交付。

---

## 三、核心脚本与内置自包含运行时速查（零外部备份依赖）

```powershell
# S_HYB = 本技能目录/scripts（所有渲染、质检、静止度、封面工具已全部内置于 $S_HYB/runtime/）
# 1. 817+ 开源总库同步、5维三赛道选品、选中原片下载与物理拆解、段落哈希账本与前置剧本门禁
node "$S_HYB/sync_catalog.mjs"
node "$S_HYB/match_styles.mjs" --script <project>/01_input/script_final.md --out <project>/qa/style_candidates
node "$S_HYB/fetch_ref_video.mjs" --ids "<选定风格ID>" --out <project>/02_design/ref_analysis
node "$S_HYB/ledger.mjs" init <project> --mode pure
node "$S_HYB/ledger.mjs" set-ref <project> --source <catalog|hybrid> --ref "<ID>" --genes "<基因1;基因2;基因3>" --note "<拍板说明>"
node "$S_HYB/ledger.mjs" sync <project>
node "$S_HYB/ledger.mjs" record-qa <project> --seg seg_01 --determinism <seg_dir>/qa/determinism.json --stillness <seg_dir>/qa/stillness/stillness.json --tech <seg_dir>/qa/tech-qa.json
node "$S_HYB/build_repair_ticket.mjs" --project <project> --seg seg_01   # QA 失败时由 record-qa 自动触发（也可手动生成带口播/剧本/3帧条的外科手术工单，3次失败自动熔断）
node "$S_HYB/ledger.mjs" approve <project> --target <design|storyboard|seg_01|picture-lock|final> --note "<用户原话>"
node "$S_HYB/ledger.mjs" check-gate <project> --gate <batch-1|batch-parallel|picture-lock|final>
node "$S_HYB/audit-storyboard.mjs" --storyboard <project>/02_design/storyboard.md --words <project>/01_input/words.json

# 2. 两遍精确响度机械拟音 + 确定性渲染 + 广播级 9 项技术质检（内置 runtime/）
python "<project>/shared/mech-sfx.py" --voice <seg_dir>/audio/voice.wav --cues <seg_dir>/sfx_cues.json --out <seg_dir>/audio/final.wav
node "$S_HYB/runtime/render.mjs" <seg_dir> --determinism --size 1920x1080
node "$S_HYB/runtime/render.mjs" <seg_dir> --still 1.0,4.0,8.0 --size 1920x1080 --out <qa_dir> --sheet
node "$S_HYB/runtime/render.mjs" <seg_dir> --out <seg_mp4> --size 1920x1080 --fps 30 --workers 3 --audio <seg_dir>/audio/final.wav --crf 16
node "$S_HYB/runtime/inspect.mjs" qa <mp4> --out <qa_dir> --expect-size 1920x1080 --expect-fps 30 --expect-duration <sec> --audio required

# 3. 像素级反 PPT 运动门禁（内置 runtime/stillness.mjs）
node "$S_HYB/runtime/stillness.mjs" --video <mp4> --out <qa_stillness_dir> --benchmark ep08-d07-v04 [--reading s1:e1] [--cut t1,t2]

# 4. 精确帧数一键总装（接缝接触表 + 两遍响度 + Master SRT + 9/9 QA）与双 4K 封面
node "$S_HYB/assemble.mjs" --project <project>
node "$S_HYB/runtime/cover.mjs" <project>/cover.html --out <project>/out --name <slug> --guides
```

---

## 四、按阶段必读参考目录

| 当前阶段 | 必读知识库 / 模板 | 解决什么问题 |
| :--- | :--- | :--- |
| Step 2A 开源总库选品拆片 | [05_开源总库选型与原片拆解.md](references/05_开源总库选型与原片拆解.md) · `sync_catalog.mjs` · `match_styles.mjs` · `fetch_ref_video.mjs` | 同步三大开源仓库 817+ 风格、5 维三赛道召回看真图、按需下载拍板原片 MP4 做物理拆解 |
| Step 2B 定画风与器物选型 | [01_器物隐喻与反卡片词典.md](references/01_器物隐喻与反卡片词典.md) · [DESIGN.template.md](assets/templates/DESIGN.template.md) | 杜绝满屏矩形卡片，把抽象概念变成有 3–5 级细节的机械/3D/粒子器物 |
| Step 3 写空间剧本与拆段 | [02_连续空间与镜头工程学.md](references/02_连续空间与镜头工程学.md) · [storyboard.template.md](assets/templates/storyboard.template.md) | 先写看点、四问因果节拍表、交叠排时、反算跟拍、2.5D 图层爆炸与接棒契约 |
| Step 4–5 四层混合舞台编码 | [03_六层混合舞台与版式秩序.md](references/03_六层混合舞台与版式秩序.md) · [segment_task.template.md](assets/templates/segment_task.template.md) | 让 HTML + SVG + Three.js + Canvas 在 `render(t)` 里 100% 确定性同屏协作 |
| Step 5–6 自诊返修与锁画 | [04_五层自诊返修与四重门禁.md](references/04_五层自诊返修与四重门禁.md) | 去标签盲审、五层病根定位返修、四重硬门禁阈值与局部哈希返修 |
