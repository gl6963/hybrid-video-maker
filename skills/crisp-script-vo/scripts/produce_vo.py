#!/usr/bin/env python3
"""
produce_vo.py — Step 6A 单命令闭环：gemini-tts 合成 → 本地 CUDA 强对齐 → 下游交接包校验。
支持 --skip-tts 直接复用真人录音或已合成的 01_input/voice.wav。

用法:
  python produce_vo.py --project <project_dir> [--voice 1] [--style "平直干脆、吐字清晰、节奏紧凑"] [--skip-tts]
"""

import argparse
import os
import subprocess
import sys
from pathlib import Path

SKILL_SCRIPTS = Path(__file__).resolve().parent
DEFAULT_TTS_SCRIPT = Path(
    os.environ.get("GEMINI_TTS_SCRIPT")
    or (Path.home() / ".gemini" / "config" / "skills" / "gemini-tts" / "scripts" / "gemini_tts.py")
).expanduser()


def run_step(label: str, cmd: list[str]):
    print(f"\n=== [{label}] ===")
    print("  $", " ".join(cmd))
    res = subprocess.run(cmd)
    if res.returncode != 0:
        raise SystemExit(f"[FAIL] {label} exited with code {res.returncode}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--project", required=True, help="项目根目录（包含 01_input/script_final.md）")
    ap.add_argument("--script", default=None, help="自定义文稿路径（默认 <project>/01_input/script_final.md）")
    ap.add_argument("--audio", default=None, help="自定义音频路径（默认 <project>/01_input/voice.wav）")
    ap.add_argument("--words-out", default=None, help="自定义词级时间轴输出（默认 <project>/01_input/words.json）")
    ap.add_argument("--voice", default="1", help="gemini-tts 音色编号（1=My Persona, 2=Charon, 3=Charon年轻版）")
    ap.add_argument("--style", default="平直干脆、吐字清晰、节奏紧凑、自然新闻评论口吻", help="gemini-tts 朗读风格指令")
    ap.add_argument("--tts-script", default=str(DEFAULT_TTS_SCRIPT))
    ap.add_argument("--backend", default="cuda", help="audio.cpp 推理后端（默认 cuda）")
    ap.add_argument("--skip-tts", action="store_true", help="跳过 TTS 合成，直接使用已有的 voice.wav（真人录音或重对齐）")
    ap.add_argument("--skip-lint", action="store_true", help="跳过 script_final.md 严格体检")
    ap.add_argument("--no-asr", action="store_true", help="关闭离线 Qwen3-ASR 切块锚定")
    args = ap.parse_args()

    proj = Path(args.project).resolve()
    input_dir = proj / "01_input"
    script_p = Path(args.script).resolve() if args.script else input_dir / "script_final.md"
    audio_p = Path(args.audio).resolve() if args.audio else input_dir / "voice.wav"
    words_p = Path(args.words_out).resolve() if args.words_out else input_dir / "words.json"

    if not script_p.exists():
        raise SystemExit(f"[ERROR] 找不到定稿文稿: {script_p}")

    if not args.skip_lint:
        run_step("1/4 文稿严格体检 (lint_script.mjs --strict)", [
            "node", str(SKILL_SCRIPTS / "lint_script.mjs"),
            "--input", str(script_p), "--strict"
        ])

    if not args.skip_tts:
        tts_p = Path(args.tts_script)
        if not tts_p.exists():
            raise SystemExit(f"[ERROR] 未找到本机 gemini_tts.py: {tts_p}")
        audio_p.parent.mkdir(parents=True, exist_ok=True)
        run_step("2/4 本机 gemini-tts 合成配音", [
            sys.executable, str(tts_p), "speak",
            "--file", str(script_p),
            "--voice", str(args.voice),
            "--style", args.style,
            "--output", str(audio_p),
        ])
    else:
        if not audio_p.exists():
            raise SystemExit(f"[ERROR] 已开启 --skip-tts，但未找到音频文件: {audio_p}")
        print(f"\n=== [2/4 跳过 TTS，复用已有音频] ===\n  {audio_p}")

    align_cmd = [
        sys.executable, str(SKILL_SCRIPTS / "align_audiocpp.py"),
        "--audio", str(audio_p),
        "--script", str(script_p),
        "--out", str(words_p),
        "--backend", args.backend,
    ]
    if args.no_asr:
        align_cmd.append("--no-asr")
    run_step("3/4 本地 CUDA 声学强对齐 (align_audiocpp.py)", align_cmd)

    # 仅在输出到标准 01_input/words.json 时校验 01_input 目录
    verify_dir = words_p.parent if words_p.name == "words.json" else input_dir
    run_step("4/4 下游交接包门禁校验 (verify_handoff.mjs)", [
        "node", str(SKILL_SCRIPTS / "verify_handoff.mjs"),
        "--dir", str(verify_dir),
    ])

    print(f"\n[DONE] Step 6A 黄金链路全部通过！可直接将 {input_dir} 移交 hybrid-code-video。")


if __name__ == "__main__":
    main()
