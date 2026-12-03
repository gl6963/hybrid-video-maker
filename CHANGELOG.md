# Changelog

All notable changes to **Hybrid Video Maker** (`crisp-script-vo` + `hybrid-code-video`) are documented here.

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
