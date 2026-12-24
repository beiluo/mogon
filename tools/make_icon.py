"""Generate the 墨攻 (MOGONG) Chinese Ink-Wash app icon (1024x1024 RGBA PNG).

Design: Warm Xuan-paper (#F3ECE0) rounded squircle tile with fibrous paper
grain, soft layered sumi-ink mountain wash silhouettes, a dynamic dry-brush
circular ink splash (飞白墨环) with scattered ink droplets, a commanding
calligraphic dark sumi-ink 「墨」 centerpiece, and a traditional carved
vermilion seal stamp (#C82822) bearing 「攻」 tucked at bottom-right.
"""
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icon.png"

FONT_CALLIG = r"C:\Windows\Fonts\STXINGKA.TTF"  # 华文行楷 (flowing ink calligraphy)
FONT_SEAL = r"C:\Windows\Fonts\STLITI.TTF"      # 华文隶书 (classical seal/clerical script)

S = 2048  # 2x supersampled working canvas -> downsampled cleanly to 1024x1024
OUT_SIZE = 1024


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def make_fbm_noise(size, seed=19):
    """Lightweight multi-octave smooth noise for paper fibers & ink-wash clouds."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((size, size), np.float32)
    amp = 0.55
    for grid in (16, 40, 110, 260):
        low = rng.normal(0.0, 1.0, (grid, grid)).astype(np.float32)
        up = np.asarray(
            Image.fromarray(low, mode="F").resize((size, size), Image.BICUBIC),
            dtype=np.float32,
        )
        acc += up * amp
        amp *= 0.5
    acc -= acc.mean()
    std = acc.std() + 1e-6
    return acc / std


def build_xuan_tile(fbm):
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    p = np.stack([xx - S / 2.0, yy - S / 2.0], axis=-1)
    half = S * 0.455  # macOS-friendly ~9% margin
    radius = S * 0.222
    q = np.abs(p) - (half - radius)
    outside = np.linalg.norm(np.maximum(q, 0.0), axis=-1)
    inside = np.minimum(np.maximum(q[..., 0], q[..., 1]), 0.0)
    d = outside + inside - radius
    alpha = np.clip(0.5 - d, 0.0, 1.0)

    tx = xx / S
    ty = yy / S

    # Warm Xuan paper gradient: luminous top-left ivory -> rich aged parchment bottom-right
    c_top = np.array([247, 242, 232], np.float32)
    c_mid = np.array([243, 236, 224], np.float32)
    c_bot = np.array([228, 217, 198], np.float32)
    g = np.clip(ty * 0.85 + tx * 0.22, 0.0, 1.0)
    rgb = np.where(
        g[..., None] < 0.5,
        c_top + (c_mid - c_top) * (g[..., None] / 0.5),
        c_mid + (c_bot - c_mid) * ((g[..., None] - 0.5) / 0.5),
    )

    # Subtle paper fiber & warm tea-wash variation
    rgb += fbm[..., None] * np.array([4.2, 3.8, 3.0], np.float32)

    # Soft directional paper fibers
    rng = np.random.default_rng(108)
    fine = rng.normal(0.0, 1.8, (S, S)).astype(np.float32)
    fibers = gaussian_filter(fine, sigma=(0.8, 4.5)) * 1.4
    rgb += fibers[..., None] * np.array([2.2, 1.9, 1.4], np.float32)

    # Subtle inner edge vignette & ink hairline border
    vignette = smoothstep(0.32, 0.62, np.hypot(tx - 0.5, ty - 0.5))
    rgb -= vignette[..., None] * np.array([14, 15, 16], np.float32)

    # Tactile top highlight & bottom paper rim
    edge = np.clip(1.0 - np.abs(d + 8.0) / 8.0, 0.0, 1.0) * (d < 0)
    top_rim = np.clip(-(ty - 0.5) * 2.0, 0.0, 1.0)
    rgb += (edge * top_rim)[..., None] * np.array([18, 16, 12], np.float32)
    rgb -= (edge * (1.0 - top_rim))[..., None] * np.array([28, 25, 21], np.float32)

    # Delicate inner antique-ink frame line (subtle classical scroll framing)
    inner_line = np.clip(1.0 - np.abs(d + 36.0) / 3.5, 0.0, 1.0) * (d < 0)
    rgb = rgb * (1.0 - inner_line[..., None] * 0.14) + np.array([58, 50, 44], np.float32) * (inner_line[..., None] * 0.14)

    return np.clip(rgb, 0, 255), alpha, d


def paint_mountain_wash(rgb, fbm):
    """Layered distant sumi-ink mountain silhouettes in the lower background."""
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    tx = xx / S
    ty = yy / S

    # Far misty mountain ridge
    ridge1 = (
        0.73
        - 0.095 * np.exp(-((tx - 0.24) / 0.20) ** 2)
        - 0.075 * np.exp(-((tx - 0.74) / 0.24) ** 2)
        - 0.030 * np.sin(tx * math.tau * 2.1 + 0.5)
        + fbm * 0.009
    )
    m1 = smoothstep(ridge1 - 0.016, ridge1 + 0.025, ty) * smoothstep(0.98, 0.75, ty)
    m1_wash = np.clip(m1 * (0.14 + 0.04 * np.clip(fbm, -1, 1)), 0.0, 0.22)
    ink_far = np.array([72, 68, 66], np.float32)
    rgb[:] = rgb * (1.0 - m1_wash[..., None]) + ink_far * m1_wash[..., None]

    # Closer darker ink-wash foothills
    ridge2 = (
        0.82
        - 0.068 * np.exp(-((tx - 0.16) / 0.18) ** 2)
        - 0.082 * np.exp(-((tx - 0.84) / 0.22) ** 2)
        + 0.020 * np.cos(tx * math.tau * 3.0)
        + fbm * 0.007
    )
    m2 = smoothstep(ridge2 - 0.010, ridge2 + 0.014, ty)
    # Soft water-mist fade toward the very bottom
    mist = smoothstep(0.97, 0.84, ty)
    m2_wash = np.clip(m2 * (0.15 + 0.09 * mist), 0.0, 0.26)
    ink_near = np.array([42, 38, 36], np.float32)
    rgb[:] = rgb * (1.0 - m2_wash[..., None]) + ink_near * m2_wash[..., None]


def paint_enso_brush(rgb, fbm):
    """Sweeping circular calligraphic sumi-ink brush arc (飞白墨环) + ink droplets."""
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    cx, cy = S * 0.485, S * 0.495
    dx = xx - cx
    dy = yy - cy
    r = np.hypot(dx, dy)
    ang = np.arctan2(dy, dx)  # -pi..pi

    # Unwrap angle starting from upper-right opening (~ -0.55 rad) sweeping counter-clockwise
    t_ang = ((ang + 0.55) % math.tau) / math.tau  # 0..1 around the circle

    # Slightly organic hand-drawn radius and tapering brush width
    r_target = S * (0.345 + 0.012 * np.sin(ang * 2.0 + 0.6) + 0.007 * np.cos(ang * 3.0 - 0.4))
    width = S * (0.044 * np.maximum(0.0, np.sin(np.clip(t_ang * 1.06, 0.0, 1.0) * math.pi)) ** 0.65 + 0.010)
    # Open brush tail gap near t_ang ~ 0.92..1.0
    arc_env = smoothstep(0.0, 0.05, t_ang) * smoothstep(0.95, 0.80, t_ang)

    # Radial distance from stroke spine + organic dry-brush variation (飞白)
    dist = np.abs(r - r_target + fbm * 9.0)
    core = np.clip(1.0 - smoothstep(width * 0.50, width * 1.10, dist), 0.0, 1.0) * arc_env

    # Organic dry-brush paper-skipping near the tapering brush tail (no synthetic sine ripples)
    dry_strength = smoothstep(0.50, 0.92, t_ang)
    organic_dry = smoothstep(-0.35, 0.65, fbm)
    stroke_a = core * (1.0 - dry_strength * 0.52 * (1.0 - organic_dry))
    # Subtle soft water-ink bleed around stroke
    bleed = gaussian_filter(stroke_a, sigma=16.0) * 0.24
    ring_a = np.clip(stroke_a * 0.34 + bleed, 0.0, 0.44)

    ink_wash = np.array([30, 26, 24], np.float32)
    rgb[:] = rgb * (1.0 - ring_a[..., None]) + ink_wash * ring_a[..., None]

    # Dynamic flying ink splash droplets around the brush arc
    drop_img = Image.new("L", (S, S), 0)
    dd = ImageDraw.Draw(drop_img)
    drops = [
        (0.18, 0.30, 24), (0.145, 0.34, 12), (0.21, 0.25, 9),
        (0.76, 0.22, 22), (0.81, 0.26, 13), (0.72, 0.18, 10),
        (0.24, 0.77, 19), (0.19, 0.74, 11),
        (0.84, 0.44, 15), (0.86, 0.49, 8),
        (0.32, 0.16, 12),
    ]
    for fx, fy, rad in drops:
        px, py = fx * S, fy * S
        dd.ellipse((px - rad, py - rad, px + rad, py + rad), fill=255)
    drop_a = np.asarray(drop_img, np.float32) / 255.0
    drop_a = np.clip(drop_a * 0.78 + gaussian_filter(drop_a, sigma=3.5) * 0.22, 0.0, 0.85)
    dark_ink = np.array([28, 24, 22], np.float32)
    rgb[:] = rgb * (1.0 - drop_a[..., None]) + dark_ink * drop_a[..., None]


def paint_calligraphy_mo(rgb, fbm):
    """Commanding dark sumi-ink calligraphic 「墨」 centerpiece."""
    font = ImageFont.truetype(FONT_CALLIG, 1220)
    tmp = Image.new("L", (1600, 1600), 0)
    ImageDraw.Draw(tmp).text((200, 150), "墨", font=font, fill=255)
    bbox = tmp.getbbox()
    glyph = tmp.crop(bbox)

    # Fit nicely inside the enso ring, shifted slightly upper-left to balance the seal
    target_h = int(S * 0.56)
    scale = target_h / glyph.height
    new_size = (max(1, int(round(glyph.width * scale))), target_h)
    glyph = glyph.resize(new_size, Image.LANCZOS)

    canvas = Image.new("L", (S, S), 0)
    gx = (S - new_size[0]) // 2 - int(S * 0.028)
    gy = (S - new_size[1]) // 2 - int(S * 0.015)
    canvas.paste(glyph, (gx, gy))
    mask = np.asarray(canvas, np.float32) / 255.0

    # Soft wet-ink paper spread / shadow aura behind strokes
    halo = gaussian_filter(mask, sigma=18.0) * 0.20
    halo_col = np.array([45, 39, 34], np.float32)
    rgb[:] = rgb * (1.0 - halo[..., None]) + halo_col * halo[..., None]

    # Subtle sumi-ink density variation (濃淡墨韵) across the strokes
    yy = np.linspace(0.0, 1.0, S, dtype=np.float32)[:, None]
    sumi_top = np.array([22, 19, 17], np.float32)
    sumi_bot = np.array([34, 29, 26], np.float32)
    ink_col = sumi_top * (1.0 - yy[..., None]) + sumi_bot * yy[..., None]
    ink_col = np.clip(ink_col + fbm[..., None] * 6.5, 10, 58)

    # Slight organic paper bite on ultra-thin edges only
    a = np.clip(mask * (0.985 - 0.03 * np.clip(-fbm, 0.0, 1.0)), 0.0, 1.0)
    rgb[:] = rgb * (1.0 - a[..., None]) + ink_col * a[..., None]


def paint_vermilion_seal(rgb, fbm):
    """Traditional carved vermilion square seal (朱砂印) bearing crisp ivory 「攻」 at bottom-right."""
    seal_sz = int(S * 0.25)
    pad = 40
    box = seal_sz + pad * 2
    r = 22

    # Solid seal outer body mask
    body_img = Image.new("L", (box, box), 0)
    bd = ImageDraw.Draw(body_img)
    bd.rounded_rectangle((pad, pad, pad + seal_sz, pad + seal_sz), radius=r, fill=255)

    # Bright ivory carved inner frame + 「攻」 glyph mask
    carve_img = Image.new("L", (box, box), 0)
    cd = ImageDraw.Draw(carve_img)
    inset = 22
    cd.rounded_rectangle(
        (pad + inset, pad + inset, pad + seal_sz - inset, pad + seal_sz - inset),
        radius=max(6, r - 8),
        outline=255,
        width=11,
    )

    seal_font = ImageFont.truetype(FONT_SEAL, int(seal_sz * 0.66))
    tmp = Image.new("L", (seal_sz, seal_sz), 0)
    ImageDraw.Draw(tmp).text((seal_sz * 0.1, seal_sz * 0.1), "攻", font=seal_font, fill=255)
    gb = tmp.getbbox()
    if gb:
        g_crop = tmp.crop(gb)
        tw = int(seal_sz * 0.64)
        th = int(seal_sz * 0.64)
        sc = min(tw / g_crop.width, th / g_crop.height)
        g_res = g_crop.resize(
            (max(1, int(g_crop.width * sc)), max(1, int(g_crop.height * sc))),
            Image.LANCZOS,
        )
        ox = pad + (seal_sz - g_res.width) // 2
        oy = pad + (seal_sz - g_res.height) // 2
        carve_img.paste(g_res, (ox, oy))

    # Subtle hand-stamped tilt (-3.2 degrees)
    body_rot = body_img.rotate(-3.2, resample=Image.BICUBIC, expand=True)
    carve_rot = carve_img.rotate(-3.2, resample=Image.BICUBIC, expand=True)

    sx = int(S * 0.625)
    sy = int(S * 0.605)
    body_canvas = Image.new("L", (S, S), 0)
    carve_canvas = Image.new("L", (S, S), 0)
    body_canvas.paste(body_rot, (sx, sy))
    carve_canvas.paste(carve_rot, (sx, sy))

    b_mask = np.asarray(body_canvas, np.float32) / 255.0
    c_mask = np.asarray(carve_canvas, np.float32) / 255.0

    # Soft warm shadow beneath the stamped chop
    s_shadow = gaussian_filter(b_mask, sigma=12.0) * 0.18
    rgb[:] = rgb * (1.0 - s_shadow[..., None]) + np.array([70, 20, 14], np.float32) * s_shadow[..., None]

    # Rich cinnabar vermilion (#C82822) with subtle hand-stamped ink-pad grain
    yy = np.linspace(0.0, 1.0, S, dtype=np.float32)[:, None]
    vermilion = (
        np.array([212, 44, 36], np.float32) * (1.0 - yy[..., None] * 0.12)
        + np.array([182, 30, 24], np.float32) * (yy[..., None] * 0.12)
    )
    vermilion = np.clip(vermilion + fbm[..., None] * 5.5, 0, 255)
    stamp_tex = np.clip(0.95 + 0.08 * fbm, 0.84, 1.0)
    b_alpha = np.clip(b_mask * stamp_tex, 0.0, 0.98)
    rgb[:] = rgb * (1.0 - b_alpha[..., None]) + vermilion * b_alpha[..., None]

    # Crisp luminous warm Xuan-ivory (#FAF4E8) inside the carved frame & 「攻」
    ivory = np.array([250, 244, 232], np.float32)
    c_alpha = np.clip(c_mask * b_mask * 0.96, 0.0, 1.0)
    rgb[:] = rgb * (1.0 - c_alpha[..., None]) + ivory * c_alpha[..., None]


def main():
    fbm = make_fbm_noise(S, seed=2026)
    rgb, tile_a, _ = build_xuan_tile(fbm)

    paint_mountain_wash(rgb, fbm)
    paint_enso_brush(rgb, fbm)
    paint_calligraphy_mo(rgb, fbm)
    paint_vermilion_seal(rgb, fbm)

    # Clip everything cleanly to the rounded squircle tile alpha
    arr = np.dstack([np.clip(rgb, 0, 255), np.clip(tile_a * 255.0, 0, 255)]).astype(np.uint8)
    img = Image.fromarray(arr, "RGBA").resize((OUT_SIZE, OUT_SIZE), Image.LANCZOS)
    img.save(OUT, optimize=True)
    print(f"wrote {OUT} ({OUT.stat().st_size} bytes, {img.size[0]}x{img.size[1]})")


if __name__ == "__main__":
    main()
