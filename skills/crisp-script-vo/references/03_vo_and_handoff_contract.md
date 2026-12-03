# 03｜配音对齐与下游交接契约

本技能的终点，就是下游动画技能 `hybrid-code-video` 的唯一起点（Step 1）。交接包必须一次过审，零手工修补。

---

## 一、标准交接目录结构（`<project>/01_input/`）

```text
<project>/01_input/
├── script_final.md          # 锁定纯净提词稿（UTF-8 无 BOM，纯口播正文，零分镜标签）
├── voice.wav                # 真实配音（gemini-tts 或真人录音；口播模式为 rough.mp4）
├── words.json               # 0.01s 词级时间戳（本机 audio.cpp Qwen3-ForcedAligner 强对齐）
├── facts_and_visuals.md     # 核实数字、完整原始网址、可选实拍截图/录屏清单
└── evidence/                # （可选）由 web-screenshot 与 watch 抓回的一手报道截图与视频切片
```

---

## 二、本机黄金配音与对齐流水线（严禁重下 Whisper 权重）

### 1. 文案 → 音频（`gemini-tts`）
- **脚本路径**：`~/.gemini/config/skills/gemini-tts/scripts/gemini_tts.py`（或通过环境变量 `GEMINI_TTS_SCRIPT` 指定）
- **默认模型**：`gemini-3.8-flash-tts`（密钥位于 `~/.gemini/secrets/gemini_api_key`）
- **已存音色**：`--voice 1` / `--voice 2` / `--voice 3`（按本机 `gemini-tts` 配置）
- **真人录音路线**：若用户提供录音/粗剪口播 `voice.wav` 或 `rough.mp4`，直接跳过 TTS（传 `--skip-tts`），先以实际口播回校 `script_final.md`。

### 2. 音频 + 原稿 → 0.01s 词级时间戳（`audio.cpp` 本地推理）
- **本机二进制**：`audiocpp_cli`（通过环境变量 `AUDIOCPP_CLI`、`--cli` 或加入系统 `PATH` 自动发现，支持 CUDA/CPU）
- **推荐本地缓存双模型**（环境变量 `AUDIOCPP_ASR_MODEL` / `AUDIOCPP_ALIGNER_MODEL`）：
  - `Qwen3-ASR-1.7B-GGUF/qwen3-asr-1.7b-q8_0.gguf`（用于 >25s 长音频离线切块锚定）
  - `Qwen3-ForcedAligner-0.6B-GGUF/qwen3-forced-aligner-0.6b-q8_0.gguf`（GPU 130× 实时，0.01s 词级强对齐，无需联网下载任何模型）
- **真实编码上限与长音频免漂移机制**：`Qwen3-ForcedAligner-0.6B` 内嵌 `config.json` 中 `max_source_positions = 1500`（每音频 token `80ms`），因此在 `audio.cpp` 裸调 `--task align` 时真实单次硬上限为 **`120.0 秒`**（实测 `115s` 通过、`120s` 报错），**并非 30 秒**！`scripts/align_audiocpp.py`（V3）据此自动分流：1) **≤ 110 秒**单次直通零切块；2) **> 110 秒**先跑原生单命令 `qwen3_asr + qwen3_asr.forced_aligner_model_path`（支持任意时长）取得全片真实声学词时间，再按句间静音中点 ≤ 95s 极少次切块交 `--task align` 精对齐；3) **禁止静默盲切**，无 ASR 模型或 `--seed-words` 时直接报错退出。

### 3. 定稿后按需采集实证素材（预设集成双检索技能 + 10 秒防反爬纪律）
- **网页/公告/报道高清截图**：调用 `.agents/skills/web-screenshot/web_screenshot.py --timeout 15000`（复用本机 Chromium 缓存，支持 `--actions` 点击进入文章、滚动多屏抓取）。若目标官网触发人机校验或 >10s 超时，**严禁等待或绕过**，立即切换至公开权威媒体（TechCrunch/Reuters/CNBC/SEC）截图。
- **Cookie 清洗 + 新闻/采访视频看片与选段**：若用户粘贴了含 Markdown 转义符的 Cookie，先跑 `scripts/prep_evidence.py cookie --in <raw>` 自动反转义并补齐 `%APPDATA%\yt-dlp\config.txt`（零明文打印密钥），再调用 `.agents/skills/watch/scripts/watch.py` 抽帧看片裁段。
- **一键生成实证总览图**：跑 `scripts/prep_evidence.py sheet --dir <project>/01_input/evidence`，将所有截图与视频代表帧合成一张 `evidence_sheet.png` 供快速复核。

---

## 三、`words.json` 词级时间轴规范与专词纠偏

下游 `hybrid-code-video` 的 `audit-storyboard.mjs` 与动画卡点系统直接读取 `01_input/words.json`，必须严格遵守以下 Schema：

```json
{
  "duration": 28.5,
  "provenance": "script_final.md + Qwen3-ForcedAligner (term-corrected)",
  "words": [
    {"word": "谷歌", "start": 0.40, "end": 0.64},
    {"word": "Gemini 4", "start": 1.84, "end": 2.56}
  ],
  "segments": [
    {
      "id": "s01",
      "text": "谷歌最近密集更新了 Gemini 4 系列模型……",
      "start": 0.40,
      "end": 14.80
    }
  ]
}
```

### 强制校验要点
1. **禁止瞎猜时间**：`provenance` 必须标明真实的对齐引擎（如 `Qwen3-ForcedAligner`、`WhisperX`、`Faster-Whisper`），严禁靠字数均分伪造 `words.json`；
2. **专有名词原子合并与纠偏**：ASR/对齐工具常把英文词拆碎或拼错（如把 `Antigravity` 拆成 `anti` + `gravity`，或把 `Paid Pro` 识别成 `pay pro`）。必须对照 `script_final.md` 将关键英文/数字词合并还原为一个原子词条，时间区间取首词 `start` 到末词 `end`；
3. **时间单调与边界检查**：
   - 每个词满足 `0 <= start <= end <= duration + 0.1`；
   - 相邻词 `start` 单调不减；
   - `segments` 按句覆盖完整文稿，方便下游字幕切分与分段。

---

## 四、交接前最后一道门禁

在宣布前置阶段完成、移交下游 `hybrid-code-video` 之前，必须运行：

```powershell
node "<skill>/scripts/lint_script.mjs" --input "<project>/01_input/script_final.md" --strict
node "<skill>/scripts/verify_handoff.mjs" --dir "<project>/01_input"
```

两项均返回 `PASS`（退出码 `0`）后，直接交付 `01_input/` 给下游。
