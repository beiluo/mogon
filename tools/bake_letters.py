"""
Bakes every uppercase A-Z glyph of the display font into high-quality 3D-looking
sprites for the WORDFORGE Boss Dictation desktop app:

  * intact letters (forged titanium-silver for dark elemental arenas, molten gold for FEVER)
  * 3 fractured slabs per letter (cut with jagged cracks, glowing molten seams baked in)
  * 24 small 3D debris chunks (12 forged-steel + 12 fever-gold) for shatter explosions

Everything is lit with a signed-distance height field (bevel + diffuse + specular
+ Fresnel rim + studio gradient) and an extruded 3D side wall, then shelf-packed
into 5 compact RGBA PNG atlases under src/assets/letters/ and typed metadata in
src/game/glyphMeta.ts.

Run:  python tools/bake_letters.py
"""
import math
import os
import random
from PIL import Image, ImageDraw, ImageFont
import numpy as np
from scipy import ndimage as ndi

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "src", "assets", "letters")
META_PATH = os.path.join(ROOT, "src", "game", "glyphMeta.ts")
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(os.path.dirname(META_PATH), exist_ok=True)

FONT_CANDIDATES = [
    "C:/Windows/Fonts/seguibl.ttf",
    "C:/Windows/Fonts/ariblk.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
    "/System/Library/Fonts/Supplemental/Arial Black.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]


def resolve_font(size: int) -> ImageFont.FreeTypeFont:
    for path in FONT_CANDIDATES:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


EM = 188
FONT = resolve_font(EM)
ASC, DESC = FONT.getmetrics()
H_BBOX = FONT.getbbox("H")
CAP = ASC - H_BBOX[1]  # cap height in sprite pixels
PAD_TOP = 10
PAD_X = 24
EXTR_DX = 0.052 * CAP
EXTR_DY = 0.175 * CAP
HALO = 15
STEPS = 16

LIGHT = np.array([-0.44, -0.74, 0.56], np.float32)
LIGHT = LIGHT / np.linalg.norm(LIGHT)
VIEW_H = LIGHT + np.array([0.0, 0.0, 1.0], np.float32)
VIEW_H = VIEW_H / np.linalg.norm(VIEW_H)

# 「古玉宣石 · 墨壁金裂」 Kintsugi Xuan-Jade & Sumi-Ink Stone
# Top sculpted face: warm antique Xuan-ivory (#FAF2E4 -> #E5D4B8 -> #BFA886), ZERO cool blue chrome!
# Sidewalls: warm charcoal sumi-ink stone (#3C2F28 -> #1A1412) with subtle bronze edge.
PAL_STEEL = dict(
    base=np.array([229, 212, 184], np.float32),       # #E5D4B8 warm parchment-jade mid
    amb=0.52,
    kd=0.58,
    ks=0.38,
    spec_col=np.array([255, 249, 236], np.float32),   # warm alabaster-cream specular
    shin=24.0,
    kr=0.20,
    rim_col=np.array([248, 234, 206], np.float32),    # warm Xuan-ivory Fresnel rim
    grad_top=1.10,                                     # -> ~#FAF2E4 top
    grad_bot=0.80,                                     # -> ~#BFA886 lower shade
    side_near=np.array([68, 53, 44], np.float32),     # warm charcoal sumi-ink + aged bronze catchlight
    side_far=np.array([26, 20, 18], np.float32),      # #1A1412 deep sumi-ink base
)

# 「古寺鎏金 · 朱砂金缮」 Imperial Brushed Antique Gold & Cinnabar Lacquer (FEVER)
PAL_GOLD = dict(
    base=np.array([232, 182, 72], np.float32),        # #E8B648 brushed antique gold
    amb=0.50,
    kd=0.62,
    ks=0.78,
    spec_col=np.array([255, 246, 214], np.float32),   # #FFF6D6 warm imperial highlight
    shin=34.0,
    kr=0.26,
    rim_col=np.array([255, 230, 158], np.float32),
    grad_top=1.12,                                     # -> #FFF5D4 highlight
    grad_bot=0.76,                                     # -> #9E681A antique bronze-gold shadow
    side_near=np.array([96, 48, 22], np.float32),     # deep cinnabar-lacquer bronze wall
    side_far=np.array([40, 18, 10], np.float32),      # #28120A dark lacquer base
)

# Kintsugi fracture lacquer: cinnabar-vermilion (#E64E24) + molten antique gold (#F4BC52)
CINNABAR = np.array([230, 78, 36], np.float32)
KINTSUGI_GOLD = np.array([244, 188, 82], np.float32)
HOT_CORE = np.array([255, 244, 206], np.float32)


def face_shade(alpha, pal, light_boost=1.0):
    """Shades the front face of a mask with bevel + diffuse + specular + rim."""
    m = alpha > 0.5
    dist = ndi.distance_transform_edt(m).astype(np.float32)
    bw = 0.088 * CAP
    t = np.clip(dist / bw, 0.0, 1.0)
    height = bw * (1.0 - (1.0 - t) ** 2)
    gy, gx = np.gradient(height)
    k = 1.45
    nx = -gx * k
    ny = -gy * k
    nz = np.ones_like(nx)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx /= ln
    ny /= ln
    nz /= ln
    diff = np.clip(nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2], 0.0, 1.0)
    spec = np.clip(nx * VIEW_H[0] + ny * VIEW_H[1] + nz * VIEW_H[2], 0.0, 1.0) ** pal["shin"]
    fres = (1.0 - np.clip(nz, 0.0, 1.0)) ** 2.0

    ys = np.arange(alpha.shape[0], dtype=np.float32)[:, None]
    cap_top_y = PAD_TOP + H_BBOX[1]
    v = np.clip((ys - cap_top_y) / CAP, 0.0, 1.0)
    grad = pal["grad_top"] + (pal["grad_bot"] - pal["grad_top"]) * v

    shade = pal["amb"] + pal["kd"] * diff * light_boost
    col = pal["base"][None, None, :] * (shade * grad)[..., None]
    col = col + pal["spec_col"][None, None, :] * (spec * pal["ks"] * grad)[..., None]
    col = col + pal["rim_col"][None, None, :] * (fres * pal["kr"])[..., None]
    return np.clip(col, 0.0, 255.0), dist


def composite_over(bottom_rgb, bottom_a, top_rgb, top_a):
    """Straight-alpha Porter-Duff over."""
    a = np.clip(top_a, 0.0, 1.0)
    out_a = a + bottom_a * (1.0 - a)
    out_premul = top_rgb * a[..., None] + bottom_rgb * bottom_a[..., None] * (1.0 - a[..., None])
    out_rgb = out_premul / np.maximum(out_a, 1e-5)[..., None]
    return out_rgb, out_a


def compose_lit(alpha, face_rgb, pal, halo=None, edge_glow=None):
    """Puts the extruded side walls, optional molten halo, and the front face together."""
    h, w = alpha.shape
    rgb = np.zeros((h, w, 3), np.float32)
    out_a = np.zeros((h, w), np.float32)
    if halo is not None:
        ha = np.clip(halo, 0.0, 1.0) * 0.68
        halo_rgb = np.broadcast_to(np.array([234, 126, 48], np.float32)[None, None, :], (h, w, 3)).copy()
        rgb, out_a = composite_over(rgb, out_a, halo_rgb, ha)

    ys = (np.arange(h, dtype=np.float32)[:, None] / max(1, h)) * np.ones((1, w), np.float32)
    for k in range(STEPS, 0, -1):
        t = k / STEPS
        sh_a = ndi.shift(alpha, (EXTR_DY * t, EXTR_DX * t), order=1, mode="constant", cval=0.0)
        c = pal["side_far"] + (pal["side_near"] - pal["side_far"]) * (t ** 0.72)
        layer = np.broadcast_to(c[None, None, :], (h, w, 3)).copy()
        layer *= (1.06 - 0.16 * ys)[..., None]
        if edge_glow is not None:
            sh_e = ndi.shift(edge_glow, (EXTR_DY * t, EXTR_DX * t), order=1, mode="constant", cval=0.0)
            mix_e = np.clip(sh_e * 1.45, 0.0, 1.0)[..., None] * 0.85
            layer = layer * (1.0 - mix_e) + CINNABAR[None, None, :] * mix_e
        rgb, out_a = composite_over(rgb, out_a, layer, np.clip(sh_a, 0.0, 1.0))

    rgb, out_a = composite_over(rgb, out_a, face_rgb, alpha)
    return rgb, out_a


def to_rgba(rgb, a):
    rgba = np.zeros((rgb.shape[0], rgb.shape[1], 4), np.uint8)
    rgba[..., :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    rgba[..., 3] = np.clip(np.round(a * 255.0), 0, 255).astype(np.uint8)
    return rgba


def crop_to_content(rgba):
    a = rgba[..., 3]
    ys = np.where(a.max(axis=1) > 2)[0]
    xs = np.where(a.max(axis=0) > 2)[0]
    if len(ys) == 0 or len(xs) == 0:
        return rgba, 0, 0
    y0, y1 = ys[0], ys[-1] + 1
    x0, x1 = xs[0], xs[-1] + 1
    return rgba[y0:y1, x0:x1], x0, y0


def make_cut(xs, cx, y_c, slope, amp, rng):
    """A jagged polyline crack across the letter."""
    n = 5
    x_min, x_max = xs[0], xs[-1]
    kx = np.linspace(x_min, x_max, n)
    kx[1:-1] += np.array([rng.uniform(-0.12, 0.12) for _ in range(n - 2)]) * (x_max - x_min) / n
    ky = y_c + slope * (kx - cx) + np.array([rng.uniform(-1.0, 1.0) for _ in range(n)]) * amp
    ky[0] = y_c + slope * (kx[0] - cx) + rng.uniform(-0.4, 0.4) * amp
    ky[-1] = y_c + slope * (kx[-1] - cx) + rng.uniform(-0.4, 0.4) * amp
    return np.interp(xs, kx, ky)


def glyph_cell(ch):
    bbox = FONT.getbbox(ch)
    adv = FONT.getlength(ch)
    cell_w = int(math.ceil(adv + 2 * PAD_X))
    cell_h = int(math.ceil(PAD_TOP + bbox[3] + EXTR_DY + HALO + 4))
    img = Image.new("L", (cell_w, cell_h), 0)
    d = ImageDraw.Draw(img)
    d.text((PAD_X, PAD_TOP), ch, font=FONT, fill=255)
    alpha = np.asarray(img, dtype=np.float32) / 255.0

    base = PAD_TOP + ASC
    mid_y = base - 0.5 * CAP
    return dict(
        ch=ch,
        alpha=alpha,
        cell_w=cell_w,
        cell_h=cell_h,
        ax=PAD_X + adv / 2.0,
        ay=base,
        adv=adv,
        mid_y=mid_y,
        base_y=base,
    )


def intact_tiles(cell, pal):
    alpha = cell["alpha"]
    face, _ = face_shade(alpha, pal)
    rgb, a = compose_lit(alpha, face, pal)
    rgba = to_rgba(rgb, a)
    rgba, ox, oy = crop_to_content(rgba)
    return rgba, cell["ax"] - ox, cell["ay"] - oy


def slab_tiles(cell, pal):
    """Splits the glyph into three jagged slabs with glowing molten fracture edges."""
    alpha = cell["alpha"]
    h, w = alpha.shape
    m = alpha > 0.5
    full_dist = ndi.distance_transform_edt(m).astype(np.float32)
    rng = random.Random(ord(cell["ch"]) * 7919 + 17)
    xs = np.arange(w, dtype=np.float32)
    cx = cell["ax"]
    cut1 = make_cut(xs, cx, cell["mid_y"] - 0.105 * CAP, rng.uniform(-0.22, 0.22), 0.035 * CAP, rng)
    cut2 = make_cut(xs, cx, cell["mid_y"] + 0.115 * CAP, rng.uniform(-0.22, 0.22), 0.035 * CAP, rng)
    yy = np.arange(h, dtype=np.float32)[:, None]
    band = np.zeros((h, w), np.uint8)
    band[yy >= cut1[None, :]] = 1
    band[yy >= cut2[None, :]] = 2

    out = []
    glow_w = 0.078 * CAP
    for b in range(3):
        sel = band == b
        chunk_alpha = alpha * sel.astype(np.float32)
        if chunk_alpha.sum() < 220:
            out.append(None)
            continue
        cm = chunk_alpha > 0.5
        cdist = ndi.distance_transform_edt(cm).astype(np.float32)
        internal = full_dist > 2.5
        g = np.clip(1.0 - (cdist - 0.6) / glow_w, 0.0, 1.0) ** 1.45
        g = g * internal * cm
        core = np.clip(1.0 - (cdist - 0.4) / 3.0, 0.0, 1.0) ** 1.4
        core = core * internal * cm

        face, _ = face_shade(chunk_alpha, pal)
        crack_col = CINNABAR * 0.45 + KINTSUGI_GOLD * 0.55
        face = face * (1.0 - 0.86 * g[..., None]) + crack_col[None, None, :] * (g[..., None] * 1.02)
        face = face + HOT_CORE[None, None, :] * (core[..., None] * 0.82)
        face = np.clip(face, 0.0, 255.0)

        edge = (cm & (cdist <= 1.5) & internal).astype(np.float32)
        halo = np.clip(ndi.gaussian_filter(edge, sigma=0.060 * CAP) * 3.0, 0.0, 1.0)
        edge_glow = np.clip(ndi.gaussian_filter(edge, 1.2) * 1.25, 0.0, 1.0)

        rgb, a = compose_lit(chunk_alpha, face, pal, halo=halo, edge_glow=edge_glow)
        rgba = to_rgba(rgb, a)

        ys, xs_idx = np.nonzero(cm)
        px = float(xs_idx.mean())
        py = float(ys.mean())
        crop, ox, oy = crop_to_content(rgba)
        out.append(dict(
            rgba=crop,
            x=0,
            y=0,
            w=crop.shape[1],
            h=crop.shape[0],
            px=px - ox,
            py=py - oy,
            ax=cell["ax"] - ox,
            ay=cell["ay"] - oy,
        ))
    return out


def debris_tiles():
    tiles = []
    rng = random.Random(90210)
    for pal_name, pal in (("g", PAL_STEEL), ("y", PAL_GOLD)):
        for k in range(12):
            size = 88
            img = Image.new("L", (size, size), 0)
            d = ImageDraw.Draw(img)
            n = rng.randint(5, 7)
            cx = cy = size / 2
            r = rng.uniform(22, 34)
            angs = sorted(rng.uniform(0, math.tau) for _ in range(n))
            pts = []
            for a in angs:
                rr = r * rng.uniform(0.55, 1.0)
                pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
            d.polygon(pts, fill=255)
            alpha = np.asarray(img, dtype=np.float32) / 255.0
            cm = alpha > 0.5
            cdist = ndi.distance_transform_edt(cm).astype(np.float32)
            g = np.clip(1.0 - (cdist - 0.9) / 2.6, 0.0, 1.0) * cm
            g = g ** 1.6
            core = np.clip(1.0 - (cdist - 0.4) / 1.5, 0.0, 1.0) * cm
            core = core ** 1.4
            face, _ = face_shade(alpha, pal, light_boost=1.0)
            crack_col = CINNABAR * 0.48 + KINTSUGI_GOLD * 0.52
            face = face * (1.0 - 0.68 * g[..., None]) + crack_col[None, None, :] * (g[..., None] * 0.68)
            face = face + HOT_CORE[None, None, :] * (core[..., None] * 0.46)
            face = np.clip(face, 0.0, 255.0)
            edge = (cm & (cdist <= 1.4)).astype(np.float32)
            halo = np.clip(ndi.gaussian_filter(edge, sigma=3.0) * 1.6, 0.0, 1.0) * 0.6
            edge_glow = np.clip(ndi.gaussian_filter(edge, 1.0) * 1.2, 0.0, 1.0)
            rgb, a = compose_lit(alpha, face, pal, halo=halo, edge_glow=edge_glow)
            rgba = to_rgba(rgb, a)
            crop, _, _ = crop_to_content(rgba)
            tiles.append(dict(key=f"{pal_name}{k}", rgba=crop, w=crop.shape[1], h=crop.shape[0], pal=pal_name))
    return tiles


def pack_atlas(tiles, max_width=2048, pad=2):
    """Shelf-packs RGBA tiles. Returns (atlas PIL image, rects {key: (x,y,w,h)})."""
    order = sorted(tiles, key=lambda t: (-t["h"], -t["w"]))
    x = pad
    y = pad
    shelf_h = 0
    rects = {}
    for t in order:
        w, h = t["w"], t["h"]
        if x + w + pad > max_width:
            x = pad
            y += shelf_h + pad
            shelf_h = 0
        rects[t["key"]] = (x, y, w, h)
        x += w + pad
        shelf_h = max(shelf_h, h)
    atlas_h = y + shelf_h + pad
    atlas = np.zeros((atlas_h, max_width, 4), np.uint8)
    for t in tiles:
        rx, ry, rw, rh = rects[t["key"]]
        atlas[ry:ry + rh, rx:rx + rw] = t["rgba"]
    used_w = 0
    for _, (rx, _, rw, _) in rects.items():
        used_w = max(used_w, rx + rw + pad)
    used_w = int(math.ceil(used_w / 4.0) * 4)
    atlas = atlas[:, :used_w]
    return Image.fromarray(atlas, "RGBA"), rects


def main():
    chars = [chr(c) for c in range(ord("A"), ord("Z") + 1)]
    intact_g, intact_y = [], []
    slabs_g, slabs_y = [], []
    meta = {}
    for ch in chars:
        cell = glyph_cell(ch)
        rg, axg, ayg = intact_tiles(cell, PAL_STEEL)
        ry, axy, ayy = intact_tiles(cell, PAL_GOLD)
        intact_g.append(dict(key=ch, rgba=rg, w=rg.shape[1], h=rg.shape[0]))
        intact_y.append(dict(key=ch, rgba=ry, w=ry.shape[1], h=ry.shape[0]))
        sg = slab_tiles(cell, PAL_STEEL)
        sy = slab_tiles(cell, PAL_GOLD)
        entry = dict(
            em=EM,
            adv=cell["adv"],
            intact=None,
            intactGold=None,
            slabs=[],
        )
        entry["_intact"] = dict(ax=axg, ay=ayg, w=rg.shape[1], h=rg.shape[0])
        entry["_intactGold"] = dict(ax=axy, ay=ayy, w=ry.shape[1], h=ry.shape[0])
        for b, s in enumerate(sg):
            if s is None or sy[b] is None:
                entry["slabs"].append(None)
                continue
            slabs_g.append(dict(key=f"{ch}{b}", rgba=s["rgba"], w=s["w"], h=s["h"]))
            slabs_y.append(dict(key=f"{ch}{b}", rgba=sy[b]["rgba"], w=sy[b]["w"], h=sy[b]["h"]))
            entry["slabs"].append(dict(pivotX=s["px"], pivotY=s["py"], ax=s["ax"], ay=s["ay"]))
        meta[ch] = entry

    debris = debris_tiles()

    img_ig, rects_ig = pack_atlas(intact_g)
    img_iy, rects_iy = pack_atlas(intact_y)
    img_sg, rects_sg = pack_atlas(slabs_g)
    img_sy, rects_sy = pack_atlas(slabs_y)
    img_db, rects_db = pack_atlas(debris)

    img_ig.save(os.path.join(OUT_DIR, "letters_intact.webp"), format="WEBP", quality=88, method=6)
    img_iy.save(os.path.join(OUT_DIR, "letters_gold.webp"), format="WEBP", quality=88, method=6)
    img_sg.save(os.path.join(OUT_DIR, "slabs_graphite.webp"), format="WEBP", quality=88, method=6)
    img_sy.save(os.path.join(OUT_DIR, "slabs_gold.webp"), format="WEBP", quality=88, method=6)
    img_db.save(os.path.join(OUT_DIR, "debris.webp"), format="WEBP", quality=88, method=6)

    for ch, entry in meta.items():
        r = rects_ig[ch]
        ig = entry["_intact"]
        entry["intact"] = dict(x=r[0], y=r[1], w=r[2], h=r[3], ax=ig["ax"], ay=ig["ay"])
        r = rects_iy[ch]
        iy = entry["_intactGold"]
        entry["intactGold"] = dict(x=r[0], y=r[1], w=r[2], h=r[3], ax=iy["ax"], ay=iy["ay"])
        slabs = []
        for b, s in enumerate(entry["slabs"]):
            if s is None:
                continue
            r = rects_sg[f"{ch}{b}"]
            slabs.append(dict(
                x=r[0], y=r[1], w=r[2], h=r[3],
                pivotX=s["pivotX"], pivotY=s["pivotY"],
                ax=s["ax"], ay=s["ay"],
            ))
        entry["slabs"] = slabs
        del entry["_intact"]
        del entry["_intactGold"]

    debris_meta = []
    for t in debris:
        r = rects_db[t["key"]]
        debris_meta.append(dict(x=r[0], y=r[1], w=r[2], h=r[3], pal=t["pal"]))

    lines = []
    lines.append("// Generated by tools/bake_letters.py — do not edit by hand.")
    lines.append("export interface GlyphTile { x: number; y: number; w: number; h: number; ax: number; ay: number; }")
    lines.append("export interface SlabTile { x: number; y: number; w: number; h: number; pivotX: number; pivotY: number; ax: number; ay: number; }")
    lines.append("export interface GlyphEntry { em: number; adv: number; intact: GlyphTile; intactGold: GlyphTile; slabs: SlabTile[]; }")
    lines.append("export interface DebrisTile { x: number; y: number; w: number; h: number; pal: \"g\" | \"y\"; }")
    lines.append(f"export const GLYPH_EM = {EM};")
    lines.append("export const GLYPHS: Record<string, GlyphEntry> = {")
    for ch in chars:
        e = meta[ch]
        lines.append(f"  {ch}: {{")
        lines.append(f"    em: {e['em']}, adv: {e['adv']:.2f},")
        for key in ("intact", "intactGold"):
            t = e[key]
            lines.append(
                f"    {key}: {{ x: {t['x']}, y: {t['y']}, w: {t['w']}, h: {t['h']}, ax: {t['ax']:.2f}, ay: {t['ay']:.2f} }},"
            )
        lines.append("    slabs: [")
        for s in e["slabs"]:
            lines.append(
                f"      {{ x: {s['x']}, y: {s['y']}, w: {s['w']}, h: {s['h']}, pivotX: {s['pivotX']:.2f}, pivotY: {s['pivotY']:.2f}, ax: {s['ax']:.2f}, ay: {s['ay']:.2f} }},"
            )
        lines.append("    ],")
        lines.append("  },")
    lines.append("};")
    lines.append("export const DEBRIS: DebrisTile[] = [")
    for d in debris_meta:
        lines.append(f"  {{ x: {d['x']}, y: {d['y']}, w: {d['w']}, h: {d['h']}, pal: \"{d['pal']}\" }},")
    lines.append("];")
    with open(META_PATH, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")

    total = sum(os.path.getsize(os.path.join(OUT_DIR, n)) for n in (
        "letters_intact.webp", "letters_gold.webp", "slabs_graphite.webp", "slabs_gold.webp", "debris.webp"))
    print("Baked 26 glyphs + 24 debris chunks.")
    print("Atlas sizes:", img_ig.size, img_iy.size, img_sg.size, img_sy.size, img_db.size)
    print("Total WebP bytes:", total)


if __name__ == "__main__":
    main()
