# Hybrid Video Maker

[![Agent Skills](https://img.shields.io/badge/Agent_Skills-Standard-blue)](https://agentskills.io)
[![Skills](https://img.shields.io/badge/Skills-2_Decoupled_Modules-brightgreen)](#repository-structure)
[![Version](https://img.shields.io/badge/version-1.3.2-informational)](./CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

一套解耦的上下游 **Agent Skills** 生产套件，覆盖从**「选题调研 → 去 AI 味干货口播定稿 → 0.01s 词级强制对齐」**到**「多要素代码动画（HTML/CSS + SVG 可动机构 + Three.js 局部真 3D + Canvas 粒子）→ 双硬门禁质检 → 精确帧数总装与双 4K 封面交付」**的完整端到端视频工程流水线。

---

## 核心架构（上下游解耦）

```mermaid
flowchart LR
  A["选题 / 粗想法"] --> B["上游：crisp-script-vo"]
  subgraph UP["Upstream: crisp-script-vo"]
    B1["① 一手事实核验"] --> B2["② 骨架大纲 (审①)"]
    B2 --> B3["③ 平直干脆体成稿"]
    B3 --> B4["④ lint_script 自动脱水/术语体检"]
    B4 --> B5["⑤ 纯净提词稿定稿 (审②)"]
    B5 --> B6["⑥ produce_vo 配音 + 0.01s 词级强对齐"]
  end
  B --> UP
  UP --> H["标准交接包 01_input/<br/>script_final.md · voice.wav · words.json · evidence/"]
  H --> DOWN
  subgraph DOWN["Downstream: hybrid-code-video"]
    C1["① 锁时基与 SHA-256 账本"] --> C2["② 双源对标快拍 + 真部件试动 (审①)"]
    C2 --> C3["③ 四问因果剧本与门禁 (审②)"]
    C3 --> C4["④ 首批 seg_01 先行锁风格"]
    C4 --> C5["⑤ 并行分段编码 + stillness/确定性/QA"]
    C5 --> C6["⑥ assemble 精确帧数总装 + 双 4K 封面 (审③)"]
  end
  DOWN --> OUT["成片交付<br/>1080p/4K MP4 · Master SRT · 双 4K 封面 · 可复现源码"]
```

---

## 包含技能

| 技能 | 角色 | 核心能力与工程亮点 |
| :--- | :--- | :--- |
| **[`crisp-script-vo`](./skills/crisp-script-vo/SKILL.md)** | 上游内容与时基封装总控 | 事实核验先于成稿、零分镜标签纯净提词稿、零依赖 `lint_script.mjs`（检 AI 腔 / 报幕垫话 / 未翻译黑话 `JARGON_UNEXPLAINED` / 听觉气口）、离线 `Qwen3-ASR + Qwen3-ForcedAligner` 0.01s 零漂移词级强对齐、`verify_handoff.mjs` 交接门禁 |
| **[`hybrid-code-video`](./skills/hybrid-code-video/SKILL.md)** | 下游代码动画与总装总控 | SHA-256 段落哈希账本（局部修改仅重验受影响段落）、**817 开源风格总库与 6 维真像素 Visual DNA 分析 `_probe_posters.py` + `sync_catalog.mjs`（默认锁死 532 条 100% 含可直下 `.mp4` 原片）+ 双轴三方向匹配拼板 `match_styles.mjs`（Pillow 安全解帧动态 WebP）+ 拍板后按需原片物理拆解 `fetch_ref_video.mjs`**、首批先行 + 多分段并行隔离架构、反卡片器物词典 + 四问因果节拍表、内置自包含 `scripts/runtime/`（确定性渲染 / 静止度门禁 / 9 项广播级 QA / 双 4K 封面）、两遍 `-14.0 LUFS` 机械拟音终混 `mech-sfx.py`、精确帧数无漂移总装 `assemble.mjs` |

---

## 目录结构（标准 Agent Skills 规范）

```text
hybrid-video-maker/
├── .claude-plugin/
│   ├── marketplace.json               # Claude Code / Plugin Marketplace 发现清单
│   └── plugin.json                    # 插件元数据
├── skills/
│   ├── crisp-script-vo/               # 上游：干货口播成稿与词级时基封装技能
│   │   ├── SKILL.md
│   │   ├── assets/templates/          # 调研简报与大纲模板
│   │   ├── references/                # 事实解耦、平直干脆体与交接契约
│   │   └── scripts/                   # lint_script / produce_vo / align_audiocpp / prep_evidence / verify_handoff
│   └── hybrid-code-video/             # 下游：多要素连续讲解动画总控技能
│       ├── SKILL.md
│       ├── assets/
│       │   ├── starter/               # hybrid-stage.js / motion-kit.js / mech-sfx.py
│       │   └── templates/             # DESIGN / storyboard / segment_task 模板
│       ├── references/                # 反卡片词典 / 连续空间运镜 / 六层舞台 / 五层自诊 / 双源对标
│       └── scripts/
│           ├── _probe_posters.py      # Pillow 封面真像素分析（画幅/明暗/色温）+ 动态 WebP 安全抽帧
│           ├── sync_catalog.mjs       # 免登录同步三大开源仓库 817 风格总库与 6 维 Visual DNA（标记 532 条可直下原片）
│           ├── match_styles.mjs       # 内容 × 6 维视觉 DNA 双轴匹配、硬过滤与 9 宫格真图拼板
│           ├── fetch_ref_video.mjs    # 按需下载选中原片 MP4 + sheet/grid/heat 物理拆解
│           ├── ledger.mjs             # SHA-256 段落哈希账本、QA 报告信任链与分批门禁
│           ├── build_repair_ticket.mjs # QA 失败外科手术式返修工单生成器（口播/剧本/3帧条 + 3次熔断）
│           ├── audit-storyboard.mjs   # 四问剧本前置门禁（PASS / PASS_WITHOUT_ALIGNMENT 双态）
│           ├── assemble.mjs           # 精确帧数总装 + 接缝图 + 两遍响度 + Master SRT + QA
│           └── runtime/               # 完全自包含运行时（render / inspect / stillness / cover / audio / lib）
├── .env.example                       # 可选本机工具路径环境变量模板
├── install.ps1                        # Windows 一键安装脚本
├── install.sh                         # macOS / Linux 一键安装脚本
├── CHANGELOG.md
├── LICENSE
└── README.md
```

---

## 快速安装

### 方式 1：使用 `skills` CLI（支持 Antigravity / Claude Code / Codex / Cursor / OpenCode）

```bash
npx skills add gl6963/hybrid-video-maker
```

### 方式 2：Claude Code Plugin Marketplace

```text
/plugin marketplace add gl6963/hybrid-video-maker
/plugin install hybrid-video-maker@hybrid-video-maker
```

### 方式 3：克隆仓库并运行一键安装脚本

```powershell
# Windows (PowerShell) — 默认安装至 ~/.agents/skills/
git clone https://github.com/gl6963/hybrid-video-maker.git
cd hybrid-video-maker
.\install.ps1

# 或安装至指定项目工作区
.\install.ps1 -Target "D:\your-workspace\.agents\skills"
```

```bash
# macOS / Linux
git clone https://github.com/gl6963/hybrid-video-maker.git
cd hybrid-video-maker
./install.sh
```

---

## 运行依赖与环境配置

### 基础依赖（必需）
- **Node.js ≥ 18**（用于账本、体检、确定性渲染、静止度门禁与精确帧数总装）
- **Python ≥ 3.10**（仅需标准库，用于配音编排、强对齐与机械拟音合成）
- **FFmpeg / FFprobe**（已加入系统 `PATH`）
- **Playwright + Chromium**（供 `scripts/runtime/render.mjs` 与 `cover.mjs` 确定性出帧）：
  ```bash
  npm i -g playwright && npx playwright install chromium
  ```

### 可选加速与实证集成（按需配置）
参考 [`.env.example`](./.env.example) 按需配置环境变量：
- **`audio.cpp` 本地 GPU 强对齐**（`AUDIOCPP_CLI`、`AUDIOCPP_ALIGNER_MODEL`、`AUDIOCPP_ASR_MODEL`）：搭配 `Qwen3-ASR-1.7B-GGUF` 与 `Qwen3-ForcedAligner-0.6B-GGUF`，100% 离线高速产出 0.01s 词级时间戳。
- **`gemini-tts` 本机配音脚本**（`GEMINI_TTS_SCRIPT`）：未配置或使用真人录音时，直接向 `produce_vo.py` 传 `--skip-tts`。
- **可选伴随检索技能**：若需在定稿后自动抓一手网页高清截图或新闻视频切片，可搭配安装 `web-screenshot` 与 `watch` 技能。

---

## 核心脚本速查

### 上游 `crisp-script-vo`

```powershell
# 1. 文稿脱水 + AI 腔 + 术语黑话体检
node skills/crisp-script-vo/scripts/lint_script.mjs --input <project>/01_input/script_final.md --strict

# 2. 一键配音 + 本地强对齐 + 交接包校验（真人录音加 --skip-tts）
python skills/crisp-script-vo/scripts/produce_vo.py --project <project> --voice 1

# 3. 可选：Cookie 清洗与实证素材总览图
python skills/crisp-script-vo/scripts/prep_evidence.py cookie --in <raw_cookie.txt>
python skills/crisp-script-vo/scripts/prep_evidence.py sheet --dir <project>/01_input/evidence
```

### 下游 `hybrid-code-video`

```powershell
# 1. 建账、817+ 开源总库选品看真图与选中原片物理拆解
node skills/hybrid-code-video/scripts/ledger.mjs init <project> --mode pure
node skills/hybrid-code-video/scripts/sync_catalog.mjs
node skills/hybrid-code-video/scripts/match_styles.mjs --script <project>/01_input/script_final.md --out <project>/qa/style_candidates
node skills/hybrid-code-video/scripts/fetch_ref_video.mjs --ids "lemo:caption-news" --out <project>/02_design/ref_analysis

# 2. 前置四问剧本门禁
node skills/hybrid-code-video/scripts/audit-storyboard.mjs --storyboard <project>/02_design/storyboard.md --words <project>/01_input/words.json

# 3. 两遍精确响度机械拟音 + 确定性渲染 + 双硬门禁（静止度 + 9 项广播级 QA）
python <project>/shared/mech-sfx.py --voice <seg>/audio/voice.wav --cues <seg>/sfx_cues.json --out <seg>/audio/final.wav
node skills/hybrid-code-video/scripts/runtime/render.mjs <seg> --determinism --size 1920x1080
node skills/hybrid-code-video/scripts/runtime/render.mjs <seg> --out <seg>/out.mp4 --size 1920x1080 --fps 30 --workers 3 --audio <seg>/audio/final.wav --crf 16
node skills/hybrid-code-video/scripts/runtime/stillness.mjs --video <seg>/out.mp4 --out <seg>/qa/stillness --benchmark ep08-d07-v04
node skills/hybrid-code-video/scripts/runtime/inspect.mjs qa <seg>/out.mp4 --out <seg>/qa/tech --expect-size 1920x1080 --expect-fps 30 --expect-duration <sec> --audio required

# 4. 精确帧数一键总装（接缝图 + 两遍 -14 LUFS + Master SRT + 9/9 QA）与双 4K 封面
node skills/hybrid-code-video/scripts/assemble.mjs --project <project>
node skills/hybrid-code-video/scripts/runtime/cover.mjs <project>/cover.html --out <project>/out --name <slug> --guides
```

---

## License

[MIT](./LICENSE) © 2026 [gl6963](https://github.com/gl6963)
