#!/usr/bin/env python3
"""
_probe_posters.py — 批量离线像素分析与动态 WebP 安全转 PNG 助手（依赖 Pillow）。

子命令:
  1. analyze --manifest <in.json> --out <out.json>
     读取 [{"key": url, "file": local_path}, ...]，提取每张封面的真实：
       width, height, aspect ('16:9'|'9:16'|'1:1'), luma, border_luma, sat, warm_share, cool_share, ground, temp
  2. to-png --in <img_path> --out <out.png>
     安全将任意静态或动态 WebP / PNG / JPG 解出代表帧保存为静态 PNG（解决 ffmpeg 无法解码部分动态 WebP 问题）。
"""

import argparse
import colorsys
import json
from pathlib import Path
from PIL import Image


def extract_frame(img: Image.Image) -> Image.Image:
    # For animated WebP/GIF, pick a representative frame (~35% in, avoids blank black intro frame)
    n_frames = getattr(img, "n_frames", 1)
    if n_frames > 1:
        try:
            img.seek(min(n_frames - 1, max(0, int(n_frames * 0.35))))
        except Exception:
            img.seek(0)
    return img.convert("RGB")


def analyze_image(file_path: Path):
    with Image.open(file_path) as im:
        w, h = im.size
        rgb = extract_frame(im)

    ratio = w / max(1, h)
    if ratio < 0.82:
        aspect = "9:16"
    elif ratio <= 1.22:
        aspect = "1:1"
    else:
        aspect = "16:9"

    small = rgb.resize((96, 54), Image.Resampling.BILINEAR)
    px = list(small.getdata())
    sw, sh = 96, 54

    lumas = []
    border_lumas = []
    sats = []
    warm_cnt = 0
    cool_cnt = 0
    chroma_cnt = 0
    r_sum = 0.0
    b_sum = 0.0

    for idx, (r, g, b) in enumerate(px):
        y = idx // sw
        x = idx % sw
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        lumas.append(lum)
        is_border = (x < 14 or x >= sw - 14 or y < 8 or y >= sh - 8)
        if is_border:
            border_lumas.append(lum)
            r_sum += r
            b_sum += b

        h_v, s_v, v_v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
        sats.append(s_v)
        if s_v >= 0.14 and v_v >= 0.12:
            chroma_cnt += 1
            deg = h_v * 360.0
            if deg <= 68.0 or deg >= 322.0:
                warm_cnt += 1
            elif 155.0 <= deg <= 278.0:
                cool_cnt += 1

    mean_luma = sum(lumas) / max(1, len(lumas))
    border_luma = sum(border_lumas) / max(1, len(border_lumas))
    mean_sat = sum(sats) / max(1, len(sats))
    warm_share = warm_cnt / max(1, chroma_cnt)
    cool_share = cool_cnt / max(1, chroma_cnt)
    rb_diff = (r_sum - b_sum) / max(1, len(border_lumas))

    if border_luma < 92 or mean_luma < 80:
        ground = "dark"
    elif border_luma >= 158:
        if rb_diff >= 6.0 or (warm_share > cool_share + 0.12 and mean_sat >= 0.06):
            ground = "light-paper"
        else:
            ground = "crisp-white"
    else:
        ground = "mid"

    if mean_sat < 0.11 or chroma_cnt < len(px) * 0.06:
        temp = "mono"
    elif mean_sat >= 0.46:
        temp = "vivid"
    elif warm_share >= cool_share + 0.10:
        temp = "warm"
    elif cool_share >= warm_share + 0.10:
        temp = "cool"
    else:
        temp = "neutral"

    return {
        "width": w,
        "height": h,
        "aspect_ratio": round(ratio, 3),
        "aspect": aspect,
        "luma": round(mean_luma, 1),
        "border_luma": round(border_luma, 1),
        "sat": round(mean_sat, 3),
        "warm_share": round(warm_share, 3),
        "cool_share": round(cool_share, 3),
        "ground": ground,
        "temp": temp,
    }


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)

    p1 = sub.add_parser("analyze")
    p1.add_argument("--manifest", required=True)
    p1.add_argument("--out", required=True)

    p2 = sub.add_parser("to-png")
    p2.add_argument("--in", dest="inp", required=True)
    p2.add_argument("--out", required=True)

    args = ap.parse_args()
    if args.cmd == "analyze":
        items = json.loads(Path(args.manifest).read_text(encoding="utf-8-sig"))
        results = {}
        for it in items:
            fp = Path(it["file"])
            if not fp.exists():
                continue
            try:
                results[it["key"]] = analyze_image(fp)
            except Exception:
                continue
        Path(args.out).write_text(json.dumps(results, ensure_ascii=False), encoding="utf-8")
    elif args.cmd == "to-png":
        with Image.open(args.inp) as im:
            frame = extract_frame(im)
            frame.save(args.out, format="PNG")


if __name__ == "__main__":
    main()
