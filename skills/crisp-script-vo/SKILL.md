---
name: crisp-script-vo
description: 干货口播成稿与词级时基封装技能（前置内容生产总控）。覆盖「定题与一手事实核验 → 骨架大纲 → 平直干脆体脱水成稿 → AI腔/报幕垫话/口播绊嘴自动体检 → 纯净提词器定稿 → 配音合成或真人录音 + 0.01s词级对齐与专有名词纠偏」。以“事实核验先于成稿、视觉配图后于定稿”为解耦铁律，产出零注释纯净提词稿与标准 01_input/ 时基交接包，无缝喂给下游 hybrid-code-video 技能。当用户需要写去AI味、不啰嗦的干货知识/评测/复盘视频口播稿，或需要将选题从零封装为带词级时间戳的配音输入包时调用。
version: 1.1.1
license: MIT
---

# Crisp Script & VO SOP（干货口播成稿与时基封装技能）

本技能只负责**「从选题/粗想法 → 事实核验 → 高密度平直干脆口播定稿 → 真实配音与词级时基交接包」**的前置内容生产闭环。
**边界铁律**：不越界做下游分镜动画、不提前在正文里塞 `【画面…】` 标签迁就截图、不对未生成的声音凭空猜毫秒时间戳；最终输出的标准 `01_input/` 交接包直接作为下游 `hybrid-code-video` 技能 Step 1 的输入。

---

## 一、支撑全流程的 3 条底层铁律

1. **事实与画面解耦（写前只核事实，定稿后再配画面）**
   - 写稿前只查一手日期、价格、政策边界、实测限制与客观结论，**绝不为了强行塞进某张早期截图去掰弯文稿叙事**；
   - 视觉素材采集清单仅记录在独立的 `facts_and_visuals.md` 中，供定稿后交由下游按需选用。
2. **平直干脆体三铁律（拒绝“假聊天式啰嗦”）**
   - **零报幕垫话**：严禁 *“聊具体价格之前，先把两样基础准备顺带过一下”*、*“算笔账就非常直观了”*、*“先把这层看明白，下面就不会买错”* 这类播音腔过门，句号落地直接起下一条事实；
   - **平直陈述，砍空心修饰**：剥离 *“五花八门 / 大到离谱 / 真金白银 / 稳稳当当 / 实打实”* 等无信息增量形容词，只留 **主语 + 动作 + 具体数字/路径 + 后果**；
   - **结尾 3–4 句按人群决策收口**：绝不复述全文、不灌鸡汤、不硬塞“一键三连”。
3. **纯净提词器与真实时基（零干扰交审 + 零瞎猜对齐）**
   - 交付给用户的 `script_final.md` 必须是**一句一行、零分镜标签、零斜杠网址**的纯净提词文本；
   - 严禁在没有真实音频前猜测时间戳；音频定版后必须产出 `0.01s` 词级 `words.json`，并用 `script_final.md` 强制纠偏中英混排专有名词（如 `Gemini 4`、`Antigravity`、`Paid Pro`）。

---

## 二、标准 6 步主流程（人只守 2 处决策点）

> **精简通道（已有粗稿改写 / ≤ 60s 短口播）**：跳过 Step 2，直接走 `核验关键数字与时效 → 脱水改写 + 跑体检 → 交审定稿与打包` 三步。

```text
① 定题 + 一手事实核验 ──▶ ② 骨架大纲（🛑 人工审①） ──▶ ③ 平直干脆体成稿
                                                              │
   ⑥ 配音与词级时基打包 ◀── ⑤ 纯净提词稿定稿（🛑 人工审②） ◀── ④ 自动脱水体检 + 事实复核
```

### Step 1：定题与一手事实核验
- 阅读 [01_fact_and_decoupling.md](references/01_fact_and_decoupling.md)。
- 明确选题核心问题、目标受众、目标时长（按 `250–280 字/分钟` 反推字数上限，如 3 分钟视频锁死 `750–850 字`）。
- 检索一手信源（官网定价页、公告日期、地区/风控边界、实测差异），按 [facts_brief.template.md](assets/templates/facts_brief.template.md) 落盘 `00_prep/01_facts_brief.md`。
- 若用户提供了 **1 份同类优质视频转写稿** 作语感参考，在此步提炼其 **3 条节拍特征**（平均句长、转段方式、收口风格），禁止抄袭原文，仅复刻结构与干脆度。

### Step 2：写骨架大纲（🛑 人工审阅点 ①）
- 按 [outline.template.md](assets/templates/outline.template.md) 产出 `00_prep/02_outline.md`：只写**开场 2–3 句切入钩子 + 3–5 个模块标题与每模块 1 句核心结论 + 收口分流逻辑 + 预计字数分配**。
- 交用户快速确认模块取舍与先后顺序，避免写完全文再推翻结构。

### Step 3：平直干脆体成稿
- 阅读 [02_crisp_spoken_style.md](references/02_crisp_spoken_style.md)（重点对照真实正反删改样板）。
- 基于已审大纲一次性写出完整初稿 `00_prep/03_draft.md`：
  1. **严禁夹带任何 `【画面…】`、Markdown 标题装饰、项目符号或表格**（正文即完整口播词，一句一行或自然短段）；
  2. 所有原始斜杠 URL（如 `one.google.com/ai-student`）改写为顺口自然名词（*“Google One 套餐页”*、*“官方学生页面”*），真实网址统一移入 `facts_and_visuals.md`；
  3. 严守三铁律，把“试图装熟聊天”的水分在写作阶段就挤干净。

### Step 4：自动脱水体检 + 事实逐条复核
- 运行本技能自带的零依赖脱水体检脚本：
  ```powershell
  node "<skill>/scripts/lint_script.mjs" --input "<project>/00_prep/03_draft.md" [--target-min 3] [--json "<project>/00_prep/03_lint_report.json"]
  ```
- **体检硬门禁**：
  - `ERRORS = 0`（零分镜标签残留、零原始斜杠网址、零严重 AI 套话开场/收尾、零超标报幕垫话）；
  - `WARNINGS` 逐条自诊（空心情绪修饰词、未翻译金融/AI 术语黑话 `JARGON_UNEXPLAINED`、连续 ≥ 3 个“的”字缠绕句、超过 38 字无标点超长句、预计时长严重超预算）；
  - 逐条反向核对稿中每一个日期、金额、倍率与型号是否与 `01_facts_brief.md` 100% 一致，确认无误后产出纯净定稿候选 `01_input/script_final.md`。

### Step 5：纯净提词稿定稿（🛑 人工审阅点 ②）
- 将零干扰的 `01_input/script_final.md` 交用户出声顺读确认（同时汇报总字数、预估口播时长与体检结果）。
- 用户微调后即**锁定文稿**；若用户修改了核心事实，同步更新 `facts_and_visuals.md`。

### Step 6：配音生产 + 本地强对齐 + 可选实证抓取与交接校验
- 阅读 [03_vo_and_handoff_contract.md](references/03_vo_and_handoff_contract.md)。
- **6A｜配音与词级强制对齐（单命令黄金链路，零联网下权重）**：
  - 直接运行单命令编排脚本 `scripts/produce_vo.py --project <project>`（一键串联 `lint --strict` → `gemini-tts` → `align_audiocpp.py` → `verify_handoff.mjs`）：
    - **路线 A（真人录音 / 已有配音）**：将 `voice.wav` 放入 `01_input/` 后传入 `--skip-tts`；如临场改词先回写校对 `script_final.md`。
    - **路线 B（TTS 原文合成）**：默认调用本机 **`gemini-tts`**（支持 `--voice 1` 本人复刻音色 / `--voice 2` Charon / `--voice 3` Charon温暖年轻版），按锁定 `script_final.md` 原字不改导出 `01_input/voice.wav`。
  - **本地 CUDA 免漂移强对齐（V3 双模引擎）**：`scripts/align_audiocpp.py` 严格按 `Qwen3-ForcedAligner` 在 `audio.cpp` 下的实测编码器上限（`1500 tokens × 80ms = 120s`）自动分流：**≤ 110s 单次直通 `--task align` 零切块**；**> 110s** 先用 `audio.cpp` 原生 `qwen3_asr + qwen3_asr.forced_aligner_model_path` 单命令跑出真实声学锚点，仅在句间静音处按 ≤ 95s 做极少次切块（3 分钟音频只切 1 刀），最后由 `--task align` 做原稿专词精对齐并自动校验全片最大偏差 ≤ 0.50s，**严禁按字数比例盲切块**。
- **6B｜可选实证素材检索与抓取（文稿锁死后按需启用，复用两大已装技能 + 10 秒防反爬切换纪律）**：
  - 整理核实数据与待采集清单至 `01_input/facts_and_visuals.md`；
  - **10 秒防反爬切换纪律**：抓取一手网页（如 `openai.com`）若遭遇 Cloudflare/人机校验或 >10 秒无响应，**严禁死等或尝试绕过**，立即切换至公开权威科技/财经信源（如 TechCrunch、Reuters、CNBC、SEC 公告页、官方博客镜像）完成截图。
  - 若本期为新闻复盘/商业评测类混编视频，在定稿后按需调用两大检索技能与本技能预处理工具将一手实证存入 `01_input/evidence/`：
    1. **`web-screenshot`**（`.agents/skills/web-screenshot/web_screenshot.py`）：`--timeout 15000` 按 `1920×1080` 精准截图；
    2. **`prep_evidence.py cookie`** + **`watch`**（`.agents/skills/watch/scripts/watch.py`）：若用户提供了粘贴的 YouTube Cookie，先用 `prep_evidence.py cookie` 自动反转义清洗（零明文打印）并预检 `yt-dlp` 的 Node/EJS 配置，再用 `watch.py` 拉取与裁切 3–8 秒实证镜头；
    3. **`prep_evidence.py sheet`**：将 `01_input/evidence/` 内全部截图与视频代表帧一键拼成 `evidence_sheet.png` 供快速复核。
- **交接终检**：运行标准包校验门禁，全绿后即可无缝移交 `hybrid-code-video`：
  ```powershell
  node "<skill>/scripts/verify_handoff.mjs" --dir "<project>/01_input"
  ```

---

## 三、核心脚本与预设集成技能速查

```powershell
# S_CSVO = 本技能目录/scripts
# 1. 文稿脱水与口播听觉体检
node "$S_CSVO/lint_script.mjs" --input "<project>/00_prep/03_draft.md" --target-min 3
node "$S_CSVO/lint_script.mjs" --input "<project>/01_input/script_final.md" --strict

# 2. Step 6A 一键黄金配音 + CUDA 免漂移强对齐 + 交接门禁（真人录音加 --skip-tts）
python "$S_CSVO/produce_vo.py" --project "<project>" --voice 1 --style "平直干脆、吐字清晰、节奏紧凑"
# 如仅重跑对齐：
python "$S_CSVO/align_audiocpp.py" --audio "<project>/01_input/voice.wav" --script "<project>/01_input/script_final.md" --out "<project>/01_input/words.json"

# 3. 可选实证素材抓取与预检（已集成在 .agents/skills/ 下）
python "$S_CSVO/prep_evidence.py" cookie --in "<raw_cookie.txt>"
python ".agents/skills/web-screenshot/web_screenshot.py" --url "<URL>" --devices "full_hd" --timeout 15000 --output "<project>/01_input/evidence"
python ".agents/skills/watch/scripts/watch.py" "<视频URL或本地路径>" --engine local --detail efficient [--cookies "<netscape_cookies.txt>"]
python "$S_CSVO/prep_evidence.py" sheet --dir "<project>/01_input/evidence"

# 4. 下游交接包完整性与词级对齐校验（无缝对接 hybrid-code-video）
node "$S_CSVO/verify_handoff.mjs" --dir "<project>/01_input"
```

---

## 四、按阶段必读参考目录

| 当前阶段 | 必读知识库 / 模板 | 解决什么问题 |
| :--- | :--- | :--- |
| Step 1–2 调研与大纲 | [01_fact_and_decoupling.md](references/01_fact_and_decoupling.md) · [facts_brief.template.md](assets/templates/facts_brief.template.md) · [outline.template.md](assets/templates/outline.template.md) | 题材分流查一手事实、防编造过时数据、把画面配图彻底解耦到定稿之后 |
| Step 3–4 成稿与脱水 | [02_crisp_spoken_style.md](references/02_crisp_spoken_style.md) | 吃透「平直干脆」三铁律、真实 2890→1769 字删改范例、黑名单与听觉替换表 |
| Step 5–6 配音与交接 | [03_vo_and_handoff_contract.md](references/03_vo_and_handoff_contract.md) | TTS/录音规范、中英专有名词词级对齐纠偏、对接 `hybrid-code-video` 的标准 `01_input/` 契约 |
