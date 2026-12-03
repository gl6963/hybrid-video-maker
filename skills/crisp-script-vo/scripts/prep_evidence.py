#!/usr/bin/env python3
"""
prep_evidence.py — 实证采集前置预检与缩略图总览生成工具（零外部依赖，仅需标准库 + ffmpeg）。

子命令:
  1. cookie: 清洗用户粘贴的 Markdown 转义 Netscape Cookie（反转义 \\# / \\_ / \\- / \\.），
             绝不在终端打印任何 Cookie 密钥值，同时自动检查并补齐 %APPDATA%\\yt-dlp\\config.txt
             中的 --js-runtimes node 与 --remote-components ejs:github。
     用法: python prep_evidence.py cookie --in <raw_cookie.txt> [--out <~/.config/watch/youtube_cookies.txt>]

  2. sheet:  将 01_input/evidence/ 目录内全部截图（png/jpg/webp）与视频切片代表帧（mp4/mov）
             自动拼成一张快速复核接触表 evidence_sheet.png。
     用法: python prep_evidence.py sheet --dir <01_input/evidence> [--out <evidence_sheet.png>] [--cols 3]
"""

import argparse
import math
import os
import re
import subprocess
import tempfile
from pathlib import Path

DEFAULT_COOKIE_OUT = Path.home() / ".config" / "watch" / "youtube_cookies.txt"


def ensure_ytdlp_config():
    appdata = os.environ.get("APPDATA")
    if not appdata:
        return None
    cfg_path = Path(appdata) / "yt-dlp" / "config.txt"
    cfg_path.parent.mkdir(parents=True, exist_ok=True)
    existing = cfg_path.read_text(encoding="utf-8-sig") if cfg_path.exists() else ""
    lines = [ln.rstrip() for ln in existing.replace("\r\n", "\n").split("\n") if ln.strip()]
    changed = False
    for needed in ("--js-runtimes node", "--remote-components ejs:github"):
        if not any(needed in ln for ln in lines):
            lines.append(needed)
            changed = True
    if changed or not cfg_path.exists():
        cfg_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return cfg_path, changed


def cmd_cookie(args):
    in_p = Path(args.input).resolve()
    out_p = Path(args.out).resolve()
    if not in_p.exists():
        raise SystemExit(f"[ERROR] 找不到原始 Cookie 文件: {in_p}")

    raw = in_p.read_text(encoding="utf-8-sig").replace("\r\n", "\n")
    # Strip optional markdown code fences
    raw = re.sub(r"^```[a-zA-Z0-9_-]*\n?", "", raw.strip())
    raw = re.sub(r"\n?```$", "", raw.strip())
    # Unescape common Markdown backslash escapes without printing values
    cleaned = re.sub(r"\\([#_\-.*`~|])", r"\1", raw)

    out_lines = []
    valid_rows = 0
    has_header = False
    for ln in cleaned.split("\n"):
        s = ln.strip()
        if not s:
            continue
        if s.startswith("# Netscape HTTP Cookie File") or s.startswith("# HTTP Cookie File"):
            has_header = True
            out_lines.append("# Netscape HTTP Cookie File")
            continue
        if s.startswith("#HttpOnly_"):
            parts = s.split("\t")
            if len(parts) >= 7:
                valid_rows += 1
                out_lines.append(s)
            continue
        if s.startswith("#"):
            out_lines.append(s)
            continue
        parts = s.split("\t")
        if len(parts) >= 7:
            valid_rows += 1
            out_lines.append(s)

    if valid_rows == 0:
        raise SystemExit("[ERROR] 未检测到有效的 7 列制表符分隔 Netscape Cookie 记录（未写入输出文件）。")

    if not has_header:
        out_lines.insert(0, "# Netscape HTTP Cookie File")

    out_p.parent.mkdir(parents=True, exist_ok=True)
    out_p.write_text("\n".join(out_lines) + "\n", encoding="utf-8")

    cfg_info = ensure_ytdlp_config()
    print(f"[OK] Cookie 清洗完成（零明文回显）: {out_p} | 有效记录 {valid_rows} 条")
    if cfg_info:
        cfg_p, chg = cfg_info
        print(f"[OK] yt-dlp 配置已校验: {cfg_p} ({'已补齐 node/ejs 配置' if chg else '已就绪'})")


def cmd_sheet(args):
    ev_dir = Path(args.dir).resolve()
    if not ev_dir.exists() or not ev_dir.is_dir():
        raise SystemExit(f"[ERROR] 实证目录不存在: {ev_dir}")

    out_p = Path(args.out).resolve() if args.out else ev_dir / "evidence_sheet.png"
    img_exts = {".png", ".jpg", ".jpeg", ".webp"}
    vid_exts = {".mp4", ".mov", ".mkv", ".webm"}

    items = sorted(
        p for p in ev_dir.iterdir()
        if p.is_file() and p.resolve() != out_p and p.suffix.lower() in (img_exts | vid_exts)
    )
    if not items:
        raise SystemExit(f"[ERROR] 目录中未找到图片或视频实证文件: {ev_dir}")

    cols = max(1, min(args.cols, len(items)))
    rows = math.ceil(len(items) / cols)
    tw, th = args.tile_w, args.tile_h

    with tempfile.TemporaryDirectory() as td:
        tdir = Path(td)
        tiles = []
        for idx, p in enumerate(items):
            tile_p = tdir / f"tile_{idx:03d}.png"
            vf = f"scale={tw}:{th}:force_original_aspect_ratio=decrease,pad={tw}:{th}:(ow-iw)/2:(oh-ih)/2:color=0x16181c"
            if p.suffix.lower() in vid_exts:
                cmd = [
                    "ffmpeg", "-nostdin", "-y", "-ss", "0.5", "-i", str(p),
                    "-frames:v", "1", "-vf", vf, str(tile_p)
                ]
                res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                if res.returncode != 0 or not tile_p.exists():
                    subprocess.run([
                        "ffmpeg", "-nostdin", "-y", "-i", str(p),
                        "-frames:v", "1", "-vf", vf, str(tile_p)
                    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            else:
                subprocess.run([
                    "ffmpeg", "-nostdin", "-y", "-i", str(p),
                    "-frames:v", "1", "-vf", vf, str(tile_p)
                ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            tiles.append((p.name, tile_p))

        # Stitch tiles via ffmpeg concat demuxer + tile filter
        ff_inputs = []
        for _, tp in tiles:
            ff_inputs.extend(["-i", str(tp)])
        n = len(tiles)
        fc = "".join(f"[{i}:v]" for i in range(n)) + f"concat=n={n}:v=1:a=0,tile={cols}x{rows}:padding=12:margin=12:color=0x0d0f12[out]"
        out_p.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run([
            "ffmpeg", "-nostdin", "-y", *ff_inputs,
            "-filter_complex", fc, "-map", "[out]", "-frames:v", "1", str(out_p)
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    print(f"[OK] 生成实证总览图: {out_p} ({len(tiles)} 项, {cols}x{rows})")
    for idx, (name, _) in enumerate(tiles, 1):
        print(f"  #{idx:02d} {name}")


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_ck = sub.add_parser("cookie", help="清洗 Markdown 转义的 Netscape Cookie 并预检 yt-dlp 配置")
    p_ck.add_argument("--in", dest="input", required=True)
    p_ck.add_argument("--out", default=str(DEFAULT_COOKIE_OUT))
    p_ck.set_defaults(func=cmd_cookie)

    p_sh = sub.add_parser("sheet", help="把实证目录下的截图与视频代表帧拼成一张复核接触表")
    p_sh.add_argument("--dir", required=True)
    p_sh.add_argument("--out", default=None)
    p_sh.add_argument("--cols", type=int, default=3)
    p_sh.add_argument("--tile-w", type=int, default=640)
    p_sh.add_argument("--tile-h", type=int, default=360)
    p_sh.set_defaults(func=cmd_sheet)

    args = ap.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
