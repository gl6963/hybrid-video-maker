# Changelog

All notable changes to **Hybrid Video Maker** (`crisp-script-vo` + `hybrid-code-video`) are documented here.

## [2.1.0] - 2026-12-05

### Added
- **Content-Driven `5 + 5` Dual-Primary Selection Matrix (`SKILL.md` + `references/06_设计流派词典与反默认红线.md`)**: Replaced random reference pairing with content-derived `D1`–`D5` direction presets → targeted `V1`–`V5` (817+ online direct-MP4 catalog) × `M1`–`M5` (commercial MG styleframes with movability screening) + explicit vertical & horizontal multi-reference interaction recipes.
- **Three-Tier Human Confirmation Flow Governance (`scripts/ledger.mjs`)**: Added `--flow <standard|express-2|express-3>` and `set-flow` command:
  - `express-2` (2 mandatory human checkpoints: Step 2A recipe lock + Step 6 final 1× watch/listen `picture-lock`, while still hard-enforcing all 5 technical QA gates);
  - `express-3` (3 mandatory checkpoints for 5–20 min long tutorials: adds Step 5 `seg_01` 30s pilot sign-off);
  - `standard` (full 5-checkpoint commercial review).
- **Post-Render 3-Tier Adaptive AI Music BGM Prompt Engine (`scripts/gen_bgm_prompt.mjs`)**: Automatically inspects the finished master video's `ffprobe` duration `T`, `DESIGN.md` visual sonic profile, `words.json` real speech WPM, and `stillness.json` motion vitality, with built-in copyright artist/song sanitizer and 3 automatic duration tiers (≤180s single-generation model limit):
  - **Tier A (`T ≤ 175s`)**: Exact-to-the-second (`T + 3s`) natural Chinese prompt with 3–4 emotional progression arcs;
  - **Tier B (`175s < T ≤ 600s`)**: BPM bar-aligned ~2:00 seamless-loop prompt;
  - **Tier C (`T > 600s`)**: 3-act same-BPM/same-timbre seamless-loop suite (`Loop A/B/C`) + auto-generated `*_bgm_chapters.json` manifest.
- **Seamless Crossfade Loop & Multi-Chapter BGM Mastering (`scripts/assemble.mjs`)**: Added `--bgm-loop`, `--bgm-xfade <sec>`, and `--bgm-map <chapters.json>` using FFmpeg triangular equal-power `acrossfade` chains (eliminating harsh `aloop` jump cuts) before vocal sidechain ducking and two-pass `-14.0 LUFS` mastering.
- **Automated Test Suite G (`tests/level1-engineering.test.mjs`)**: Expanded Level-1 engineering tests to **26/26 PASS** covering `express-2`/`express-3` gates, 3-tier BGM routing, chapter manifest generation, and copyright reference sanitization.

## [2.0.0] - 2026-12-05

### Added
- **Upper Director & Process Governance Layer (WP1 + WP3 + WP6)**:
  - **Dual-Track Visual Referencing & Anti-Default Redlines**: Added `references/06_设计流派词典与反默认红线.md` (5 orthogonal visual families + explicit ban on default dark-blue neon dashboard clichés) and `scripts/save_ref_image.mjs` (local commercial MG reference capture with magic-byte validation, `refs_board.png` stitching, and mandatory movability/decomposability screening).
  - **Structured Benchmark Clip Contracts (`benchmarks/INDEX.json` + `assets/templates/benchmark_contract.template.md` + `scripts/register_benchmark.mjs`)**: Preloaded empirical motion benchmarks (`opus55-ep10-60s`, `ep08-d07-v04`, `ep05-d03-b-v4`) separating explicit **borrow** vs **do-not-borrow** traits.
  - **Three-Tier Governance & `WeakMap` Process Audit (`scripts/audit-process.mjs` + `hybrid-stage.js`)**: Separated rules into **Tier 1 Hard Gates** (`>=22px` non-decor font floor, self-hosted fonts only, `WeakMap` draw-provenance anti-forgery verification, D1 hard-swap detection), **Tier 2 Recommended Diagnostics** (action-object coverage, camera zoom/travel vitality, constant-speed cruising, physics primitive hits, honest `visibility: "unknown"` boundary for Three.js), and **Tier 3 Per-Project Style Preferences**.
  - **Three-State Honest Verification Ledger (`scripts/ledger.mjs` schema `2.0`)**: Strictly separated `technical` / `agentReview` (`record-review`, keeping `continuous1xPlayback: "not-assessed"`) / `humanApproval` (explicitly rejecting `--actor agent` self-signing), plus per-segment `route` & `novelty` (`reusable` / `new_type` / `high_risk`) staged piloting.
  - **4-Bucket Rework Evolution Loop**: Added `assets/templates/postmortem.template.md` to route rework into tooling/primitives, rule pruning, or benchmark additions instead of prompt bloat.
- **GSAP 3.15 × Disney 12 Principles & Tactile Motion Engine (WP2)**:
  - Vendored offline **`gsap@3.15.1`** ESM suite (`assets/starter/vendor/gsap/`: `CustomEase`, `CustomBounce`, `CustomWiggle`, `MorphSVGPlugin`, `DrawSVGPlugin`, `MotionPathPlugin`, `SplitText`, `Flip`, `Physics2DPlugin`) and created `assets/starter/gsap-director.js` (`seek(t)` deterministic timeline driver + pre-registered `tv.camera / tv.burst / tv.anticipate / tv.stamp` role curves + `events.json` audit bridge).
  - Upgraded `assets/starter/motion-kit.js` with `burstHold`, `microTilt`, `brakeTilt`, `staggerWave`, `morphPose`, `cubicPath`, `splinePath`, `createScreenArcMap`, `handoffCamera`, and live telemetry counters.
  - Added `assets/starter/tactile-kit.js` (procedural warm paper texture, torn-paper edges, masking tape corners, distressed ink stamps, red-string kraft tags, retro 3-gauge panels, and optional 4-state `drawReactiveBadge`) and `references/07_迪士尼十二原则与GSAP编排手册.md`.
  - Added self-hosted font pool scaffold (`assets/fonts/fonts.css`, `Inter` & `JetBrainsMono` `.woff2`, offscreen font preloader).
- **Quad-Hybrid Multimodal & Post-Lock BGM Pipeline (WP4 + WP5)**:
  - Added `scripts/prep_aigc_clip.mjs` to convert 3–5s AI videos/stills into deterministic `frames/%04d.jpg` sequences (`POOL_3_AIGC`, 0.00% `--determinism` diff) and build style-locked prompts from `DESIGN.md`.
  - Added `scripts/gen_bgm_prompt.mjs` to generate bilingual, frame-accurate BGM director prompts (BPM, key, instrumentation, vocal/2k–4kHz exclusion, dynamic energy timeline, and speech pause windows) after Picture Lock.
  - Upgraded `scripts/assemble.mjs` with automatic `60fps`/`30fps` detection and `--bgm` FFmpeg `sidechaincompress` vocal-ducking mixdown prior to two-pass `-14.0 LUFS` mastering.

### Fixed
- **Windows `Gyan.FFmpeg 9.1` `drawtext` Multi-Frame Crash (`scripts/runtime/inspect.mjs`)**: Added automatic stamp-free fallback in `makeSheet` / `stripTile` so 9/9 QA completes reliably on Windows without manual FFmpeg swapping.
- **Segment Relative Asset Mounting (`scripts/runtime/lib/browser.mjs`)**: Automatically mounts project-root `/shared/`, `/01_input/`, and `/02_design/` when serving `segments/seg_XX`, fixing HTTP 404s for `../../shared/` imports during rendering and process auditing.
- **Raised Mobile Readability Floor (`scripts/runtime/render.mjs` + `stillness.mjs`)**: Raised `--text-check` `TINY` threshold to `22px` (`0.0204 * H`), added `opus55-ep10-60s` benchmark curve, and added Tier 2 pseudo-motion warning for low-stillness / low-burst-peak drift.

## [1.3.2] - 2026-12-04

### Added
- **Surgical QA Repair Ticket Loop & 3-Strike Circuit Breaker (`build_repair_ticket.mjs` + `ledger.mjs`)**:
  - Added `skills/hybrid-code-video/scripts/build_repair_ticket.mjs` to close the detection-to-repair feedback loop: parses exact failing windows from `stillness.json` / `determinism.json` / `tech-qa.json` / `text.json`, slices matching spoken lines from `words.json`, pulls the segment's highlight/fail-criterion/matching beat rows from `storyboard.md`, optionally extracts a 3-frame diagnostic strip (`start/mid/end`) via `ffmpeg`, computes explicit non-failing **Preserve List** windows, and emits `repair_ticket.md` + `repair_ticket.json`.
  - Wired `ledger.mjs record-qa` to automatically trigger `buildRepairTicket()` on any QA failure, track consecutive repair attempts in `repair_history.json`, and trip a 3-strike circuit breaker (`CIRCUIT_BREAKER_TRIPPED`, exit code `3`) to force coordinator escalation back to Layer 1 instead of infinite curve tweaking.
  - Expanded `tests/level1-engineering.test.mjs` with **Suite E** (now **18/18** automated tests).

## [1.3.1] - 2026-12-04

### Fixed
- **Ledger Render-Input Dependency Completeness (`ledger.mjs` schema `1.2`)**:
  - Included `wordsHash`, recursive `sharedHash` (`<project>/shared/`), and recursive segment `codeHash` (`segments/seg_XX/`) in `effectiveInputHash`, preventing stale videos or outdated QA approvals from surviving edits to `words.json`, `index.html`, or shared components while preserving strict per-segment isolation.
- **Cryptographic QA Report Trust Chain (`ledger.mjs` + `runtime/render.mjs` + `stillness.mjs` + `inspect.mjs`)**:
  - Updated `render.mjs --determinism`, `stillness.mjs`, and `inspect.mjs qa` to emit hashed JSON reports (`entryHash` / `videoHash`).
  - Hardened `ledger.mjs record-qa` to reject bare `--determinism pass` / `--tech pass` strings by default and verify that all three report hashes match the current `index.html` and `out.mp4`.
- **Dual Pass State for Storyboard Auditing (`audit-storyboard.mjs`)**:
  - Distinguished `PASS` (corpus-verified anchors) from `PASS_WITHOUT_ALIGNMENT` (when `--words`/`--script` is omitted), plus optional `--require-alignment` hard enforcement.
- **Motion Math Boundary Guards (`motion-kit.js`)**:
  - Added `t1 > t0` `RangeError` guard in `drop()`, `dur > 0` guard in `bump()`, critically/over-damped `zeta >= 1` & `omega <= 0` safety in `dampedStep()`, and `maxAbs` clamping in `respond()`.

### Added
- **Headless Visual Primitives & Per-Project Visual Kit Contract (`hybrid-stage.js` + `motion-kit.js` + `SKILL.md`)**:
  - Added style-agnostic headless primitives without coupling appearance: `drawSvgPath()` (WeakMap-cached path length), `sampleSvgPath()` (point + tangent angle), `pinDomToWorld()` (drift-free world-to-screen HUD pinning), and `createCameraRig()` (declarative follow-camera track).
  - Formalized the per-project `<project>/shared/props.js` contract in `SKILL.md` and `segment_task.template.md` (tracked automatically by `ledger.mjs`).
- **Level-1 Automated Engineering Test Suite (`tests/level1-engineering.test.mjs`)**:
  - Added a zero-dependency 15-test Node suite verifying ledger cascading invalidation, QA hash trust chain, storyboard dual pass states, motion guards, and headless stage primitives.

## [1.3.0] - 2026-12-04

### Added
- **6-Dimensional Visual DNA & Real-Pixel Poster Analyzer (`_probe_posters.py` + `sync_catalog.mjs` schema `1.3.1`)**:
  - Added `skills/hybrid-code-video/scripts/_probe_posters.py` (Pillow-based) to measure true cover pixel dimensions, aspect ratio (`16:9` / `9:16` / `1:1`), background brightness (`light-paper` / `crisp-white` / `dark` / `mid`), color temperature (`warm` / `cool` / `mono` / `vivid` / `neutral`), and saturation across all **817** open-source styles, permanently cached in `~/.cache/hybrid-code-video/visual_metrics_cache.json`.
  - Added `to-png` representative-frame extraction in `_probe_posters.py` so animated WebP covers from `mg-styles-15` render crisply in `candidates_board.png` without blank placeholder tiles.
- **Verified Direct-MP4 Guarantee (`has_direct_video`)**:
  - Audited all 817 catalog video URLs and discovered that while `lemo-opuscar` (99/99) and `mg-styles-15` (15/15) are 100% downloadable MP4s, `awesome-opus5-5` splits into **418 hosted MP4s** (non-null `skillry_url`) and **285 prompt+poster-only entries** (`/_prompts/`, HTTP 404).
  - `sync_catalog.mjs` now tags `has_direct_video` (`532` verified MP4s total), and `match_styles.mjs` enforces `has_direct_video` by default (override with `--allow-prompt-only`) so every candidate on the 9-grid board is guaranteed downloadable in Step 2B.

### Improved
- **Dual-Axis Visual Matching & De-Biased Scoring (`match_styles.mjs`)**:
  - Upgraded from content-keyword matching to orthogonal **Content × Visual Design (Ground × Temp × Form × Register)** matching with hard global filters (`--aspect 16:9`, `--exclude-register`, `--exclude-form`, `--ground`, `--temp`) and director-customizable 3-direction rows (`--track-a/b/c`, `--tracks-json`).
  - Reduced legacy source-privilege bonus (`+5.0/+4.5` → `+1.0` tie-breaker), added regex word boundaries (`\bpaper\b`, `\bink\b`, `\bbook\b`) to eliminate substring false positives (e.g. `wallpaper` / `link` / `Distilbook`), and routed SaaS product hype teasers / ad promos cleanly into `ui-hud` so they do not pollute editorial/humanities boards.
- **Strict Step 2A Human Approval Gate (`SKILL.md` + `05_开源总库选型与原片拆解.md`)**:
  - Codified two hard rules: agents must visually present `candidates_board.png` inline in a UserFacing Artifact alongside the curated 3-option proposal card, and must **hard-stop** before invoking `fetch_ref_video.mjs` until the user explicitly approves a selection.

## [1.2.0] - 2026-12-03

### Added
- **Unified 817+ Open-Source Style Catalog & Reference Deconstruction Pipeline (Step 2A Overhaul)**:
  - `skills/hybrid-code-video/scripts/sync_catalog.mjs`: Zero-login, zero-cookie aggregator syncing **817** open-source code-video styles (`lemomo-ai/lemo-opuscar` 99 + `vincentwei1021/mg-styles-15` 15 + `yihui-dev/awesome-opus5-5-videos` 703) with full prompts/specs, `poster_url`, and direct `.mp4` `video_url` into local `~/.cache/hybrid-code-video/style_catalog.json` in ~2 seconds.
  - `skills/hybrid-code-video/scripts/match_styles.mjs`: 5-dimensional script profiler (`density`, `narrative`, `mood`, `evidence`, `render_tier`) scoring all 817 styles across **3 deliberately differentiated tracks** (`A: exact-fit`, `B: editorial-twist`, `C: lightweight-code`) and stitching only the 9 shortlisted high-res posters into a labeled `candidates_board.png`.
  - `skills/hybrid-code-video/scripts/fetch_ref_video.mjs`: On-demand downloader for user-approved reference `.mp4` + full `STYLE.md`/`prompt`, automatically running bundled `runtime/inspect.mjs` (`sheet` 24-cell contact sheet, `grid --strips` cut/transition cadence, `heat` motion-area heatmap) to emit measured design specs (`deconstruct_summary.md`).
  - `skills/hybrid-code-video/references/05_开源总库选型与原片拆解.md`: New Step 2A specification.

### Removed
- Retired legacy `list_local_refs.mjs`, `snap_galleries.mjs`, and `05_双源对标选型与基因拆解.md` (fully superseded by the unified open-source catalog + on-demand video deconstruction workflow).

## [1.1.2] - 2026-12-03

### Improved
- **Punctuation-Aware Natural Subtitle Line Breaking (`hybrid-stage.js` + `assemble.mjs`)**:
  - Upgraded both `buildSubtitlesFromWords()` and `generateSrtFromWords()` to split captions along original `segments` punctuation boundaries first, merge short adjacent clauses within `maxChars` (`<= 20`) when below `pauseGap`, and apply balanced natural-boundary splitting for oversized clauses — eliminating mid-word breaks (e.g., splitting multi-character terms) and 1–2 character orphan lines while preserving exact acoustic word timestamps.

## [1.1.1] - 2026-12-03

### Fixed
- **Root Cause of Subtitle-Audio Desync (`align_audiocpp.py` V3)**:
  - Corrected audio encoder ceiling to the true measured `audio.cpp` limit (`max_source_positions = 1500` × `80ms` = `120.0s`, verified `115s PASS` / `120s FAIL`).
  - Audio `<= 110.0s` now executes as a **single direct `--task align` pass** with zero chunking (~1.2s).
  - Audio `> 110.0s` runs a single native `audio.cpp` `qwen3_asr + qwen3_asr.forced_aligner_model_path` anchor pass (`return_timestamps=true`, `clamp_timestamps_to_audio=true`), cuts strictly at inter-sentence silence midpoints (`<= 95s` per chunk, e.g. only 1 cut for 165s), and refuses silent character-ratio blind chunking unless explicitly overridden (`--allow-ratio-fallback`).
- **Single Source of Truth Subtitles (`hybrid-stage.js`)**:
  - Added `buildSubtitlesFromWords()` and `loadSubtitlesFromWordsUrl()` to `skills/hybrid-code-video/assets/starter/hybrid-stage.js` and updated `SKILL.md` + `segment_task.template.md` to forbid hand-copied hardcoded `SUBS` arrays in segment HTML.

## [1.1.0] - 2026-12-03

### Added
- **Repository Packaging**: Unified upstream (`crisp-script-vo`) and downstream (`hybrid-code-video`) into a standard Agent Skills repository with `.claude-plugin/marketplace.json`, `.claude-plugin/plugin.json`, `install.ps1`, `install.sh`, `.env.example`, and MIT `LICENSE`.
- **`crisp-script-vo` Upgrades**:
  - `scripts/produce_vo.py`: Single-command Step 6A orchestration (`lint --strict` → TTS / `--skip-tts` → CUDA forced alignment → handoff verification).
  - `scripts/align_audiocpp.py`: Offline acoustic silence chunking + `Qwen3-ASR-1.7B` anchor matching + `Qwen3-ForcedAligner-0.6B` 0.01s word-level alignment for drift-free long-form audio.
  - `scripts/lint_script.mjs`: Added `JARGON_UNEXPLAINED` rule to flag untranslated finance/AI jargon without adjacent plain-language explanations.
  - `scripts/prep_evidence.py`: Zero-leak Markdown-escaped Netscape cookie sanitizer + `yt-dlp` config preflight (`cookie`) and evidence contact sheet generator (`sheet`).
- **`hybrid-code-video` Upgrades**:
  - `scripts/runtime/`: Fully self-contained deterministic rendering, broadcast QA, anti-PPT stillness gating (`stillness-profiles.json`), audio analyzer, and dual 4K cover generator (zero external skill dependencies).
  - `scripts/snap_galleries.mjs`: 15-second hard-timeout online benchmark gallery capture and contact-board stitching.
  - `scripts/assemble.mjs`: Exact-frame-count master assembler (`frame_count === duration * fps`) with cross-segment seam contact sheets (`seams_sheet.png`), two-pass `-14.0 LUFS` audio mastering, Master `.srt` generation, and automated 9/9 QA verification.
  - `assets/starter/mech-sfx.py`: Two-pass EBU R128 + closed-loop transient peak limiting mechanical SFX synthesizer and vocal mixer.

### Fixed
- **Windows `inspect.mjs` Fontconfig Error**: Automatically resolves system font or degrades `drawtext` cleanly so passing all 9 technical QA checks exits with code `0`.
- **Windows `ffmpeg` MP4 `-c:v copy` Audio Remux Deadlock**: Eliminated via exact two-pass `mech-sfx.py`, re-encoded exact-frame `assemble.mjs`, and explicit anti-deadlock redlines in `segment_task.template.md`.
- **Cross-Platform Portability**: Replaced machine-specific hardcoded paths with environment variables (`AUDIOCPP_CLI`, `AUDIOCPP_ALIGNER_MODEL`, `AUDIOCPP_ASR_MODEL`, `GEMINI_TTS_SCRIPT`) and `~` resolution.
