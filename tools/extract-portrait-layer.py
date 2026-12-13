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

  aging   - Extract neutral high-pass wrinkle/aging overlay from an aged edit
            of a canonical base bust.

Usage:
  python3 tools/extract-portrait-layer.py head   <src> <out.webp>
  python3 tools/extract-portrait-layer.py outfit <src> <base> <out.webp>
  python3 tools/extract-portrait-layer.py hair   <src> <base> <out.webp>
  python3 tools/extract-portrait-layer.py beard  <src> <base> <out.webp> [--mustache-only]
  python3 tools/extract-portrait-layer.py back   <src> <base> <out.webp>
  python3 tools/extract-portrait-layer.py aging  <src> <base> <out.webp>
"""

import math
import pathlib
import sys
from PIL import Image, ImageFilter

W, H = 270, 360


def get_pixels(im):
    return list(im.get_flattened_data() if hasattr(im, 'get_flattened_data') else im.getdata())


def load_rgb(path):
    im = Image.open(path).convert('RGB').resize((W, H), Image.Resampling.LANCZOS)
    return get_pixels(im)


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


def extract_diff(src_px, base_px, region_fn, d_lo=15.0, d_hi=38.0, blur=0.55, solid_dark_torso=False):
    base_rgb, base_a = chroma_despill(base_px)
    rgb, fg_a = chroma_despill(src_px)
    raw_a = []
    for i, ((r, g, b), fa) in enumerate(zip(rgb, fg_a)):
        y, x = divmod(i, W)
        br, bg, bb = base_rgb[i]
        d = math.sqrt((r - br) ** 2 + (g - bg) ** 2 + (b - bb) ** 2)
        new_fg = max(0.0, min(1.0, (fa - base_a[i]) * 1.4))
        da = max(0.0, min(1.0, (d - d_lo) / (d_hi - d_lo)))
        # Prevent dark coats/uniforms from developing holes where the base bust wears a dark grey crew-neck top.
        if solid_dark_torso and y > 205 and base_a[i] > 0.5 and max(br, bg, bb) < 92 and abs(br - bb) < 18:
            da = 1.0
        raw_a.append(max(da, new_fg) * fa * region_fn(x, y))
    a_im = Image.new('L', (W, H))
    a_im.putdata([int(max(0.0, min(1.0, a)) * 255) for a in raw_a])
    if blur > 0:
        a_im = a_im.filter(ImageFilter.GaussianBlur(blur))
    a_sm = [v / 255.0 for v in get_pixels(a_im)]
    final_a = [s * fa for s, fa in zip(a_sm, fg_a)]
    return rgb, final_a


def extract_aging(src_path, base_path, strength=1.15, max_alpha=0.72):
    src_im = Image.open(src_path).convert('RGB').resize((W, H), Image.Resampling.LANCZOS)
    base_im = Image.open(base_path).convert('RGB').resize((W, H), Image.Resampling.LANCZOS)
    _, fg_a = chroma_despill(get_pixels(src_im))
    ol_im = src_im.convert('L').filter(ImageFilter.GaussianBlur(0.55))
    ob_im = ol_im.filter(ImageFilter.GaussianBlur(3.4))
    yl_im = base_im.convert('L').filter(ImageFilter.GaussianBlur(0.55))
    yb_im = yl_im.filter(ImageFilter.GaussianBlur(3.4))
    ol, ob, yl, yb = get_pixels(ol_im), get_pixels(ob_im), get_pixels(yl_im), get_pixels(yb_im)
    acc = []
    for i in range(W * H):
        if fg_a[i] < 0.8:
            acc.append(0)
            continue
        crease = max(0.0, max(0.0, ob[i] - ol[i]) - max(0.0, yb[i] - yl[i]) * 0.65)
        macro = max(0.0, (yl[i] - ol[i]) * 0.18)
        acc.append(int(clamp01((crease * 1.35 + macro) / 32.0) * 255))
    raw_l = Image.new('L', (W, H))
    raw_l.putdata(acc)
    raw_l = raw_l.filter(ImageFilter.MedianFilter(3)).filter(ImageFilter.GaussianBlur(0.65))
    smooth_acc = [v / 255.0 * 32.0 for v in get_pixels(raw_l)]
    rgb, alpha = [], []
    for y in range(H):
        for x in range(W):
            z_forehead = math.exp(-(((x - 162) / 36.0) ** 2 + ((y - 80) / 11.5) ** 2))
            z_glab = math.exp(-(((x - 174) / 8.5) ** 2 + ((y - 99) / 7.0) ** 2))
            z_eye_l = math.exp(-(((x - 130) / 16.0) ** 2 + ((y - 117) / 8.5) ** 2))
            z_eye_r = math.exp(-(((x - 192) / 11.0) ** 2 + ((y - 119) / 5.5) ** 2))
            z_naso = math.exp(-(((x - 148) / 25.0) ** 2 + ((y - 154) / 21.0) ** 2))
            z_neck = math.exp(-(((x - 128) / 26.0) ** 2 + ((y - 205) / 24.0) ** 2))
            excl = (
                (1.0 - math.exp(-(((x - 142) / 11.5) ** 2 + ((y - 108) / 6.8) ** 2)))
                * (1.0 - math.exp(-(((x - 191) / 10.5) ** 2 + ((y - 109) / 6.8) ** 2)))
                * (1.0 - math.exp(-(((x - 144) / 18.0) ** 2 + ((y - 98) / 5.8) ** 2)))
                * (1.0 - math.exp(-(((x - 190) / 14.0) ** 2 + ((y - 99) / 5.8) ** 2)))
                * (1.0 - math.exp(-(((x - 177) / 12.5) ** 2 + ((y - 138) / 11.5) ** 2)))
                * (1.0 - math.exp(-(((x - 171) / 18.5) ** 2 + ((y - 166) / 9.5) ** 2)))
            )
            zone = min(1.0, z_forehead * 0.95 + z_glab * 0.9 + z_eye_l * 0.95 + z_eye_r * 0.8 + z_naso * 0.85 + z_neck * 0.55) * excl
            val = smooth_acc[y * W + x] * zone * strength
            rgb.append((54, 34, 24))
            alpha.append(min(max_alpha, clamp01((val - 2.0) / 24.0)))
    return rgb, alpha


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
            rgb, a = extract_diff(load_rgb(src), load_rgb(base_p), outfit_region, 17.0, 42.0, solid_dark_torso=True)
        elif mode == 'hair':
            rgb, a = extract_diff(load_rgb(src), load_rgb(base_p), hair_crown_region, 14.0, 35.0)
        elif mode == 'beard':
            fn = mustache_only_region if '--mustache-only' in flags else beard_full_region
            rgb, a = extract_diff(load_rgb(src), load_rgb(base_p), fn, 14.0, 35.0)
        elif mode == 'back':
            rgb, a = extract_diff(load_rgb(src), load_rgb(base_p), back_hair_region, 14.0, 35.0)
        elif mode == 'aging':
            rgb, a = extract_aging(src, base_p)
        else:
            raise SystemExit(f'Unknown mode: {mode}')
        save_webp(rgb, a, out_p)
    sz = pathlib.Path(out_p).stat().st_size / 1024.0
    print(f'Wrote {out_p} ({sz:.1f} KB)')


if __name__ == '__main__':
    main()
