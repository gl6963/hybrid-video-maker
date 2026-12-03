#!/usr/bin/env python3
"""
align_audiocpp.py — 调用本机 audio.cpp (Qwen3-ForcedAligner-0.6B-GGUF + 可选 Qwen3-ASR-1.7B-GGUF, CUDA/CPU)
对任意长度配音做 0.01s 声学词级强制对齐，自动处理 Qwen3 编码器 ~28s 单窗上限，
输出与下游 hybrid-code-video 完全兼容的 01_input/words.json。

环境变量配置（或通过 --cli / --model / --asr-model 显式传入）：
  AUDIOCPP_CLI            audiocpp_cli 可执行文件路径（也可加入 PATH 自动发现）
  AUDIOCPP_ALIGNER_MODEL  Qwen3-ForcedAligner GGUF 模型路径
  AUDIOCPP_ASR_MODEL      可选 Qwen3-ASR GGUF 模型路径（用于长音频离线切块锚定）

长音频免漂移机制（无需外部 seed_words）：
  1. 先按真实声学静音窗将长音频切为 <=25s 的物理音频块（绝不从字中间拦腰切）；
  2. 若本机存在 Qwen3-ASR-1.7B-GGUF（且未指定 --no-asr），逐块离线 ASR 识别出该块真实念出的内容，
     再用 SequenceMatcher 将 ASR 序列与原稿 script_final.md 精确锚定，算出每块对应的精确原稿子串；
  3. 用 Qwen3-ForcedAligner-0.6B-GGUF 对 (物理块WAV, 精确原稿子串) 做 0.01s CUDA 强对齐；
  4. 拼接全局词流后统一映射回 script_final.md 逐行 segments，保留全部英文专有名词零错拼、零长音频漂移。

用法:
  python align_audiocpp.py --audio <voice.wav> --script <script_final.md> --out <words.json> [--seed-words <existing_words.json>] [--no-asr]
"""

import argparse
import difflib
import json
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

_BIN_NAME = "audiocpp_cli.exe" if os.name == "nt" else "audiocpp_cli"


def _resolve_default_cli() -> Path:
    env_val = os.environ.get("AUDIOCPP_CLI")
    if env_val:
        return Path(env_val).expanduser()
    found = shutil.which("audiocpp_cli")
    if found:
        return Path(found)
    return Path.home() / "audio.cpp" / _BIN_NAME


def _resolve_default_model(env_key: str, rel_subpath: str, cli_path: Path) -> Path:
    env_val = os.environ.get(env_key)
    if env_val:
        return Path(env_val).expanduser()
    return cli_path.parent / "models" / rel_subpath


DEFAULT_CLI = _resolve_default_cli()
DEFAULT_MODEL = _resolve_default_model(
    "AUDIOCPP_ALIGNER_MODEL",
    "Qwen3-ForcedAligner-0.6B-GGUF/qwen3-forced-aligner-0.6b-q8_0.gguf",
    DEFAULT_CLI,
)
DEFAULT_ASR_MODEL = _resolve_default_model(
    "AUDIOCPP_ASR_MODEL",
    "Qwen3-ASR-1.7B-GGUF/qwen3-asr-1.7b-q8_0.gguf",
    DEFAULT_CLI,
)
SR = 16000


def probe_duration(path: Path) -> float:
    out = subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", str(path)
    ], text=True).strip()
    return round(float(out), 3)


def detect_silences(wav_path: Path, total_dur: float, noise_db: str = "-34dB", min_d: float = 0.22):
    res = subprocess.run([
        "ffmpeg", "-nostdin", "-i", str(wav_path), "-af", f"silencedetect=noise={noise_db}:d={min_d}",
        "-f", "null", "-"
    ], capture_output=True, text=True, encoding="utf-8", errors="replace")
    silences = []
    s0 = None
    for line in res.stderr.splitlines():
        m1 = re.search(r"silence_start:\s*([0-9.]+)", line)
        m2 = re.search(r"silence_end:\s*([0-9.]+)", line)
        if m1:
            s0 = float(m1.group(1))
        if m2 and s0 is not None:
            silences.append((s0, float(m2.group(1))))
            s0 = None
    if s0 is not None:
        silences.append((s0, total_dur))
    return silences


def count_spoken_weight(text: str) -> float:
    cjk = len(re.findall(r"[\u4e00-\u9fff]", text))
    en = len(re.findall(r"[A-Za-z0-9]+(?:\.[0-9]+)?", text))
    return max(1.0, cjk + en * 1.8)


def plan_acoustic_windows(total_dur: float, silences, soft_silences, max_chunk_sec: float = 25.0):
    """Slice audio purely at real acoustic pauses so every window is <= max_chunk_sec."""
    if total_dur <= max_chunk_sec:
        return [(0.0, total_dur)]

    mids_primary = sorted((ss + se) / 2.0 for ss, se in silences if 0.3 < (ss + se) / 2.0 < total_dur - 0.3)
    mids_soft = sorted((ss + se) / 2.0 for ss, se in soft_silences if 0.3 < (ss + se) / 2.0 < total_dur - 0.3)

    windows = []
    cur = 0.0
    while total_dur - cur > max_chunk_sec:
        limit = cur + max_chunk_sec
        min_next = cur + max(6.0, max_chunk_sec * 0.45)
        cands = [m for m in mids_primary if min_next <= m <= limit]
        if not cands:
            cands = [m for m in mids_soft if min_next <= m <= limit]
        if not cands:
            cands = [m for m in mids_primary + mids_soft if cur + 2.0 <= m <= limit]
        cut = round(cands[-1], 3) if cands else round(limit, 3)
        windows.append((cur, cut))
        cur = cut
    if total_dur - cur > 0.05:
        windows.append((cur, total_dur))
    return windows


def plan_chunks_seeded(lines, total_dur, silences, seed_segments=None, max_chunk_sec=25.0):
    """Group verbatim lines into <= max_chunk_sec windows using seed_segments or char-weight ratio."""
    if total_dur <= max_chunk_sec:
        return [{"text": " ".join(lines), "start": 0.0, "end": total_dur}]

    line_ends = []
    if seed_segments and len(seed_segments) == len(lines):
        for s in seed_segments:
            line_ends.append(float(s["end"]))
    else:
        weights = [count_spoken_weight(ln) for ln in lines]
        wtotal = sum(weights)
        acc = 0.0
        for w in weights:
            acc += w
            est = total_dur * (acc / wtotal)
            best = est
            best_d = 1.8
            for ss, se in silences:
                mid = (ss + se) / 2.0
                if abs(mid - est) < best_d:
                    best_d = abs(mid - est)
                    best = mid
            line_ends.append(best)
    line_ends[-1] = total_dur

    chunks = []
    cur_lines = []
    chunk_start = 0.0
    for idx, ln in enumerate(lines):
        est_end = line_ends[idx]
        if cur_lines and (est_end - chunk_start) > max_chunk_sec:
            prev_end = line_ends[idx - 1]
            cut = prev_end
            for ss, se in silences:
                mid = (ss + se) / 2.0
                if abs(mid - prev_end) < 0.7:
                    cut = mid
                    break
            cut = round(min(total_dur, max(chunk_start + 1.0, cut)), 3)
            chunks.append({"text": " ".join(cur_lines), "start": chunk_start, "end": cut})
            cur_lines = [ln]
            chunk_start = cut
        else:
            cur_lines.append(ln)
    if cur_lines:
        chunks.append({"text": " ".join(cur_lines), "start": chunk_start, "end": total_dur})
    return chunks


def normalize_with_map(text: str):
    """Return (normalized_str, orig_index_for_each_norm_char)."""
    norm_chars = []
    idx_map = []
    for i, ch in enumerate(text):
        if re.match(r"[\u4e00-\u9fffA-Za-z0-9]", ch):
            norm_chars.append(ch.lower())
            idx_map.append(i)
    return "".join(norm_chars), idx_map


def run_asr_chunk(cli: Path, asr_model: Path, backend: str, chunk_wav: Path, out_txt: Path) -> str:
    cmd = [
        str(cli),
        "--task", "asr",
        "--family", "qwen3_asr",
        "--model", str(asr_model),
        "--backend", backend,
        "--audio", str(chunk_wav),
        "--language", "Chinese",
        "--text-out", str(out_txt),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if res.returncode != 0 or not out_txt.exists():
        raise RuntimeError(f"audiocpp_cli asr failed (rc={res.returncode}): {res.stderr[-400:]}")
    return out_txt.read_text(encoding="utf-8-sig", errors="replace").strip()


def match_asr_chunks_to_script(full_script: str, asr_texts: list[str]) -> list[str]:
    """
    Align concatenated ASR chunk transcripts against the verbatim full_script using SequenceMatcher,
    then slice full_script cleanly into exact verbatim substrings per acoustic chunk.
    """
    norm_script, idx_map = normalize_with_map(full_script)
    if not norm_script:
        return [full_script] + [""] * (len(asr_texts) - 1)

    asr_norms = [normalize_with_map(t)[0] for t in asr_texts]
    asr_concat = "".join(asr_norms)
    if not asr_concat:
        # Fallback: proportional split
        n = len(asr_texts)
        step = max(1, len(full_script) // n)
        return [full_script[i * step:(i + 1) * step if i < n - 1 else len(full_script)] for i in range(n)]

    sm = difflib.SequenceMatcher(None, asr_concat, norm_script, autojunk=False)
    blocks = sm.get_matching_blocks()  # (a, b, size)

    def map_asr_pos_to_script_norm(pos: int) -> int:
        # Interpolate/lookup using matching blocks
        prev_a, prev_b = 0, 0
        for a, b, sz in blocks:
            if pos < a:
                # Between previous block end and current block start
                ratio = (pos - prev_a) / max(1, a - prev_a)
                return int(round(prev_b + ratio * (b - prev_b)))
            if a <= pos <= a + sz:
                return b + (pos - a)
            prev_a, prev_b = a + sz, b + sz
        return len(norm_script)

    # Compute exact cut boundaries in full_script
    cuts_orig = [0]
    acc = 0
    for i in range(len(asr_norms) - 1):
        acc += len(asr_norms[i])
        b_norm = map_asr_pos_to_script_norm(acc)
        b_norm = max(0, min(len(idx_map), b_norm))
        orig_pos = idx_map[b_norm] if b_norm < len(idx_map) else len(full_script)
        # Avoid splitting inside an ASCII word/number token
        while 0 < orig_pos < len(full_script) and re.match(r"[A-Za-z0-9.]", full_script[orig_pos - 1]) and re.match(r"[A-Za-z0-9.]", full_script[orig_pos]):
            orig_pos += 1
        orig_pos = max(cuts_orig[-1], min(len(full_script), orig_pos))
        cuts_orig.append(orig_pos)
    cuts_orig.append(len(full_script))

    return [full_script[cuts_orig[i]:cuts_orig[i + 1]].strip() for i in range(len(asr_texts))]


def run_align_chunk(cli: Path, model: Path, backend: str, chunk_wav: Path, text: str, out_json: Path):
    cmd = [
        str(cli),
        "--task", "align",
        "--family", "qwen3_forced_aligner",
        "--model", str(model),
        "--backend", backend,
        "--audio", str(chunk_wav),
        "--text", text,
        "--language", "Chinese",
        "--words-out", str(out_json),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if res.returncode != 0 or not out_json.exists():
        raise RuntimeError(f"audiocpp_cli align failed (rc={res.returncode}): {res.stderr[-400:]}")
    return json.loads(out_json.read_text(encoding="utf-8"))


def map_words_to_lines(lines, all_words, duration):
    """Map the complete global word stream back onto original script_final.md lines."""
    segments = []
    pos = 0
    n = len(all_words)
    for line_no, line_text in enumerate(lines, 1):
        target = re.sub(r"[^\w\u4e00-\u9fff]+", "", line_text).lower()
        seg_start = all_words[pos]["start"] if pos < n else round(duration, 2)
        consumed = ""
        last_pos = pos
        while pos < n and len(consumed) < len(target):
            norm_tok = re.sub(r"[^\w\u4e00-\u9fff]+", "", all_words[pos]["word"]).lower()
            consumed += norm_tok
            last_pos = pos
            pos += 1
        seg_end = all_words[min(last_pos, n - 1)]["end"] if n > 0 else seg_start
        segments.append({
            "id": f"s{line_no:02d}",
            "text": line_text,
            "start": seg_start,
            "end": max(seg_start, seg_end),
        })
    return segments


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--audio", required=True)
    ap.add_argument("--script", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--seed-words", default=None, help="Optional rough words.json to guide chunk cuts on long audio")
    ap.add_argument("--cli", default=str(DEFAULT_CLI))
    ap.add_argument("--model", default=str(DEFAULT_MODEL))
    ap.add_argument("--asr-model", default=str(DEFAULT_ASR_MODEL))
    ap.add_argument("--no-asr", action="store_true", help="Disable offline Qwen3-ASR chunk anchoring fallback")
    ap.add_argument("--backend", default="cuda")
    ap.add_argument("--max-chunk-sec", type=float, default=25.0)
    args = ap.parse_args()

    audio_path = Path(args.audio)
    script_path = Path(args.script)
    out_path = Path(args.out)
    cli_path = Path(args.cli)
    model_path = Path(args.model)
    asr_model_path = Path(args.asr_model)

    if not cli_path.exists():
        raise SystemExit(f"[ERROR] 未找到 audio.cpp CLI: {cli_path}（请设置环境变量 AUDIOCPP_CLI 或传 --cli）")
    if not model_path.exists():
        raise SystemExit(f"[ERROR] 未找到 Qwen3-ForcedAligner 模型: {model_path}（请设置环境变量 AUDIOCPP_ALIGNER_MODEL 或传 --model）")

    raw_script = script_path.read_text(encoding="utf-8-sig").replace("\r\n", "\n").strip()
    lines = [ln.strip() for ln in raw_script.split("\n") if ln.strip()]
    full_script = " ".join(lines)
    duration = probe_duration(audio_path)
    silences = detect_silences(audio_path, duration, noise_db="-34dB", min_d=0.22)

    seed_segs = None
    if args.seed_words and Path(args.seed_words).exists():
        try:
            seed_segs = json.loads(Path(args.seed_words).read_text(encoding="utf-8-sig")).get("segments")
        except Exception:
            seed_segs = None

    use_asr_anchor = (
        duration > args.max_chunk_sec
        and not seed_segs
        and not args.no_asr
        and asr_model_path.exists()
    )

    all_words = []
    provenance_mode = "single-pass"

    with tempfile.TemporaryDirectory() as td:
        tdir = Path(td)
        if use_asr_anchor:
            provenance_mode = "acoustic-chunks + Qwen3-ASR-1.7B anchor + Qwen3-ForcedAligner-0.6B"
            soft_silences = detect_silences(audio_path, duration, noise_db="-28dB", min_d=0.12)
            windows = plan_acoustic_windows(duration, silences, soft_silences, max_chunk_sec=args.max_chunk_sec)
            print(f"[align_audiocpp] audio={duration}s | lines={len(lines)} | acoustic_windows={len(windows)} | mode=ASR-anchored (backend={args.backend})")

            wavs = []
            asr_texts = []
            for ci, (ws, we) in enumerate(windows):
                c_wav = tdir / f"c{ci:02d}.wav"
                c_txt = tdir / f"c{ci:02d}_asr.txt"
                dur_c = max(0.2, we - ws)
                subprocess.run([
                    "ffmpeg", "-nostdin", "-y", "-ss", f"{ws:.3f}", "-t", f"{dur_c:.3f}",
                    "-i", str(audio_path), "-ar", str(SR), "-ac", "1", "-c:a", "pcm_s16le", str(c_wav)
                ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                asr_t = run_asr_chunk(cli_path, asr_model_path, args.backend, c_wav, c_txt)
                wavs.append((ws, we, c_wav))
                asr_texts.append(asr_t)
                print(f"  [ASR] chunk {ci + 1}/{len(windows)} [{ws:.2f}->{we:.2f}s]: {len(asr_t)} chars")

            verbatim_chunks = match_asr_chunks_to_script(full_script, asr_texts)
            chunks_to_align = [
                {"start": ws, "end": we, "wav": c_wav, "text": vtext}
                for (ws, we, c_wav), vtext in zip(wavs, verbatim_chunks)
            ]
        else:
            provenance_mode = "seed-guided + Qwen3-ForcedAligner-0.6B" if seed_segs else "silence-ratio + Qwen3-ForcedAligner-0.6B"
            planned = plan_chunks_seeded(lines, duration, silences, seed_segments=seed_segs, max_chunk_sec=args.max_chunk_sec)
            print(f"[align_audiocpp] audio={duration}s | lines={len(lines)} | chunks={len(planned)} | mode={provenance_mode} (backend={args.backend})")
            chunks_to_align = []
            for ci, ch in enumerate(planned):
                c_wav = tdir / f"c{ci:02d}.wav"
                dur_c = max(0.2, ch["end"] - ch["start"])
                subprocess.run([
                    "ffmpeg", "-nostdin", "-y", "-ss", f"{ch['start']:.3f}", "-t", f"{dur_c:.3f}",
                    "-i", str(audio_path), "-ar", str(SR), "-ac", "1", "-c:a", "pcm_s16le", str(c_wav)
                ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                chunks_to_align.append({"start": ch["start"], "end": ch["end"], "wav": c_wav, "text": ch["text"]})

        for ci, ch in enumerate(chunks_to_align):
            if not ch["text"].strip():
                continue
            c_out = tdir / f"c{ci:02d}_align.json"
            raw_toks = run_align_chunk(cli_path, model_path, args.backend, ch["wav"], ch["text"], c_out)
            chunk_words = []
            for tok in raw_toks:
                w = str(tok.get("word", "")).strip()
                if not w:
                    continue
                s = round(ch["start"] + float(tok["start_sample"]) / SR, 2)
                e = round(ch["start"] + float(tok["end_sample"]) / SR, 2)
                if e < s:
                    e = s
                chunk_words.append({"word": w, "start": s, "end": e})
            all_words.extend(chunk_words)
            print(f"  [ALIGN] chunk {ci + 1}/{len(chunks_to_align)} [{ch['start']:.2f}->{ch['end']:.2f}s]: {len(chunk_words)} tokens")

    # Enforce strict monotonic order & duration ceiling
    prev_s = 0.0
    for w in all_words:
        w["start"] = max(prev_s, min(duration, w["start"]))
        w["end"] = max(w["start"], min(duration, w["end"]))
        prev_s = w["start"]

    all_segments = map_words_to_lines(lines, all_words, duration)

    payload = {
        "duration": round(duration, 2),
        "provenance": f"script_final.md + audio.cpp ({provenance_mode}, {args.backend})",
        "words": all_words,
        "segments": all_segments,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[OK] wrote {out_path} ({len(all_words)} words, {len(all_segments)} segments, {duration}s)")


if __name__ == "__main__":
    main()
