#!/usr/bin/env python3
"""
Extract pixel-aligned transparent RGBA .webp portrait layers from #00FF00
chroma-keyed bust images for js/portrait.js (PORTRAIT_PACKS).

Modes:
  head    - Chroma-key + green-spill suppression on a canonical bald base bust.
  outfit  - Difference-matte an outfit edit against its canonical base bust,
            protecting the face oval so collars overlap cleanly over the neck.
  hair    - Difference-matte a hair edit against its canonical base bust.
  beard   - Difference-matte facial hair (full beard or mustache-only) against
            its canonical base bust.
  back    - Extract lower back-hair mass (behind shoulders/collars) from a
            long-hair edit against its canonical base bust.

Usage:
  python3 tools/extract-portrait-layer.py head   <src> <out.webp>
  python3 tools/extract-portrait-layer.py outfit <src> <base> <out.webp>
  python3 tools/extract-portrait-layer.py hair   <src> <base> <out.webp>
  python3 tools/extract-portrait-layer.py beard  <src> <base> <out.webp> [--mustache-only]
  python3 tools/extract-portrait-layer.py back   <src> <base> <out.webp>
"""

import math
import pathlib
import sys
from PIL import Image, ImageFilter

W, H = 270, 360


def load_rgb(path):
    im = Image.open(path).convert('RGB').resize((W, H), Image.Resampling.LANCZOS)
    return list(im.getdata())


def chroma_despill(px):
    out_rgb = []
    out_a = []
    for r, g, b in px:
        m = r if r > b else b
        ge = g - m
        a = 1.0 - max(0.0, min(1.0, (ge - 18.0) / 52.0))
        if a < 0.99:
            g2 = m + 3 if g > m + 3 else g
        else:
            g2 = int(g - max(0, ge - 8) * 0.35)
        out_rgb.append((r, g2, b))
        out_a.append(a)
    return out_rgb, out_a


def save_webp(rgb, alpha_list, out_path, quality=88):
    pathlib.Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    a_im = Image.new('L', (W, H))
    a_im.putdata([int(max(0.0, min(1.0, a)) * 255) for a in alpha_list])
    r_im = Image.new('RGB', (W, H))
    r_im.putdata(rgb)
    r_im.putalpha(a_im)
    r_im.save(out_path, format='WEBP', quality=quality)


def extract_diff(src_px, base_px, region_fn, d_lo=15.0, d_hi=38.0, blur=0.55):
    base_rgb, base_a = chroma_despill(base_px)
    rgb, fg_a = chroma_despill(src_px)
    raw_a = []
    for i, ((r, g, b), fa) in enumerate(zip(rgb, fg_a)):
        y, x = divmod(i, W)
        br, bg, bb = base_rgb[i]
        d = math.sqrt((r - br) ** 2 + (g - bg) ** 2 + (b - bb) ** 2)
        new_fg = max(0.0, min(1.0, (fa - base_a[i]) * 1.4))
        da = max(0.0, min(1.0, (d - d_lo) / (d_hi - d_lo)))
        raw_a.append(max(da, new_fg) * fa * region_fn(x, y))
    a_im = Image.new('L', (W, H))
    a_im.putdata([int(max(0.0, min(1.0, a)) * 255) for a in raw_a])
    if blur > 0:
        a_im = a_im.filter(ImageFilter.GaussianBlur(blur))
    a_sm = [v / 255.0 for v in a_im.getdata()]
    final_a = [s * fa for s, fa in zip(a_sm, fg_a)]
    return rgb, final_a


def clamp01(v):
    return 0.0 if v < 0.0 else (1.0 if v > 1.0 else v)


def outfit_region(x, y):
    # Collars start below the cheekbone/ear area; protect the interior face oval
    rm = clamp01((y - 125.0) / 14.0)
    oval = ((x - 154.0) / 48.0) ** 2 + ((y - 134.0) / 57.0) ** 2
    return rm * clamp01((oval - 0.86) / 0.24)


def hair_crown_region(x, y):
    # Hair above shoulders and clear of lower jaw/beard area
    above_torso = 1.0 - clamp01((y - 210.0) / 16.0)
    # Exclude chin/mouth beard area (x > 102 and y > 138) so only crown/temples/sideburns extract
    beard_box = clamp01((x - 102.0) / 12.0) * clamp01((y - 134.0) / 14.0)
    return above_torso * (1.0 - beard_box)


def beard_full_region(x, y):
    # Lower face/jaw/mustache area below eyes (y > 130) and above collar (y < 236)
    below_eyes = clamp01((y - 130.0) / 10.0)
    above_shirt = 1.0 - clamp01((y - 224.0) / 14.0)
    right_of_ear = clamp01((x - 94.0) / 10.0)
    return below_eyes * above_shirt * right_of_ear


def mustache_only_region(x, y):
    # Tight region around upper lip / mustache only
    oval = ((x - 166.0) / 34.0) ** 2 + ((y - 166.0) / 16.0) ** 2
    above_chin = 1.0 - clamp01((y - 177.0) / 6.0)
    return clamp01((1.12 - oval) / 0.25) * above_chin


def back_hair_region(x, y):
    # Flowing back hair behind left shoulder/collar, below ear tip
    below_ear = clamp01((y - 138.0) / 12.0)
    left_side = 1.0 - clamp01((x - 104.0) / 12.0)
    above_bottom = 1.0 - clamp01((y - 268.0) / 18.0)
    return below_ear * left_side * above_bottom


def main():
    if len(sys.argv) < 4:
        print(__doc__)
        sys.exit(1)
    mode = sys.argv[1]
    if mode == 'head':
        src, out_p = sys.argv[2], sys.argv[3]
        rgb, a = chroma_despill(load_rgb(src))
        save_webp(rgb, a, out_p)
    else:
        src, base_p, out_p = sys.argv[2], sys.argv[3], sys.argv[4]
        flags = set(sys.argv[5:])
        if mode == 'outfit':
            rgb, a = extract_diff(load_rgb(src), load_rgb(base_p), outfit_region, 17.0, 42.0)
        elif mode == 'hair':
            rgb, a = extract_diff(load_rgb(src), load_rgb(base_p), hair_crown_region, 14.0, 35.0)
        elif mode == 'beard':
            fn = mustache_only_region if '--mustache-only' in flags else beard_full_region
            rgb, a = extract_diff(load_rgb(src), load_rgb(base_p), fn, 14.0, 35.0)
        elif mode == 'back':
            rgb, a = extract_diff(load_rgb(src), load_rgb(base_p), back_hair_region, 14.0, 35.0)
        else:
            raise SystemExit(f'Unknown mode: {mode}')
        save_webp(rgb, a, out_p)
    sz = pathlib.Path(out_p).stat().st_size / 1024.0
    print(f'Wrote {out_p} ({sz:.1f} KB)')


if __name__ == '__main__':
    main()
