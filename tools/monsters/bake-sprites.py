#!/usr/bin/env python3
"""
WordForge Monster RGBA Sprite-Sheet Baker

Converts raw pitch-black-background Muse Video 2 MP4 clips into pre-baked,
transparent RGBA PNG sprite sheets matching `MONSTER_SPRITE_SPEC` in `src/types.ts`:

  - Frame size: 320x320 px (every atlas <= 2048x2048 px; ~40.8 MB decoded RAM
    for the single active battle monster -> locked 60fps on modest laptops).
  - idle  : 36 frames, 6x6 (1920x1920), 12 fps, loop=True
  - attack: 24 frames, 6x4 (1920x1280), 16 fps, loop=False
  - hit   : 16 frames, 4x4 (1280x1280), 18 fps, loop=False
  - death : 24 frames, 6x4 (1920x1280), 12 fps, loop=False

Alpha Keying & Seamless Arena Blending:
  1. Border-seeded flood fill removes pure pitch-black exterior background
     (max RGB <= 9) without punching holes into dark interior scales/armor.
  2. Smooth luma/max-channel soft alpha (`blackFloor ~0.035` -> `solidKnee ~0.24`)
     preserves glowing flames, frost mist, lightning arcs, and soft fur edges.
  3. Un-premultiplication (`rgb / max(alpha, 0.22)`) keeps luminous rim edges
     vibrant with ZERO muddy black halo on any arena gradient.
  4. Soft outer-edge (5% L/R/T) and bottom-12% alpha feathering guarantees zero
     rectangular cutoffs even if wingtips or tails touch the source frame border.

Outputs:
  - `src/assets/monsters/<monsterId>/<state>.png`
  - `src/assets/monsters/manifest.json` (preserving any API task metadata)
  - `src/assets/monsters/sheets.ts` (typed NSH static imports ONLY for PNGs
    present on disk so `nsh check`/`build` always pass during partial batches)

Usage:
  python tools/monsters/bake-sprites.py
  python tools/monsters/bake-sprites.py --sample-dragon
  python tools/monsters/bake-sprites.py --monster=inferno-drake
  python tools/monsters/bake-sprites.py --input=idle2-t1-muse.mp4 --monster=inferno-drake --state=idle
"""

from __future__ import annotations

import argparse
import io
import json
import os
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = ROOT / "assets" / "monsters" / "raw"
OUT_DIR = ROOT / "src" / "assets" / "monsters"
MANIFEST_PATH = OUT_DIR / "manifest.json"
SHEETS_TS_PATH = OUT_DIR / "sheets.ts"
SAMPLE_DRAGON_MP4 = ROOT / "idle2-t1-muse.mp4"

MONSTER_IDS = [
    "inferno-drake",
    "frostfang-wolf",
    "volt-lion",
    "bramble-phantom",
    "astral-golem",
    "dune-scarab",
    "abyssal-leviathan",
    "umbra-batlord",
    "magma-colossus",
    "prism-kitsune",
]

# Exact mirror of MONSTER_SPRITE_SPEC in src/types.ts
SPRITE_SPEC = {
    "idle": {
        "frameWidth": 320,
        "frameHeight": 320,
        "cols": 6,
        "rows": 6,
        "frameCount": 36,
        "fps": 12,
        "loop": True,
    },
    "attack": {
        "frameWidth": 320,
        "frameHeight": 320,
        "cols": 6,
        "rows": 4,
        "frameCount": 24,
        "fps": 16,
        "loop": False,
    },
    "hit": {
        "frameWidth": 320,
        "frameHeight": 320,
        "cols": 4,
        "rows": 4,
        "frameCount": 16,
        "fps": 18,
        "loop": False,
    },
    "death": {
        "frameWidth": 320,
        "frameHeight": 320,
        "cols": 6,
        "rows": 4,
        "frameCount": 24,
        "fps": 12,
        "loop": False,
    },
}

PNG_SIG = b"\x89PNG\r\n\x1a\n"


def probe_duration(video_path: Path) -> float:
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        str(video_path),
    ]
    out = subprocess.check_output(cmd, text=True).strip()
    try:
        dur = float(out)
        return dur if dur > 0.1 else 4.0
    except ValueError:
        return 4.0


def extract_frames(video_path: Path, frame_count: int, width: int, height: int) -> list[np.ndarray]:
    duration = probe_duration(video_path)
    # Sample evenly across [0, duration) so seamless loop doesn't duplicate start/end frame
    sample_fps = frame_count / duration
    vf = (
        f"fps={sample_fps:.6f},"
        f"scale={width}:{height}:force_original_aspect_ratio=decrease:flags=lanczos,"
        f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black"
    )
    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-i",
        str(video_path),
        "-vf",
        vf,
        "-frames:v",
        str(frame_count),
        "-f",
        "image2pipe",
        "-vcodec",
        "png",
        "-",
    ]
    raw = subprocess.check_output(cmd)
    parts = raw.split(PNG_SIG)[1:]
    if not parts:
        raise RuntimeError(f"FFmpeg extracted 0 frames from {video_path}")

    frames: list[np.ndarray] = []
    for chunk in parts[:frame_count]:
        im = Image.open(io.BytesIO(PNG_SIG + chunk)).convert("RGB")
        frames.append(np.asarray(im, dtype=np.uint8))

    # Pad tail if source video was slightly shorter than expected
    while len(frames) < frame_count:
        frames.append(frames[-1].copy())
    return frames


def build_edge_feather_mask(h: int, w: int) -> np.ndarray:
    """Soft outer-edge (5% L/R/T) & bottom-12% alpha feathering."""
    yy = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    xx = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    left = np.clip(xx / 0.055, 0.0, 1.0)
    right = np.clip((1.0 - xx) / 0.055, 0.0, 1.0)
    top = np.clip(yy / 0.055, 0.0, 1.0)
    bottom = np.clip((1.0 - yy) / 0.12, 0.0, 1.0)
    m = left * right * top * bottom
    return m * m * (3.0 - 2.0 * m)


_FEATHER_CACHE: dict[tuple[int, int], np.ndarray] = {}


def key_black_background(
    rgb_u8: np.ndarray,
    *,
    is_death: bool = False,
    frame_progress: float = 0.0,
) -> np.ndarray:
    """
    Convert pitch-black-background RGB frame to clean straight-alpha RGBA:
      - Border-connected pitch-black pixels -> alpha 0
      - Soft luma/max-channel ramp (`blackFloor ~0.035` -> `solidKnee ~0.24`)
      - Enclosed dark interior protection (solid body, no see-through scales)
      - Edge un-premultiply (`rgb / max(alpha, 0.22)`) to preserve bright glow
      - Edge feathering on outer 5.5% L/R/T and 12% bottom
    """
    rgb = rgb_u8.astype(np.float32) / 255.0
    h, w, _ = rgb.shape

    maxc = rgb.max(axis=2)
    luma = 0.2126 * rgb[:, :, 0] + 0.7152 * rgb[:, :, 1] + 0.0722 * rgb[:, :, 2]
    signal = np.maximum(maxc, luma * 1.12)

    # 1. Exterior flood-fill from image border through pitch-black pixels
    #    PLUS remove large enclosed pitch-black pockets (e.g. gaps between wings & arms)
    black_floor = 0.045  # ~11.5/255 clears H.264 dark compression & black mist cleanly
    dark_mask = signal <= black_floor
    seed = np.zeros_like(dark_mask)
    seed[0, :] = dark_mask[0, :]
    seed[-1, :] = dark_mask[-1, :]
    seed[:, 0] = dark_mask[:, 0]
    seed[:, -1] = dark_mask[:, -1]
    exterior_bg = ndi.binary_propagation(seed, mask=dark_mask)

    # Any enclosed pure-black void >= 90 px (at 320x320) is an open gap (e.g. under-wing)
    enclosed_dark = dark_mask & (~exterior_bg)
    if np.any(enclosed_dark):
        labeled, num = ndi.label(enclosed_dark)
        if num > 0:
            sizes = np.bincount(labeled.ravel())
            large_voids = sizes >= 90
            large_voids[0] = False
            exterior_bg = exterior_bg | large_voids[labeled]

    # 2. Smooth luma/max-channel alpha ramp for glowing mist, embers, frost, fur edges
    solid_knee = 0.30  # ~76/255 gives silky translucent glow without gray noise
    t = np.clip((signal - black_floor) / (solid_knee - black_floor), 0.0, 1.0)
    luma_alpha = t * t * (3.0 - 2.0 * t)

    # 3. Solid interior protection for dark armor/scales/rock inside the opaque body
    #    (Threshold 0.10 + tiny closing + fill_holes keeps basalt rock, dark wings,
    #     and bronze carapace solid while keeping faint dark outer mist translucent.)
    if is_death:
        interior_weight = max(0.0, 1.0 - max(0.0, frame_progress - 0.25) / 0.30)
    else:
        interior_weight = 1.0

    if interior_weight > 0.0:
        solid_seed = (signal >= 0.10) & (~exterior_bg)
        closed_body = ndi.binary_closing(solid_seed, iterations=1) & (~exterior_bg)
        filled_body = ndi.binary_fill_holes(closed_body) & (~exterior_bg)
        dist_in = ndi.distance_transform_edt(filled_body).astype(np.float32)
        interior_alpha = np.clip((dist_in - 1.0) / 3.5, 0.0, 1.0) * interior_weight
    else:
        interior_alpha = 0.0

    alpha = np.where(exterior_bg, 0.0, np.maximum(luma_alpha, interior_alpha))

    # 4. Chroma-aware un-premultiply: lift saturated glowing edges (fire/ice/lightning/aurora)
    #    without brightening neutral dark charcoal rock/armor into light gray speckles.
    minc = rgb.min(axis=2)
    sat = (maxc - minc) / np.maximum(maxc, 1e-4)
    glow_factor = np.clip((sat - 0.14) / 0.35, 0.0, 1.0)
    denom = np.maximum(alpha, 0.22)
    unpremul = np.clip(rgb / denom[..., None], 0.0, 1.0)
    edge_mix = np.clip((0.88 - alpha) / 0.74, 0.0, 1.0) * glow_factor
    out_rgb = rgb * (1.0 - edge_mix[..., None]) + unpremul * edge_mix[..., None]
    out_rgb = np.where((alpha > 0.004)[..., None], out_rgb, 0.0)

    # 5. Soft edge & bottom-12% feathering
    feather = _FEATHER_CACHE.get((h, w))
    if feather is None:
        feather = build_edge_feather_mask(h, w)
        _FEATHER_CACHE[(h, w)] = feather
    alpha = alpha * feather

    # Smooth fade-to-zero on final 15% of death animation
    if is_death and frame_progress > 0.85:
        alpha = alpha * max(0.0, 1.0 - (frame_progress - 0.85) / 0.15)

    rgba = np.empty((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.clip(out_rgb * 255.0 + 0.5, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(alpha * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return rgba


def bake_video_to_sheet(
    video_path: Path,
    monster_id: str,
    state: str,
    *,
    quantize_colors: int = 0,
) -> dict:
    spec = SPRITE_SPEC[state]
    fw = spec["frameWidth"]
    fh = spec["frameHeight"]
    cols = spec["cols"]
    rows = spec["rows"]
    count = spec["frameCount"]
    atlas_w = cols * fw
    atlas_h = rows * fh

    t0 = time.perf_counter()
    frames = extract_frames(video_path, count, fw, fh)
    sheet = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))

    is_death = state == "death"
    for idx, frame in enumerate(frames):
        prog = idx / max(1, count - 1)
        rgba = key_black_background(frame, is_death=is_death, frame_progress=prog)
        r, c = divmod(idx, cols)
        sheet.paste(Image.fromarray(rgba, "RGBA"), (c * fw, r * fh))

    out_path = OUT_DIR / monster_id / f"{state}.png"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    if quantize_colors > 0:
        # Optional indexed RGBA quantization for ultra-small bundles
        sheet_out = sheet.quantize(colors=quantize_colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        sheet_out.save(out_path, format="PNG", optimize=True, compress_level=9)
    else:
        sheet.save(out_path, format="PNG", optimize=True, compress_level=9)

    # Emit lightweight 160x160 RGBA portrait from frame 0 of idle for Bestiary cards (~20KB disk / ~100KB RAM)
    if state == "idle":
        portrait_path = OUT_DIR / monster_id / "portrait.png"
        frame0 = sheet.crop((0, 0, fw, fh)).resize((160, 160), Image.Resampling.LANCZOS)
        frame0.save(portrait_path, format="PNG", optimize=True, compress_level=9)

    kb = out_path.stat().st_size / 1024.0
    dt = time.perf_counter() - t0
    print(
        f"  [baked] {monster_id}/{state}.png "
        f"({atlas_w}x{atlas_h}, {count}f @ {spec['fps']}fps) -> {kb:.1f} KB in {dt:.2f}s"
    )

    return {
        "state": state,
        "file": f"{monster_id}/{state}.png",
        "frameWidth": fw,
        "frameHeight": fh,
        "cols": cols,
        "rows": rows,
        "frameCount": count,
        "fps": spec["fps"],
        "loop": spec["loop"],
        "atlasWidth": atlas_w,
        "atlasHeight": atlas_h,
    }


def load_manifest() -> dict:
    if MANIFEST_PATH.exists():
        try:
            data = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                data.setdefault("version", 1)
                data.setdefault("frameWidth", 320)
                data.setdefault("frameHeight", 320)
                data.setdefault("monsters", {})
                return data
        except Exception as exc:
            print(f"[warn] Could not parse manifest.json ({exc}); recreating.", file=sys.stderr)
    return {"version": 1, "frameWidth": 320, "frameHeight": 320, "monsters": {}}


def sync_manifest_and_sheets_ts(manifest: dict) -> None:
    """
    Scan src/assets/monsters/<monsterId>/<state>.png on disk, sync manifest.json,
    and emit typed src/assets/monsters/sheets.ts importing ONLY existing PNGs
    so `nsh check` and `nsh build` always succeed even while partially generated.
    """
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    monsters_map = manifest.setdefault("monsters", {})

    import_lines: list[str] = []
    pack_blocks: list[str] = []

    for mid in MONSTER_IDS:
        entry = monsters_map.get(mid)
        found_states: dict[str, dict] = {}
        for state, spec in SPRITE_SPEC.items():
            png_path = OUT_DIR / mid / f"{state}.png"
            if png_path.exists():
                found_states[state] = {
                    "state": state,
                    "file": f"{mid}/{state}.png",
                    "frameWidth": spec["frameWidth"],
                    "frameHeight": spec["frameHeight"],
                    "cols": spec["cols"],
                    "rows": spec["rows"],
                    "frameCount": spec["frameCount"],
                    "fps": spec["fps"],
                    "loop": spec["loop"],
                    "atlasWidth": spec["cols"] * spec["frameWidth"],
                    "atlasHeight": spec["rows"] * spec["frameHeight"],
                }

        if found_states:
            if not entry:
                entry = {"id": mid, "states": {}}
                monsters_map[mid] = entry
            entry["id"] = mid
            entry["states"] = found_states
            entry["updatedAt"] = datetime.now(timezone.utc).isoformat()

            # Ensure 160x160 portrait.png exists whenever idle.png exists
            portrait_path = OUT_DIR / mid / "portrait.png"
            idle_path = OUT_DIR / mid / "idle.png"
            if not portrait_path.exists() and idle_path.exists():
                with Image.open(idle_path) as idle_img:
                    fw = SPRITE_SPEC["idle"]["frameWidth"]
                    fh = SPRITE_SPEC["idle"]["frameHeight"]
                    f0 = idle_img.convert("RGBA").crop((0, 0, fw, fh)).resize((160, 160), Image.Resampling.LANCZOS)
                    f0.save(portrait_path, format="PNG", optimize=True, compress_level=9)

            safe_id = mid.replace("-", "_")
            state_entries: list[str] = []
            if portrait_path.exists():
                entry["portraitFile"] = f"{mid}/portrait.png"
                p_var = f"{safe_id}_portrait"
                import_lines.append(f'import {p_var} from "./{mid}/portrait.png";')
                state_entries.append(f"    portrait: {p_var},")

            for state, meta in found_states.items():
                var_name = f"{safe_id}_{state}"
                import_lines.append(f'import {var_name} from "./{mid}/{state}.png";')
                state_entries.append(
                    f"    {state}: {{\n"
                    f"      image: {var_name},\n"
                    f"      meta: {json.dumps(meta, ensure_ascii=False)},\n"
                    f"    }},"
                )
            pack_blocks.append(f'  "{mid}": {{\n' + "\n".join(state_entries) + "\n  },")
        elif entry:
            entry["states"] = {}

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    ts_lines = [
        "// AUTO-GENERATED by tools/monsters/bake-sprites.py — do not hand-edit.",
        "// Only imports baked RGBA PNG atlases currently present on disk.",
        'import type { MonsterId, MonsterSheetPack } from "../../types";',
        "",
        *import_lines,
        "",
        "export const MONSTER_SHEETS: Partial<Record<MonsterId, MonsterSheetPack>> = {",
        *pack_blocks,
        "};",
        "",
        "export function getMonsterSheetPack(id: MonsterId): MonsterSheetPack | undefined {",
        "  return MONSTER_SHEETS[id];",
        "}",
        "",
    ]
    SHEETS_TS_PATH.write_text("\n".join(ts_lines), encoding="utf-8")
    print(f"[sync] Wrote {MANIFEST_PATH.relative_to(ROOT)} and {SHEETS_TS_PATH.relative_to(ROOT)} ({len(import_lines)} sheet(s) active)")


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Bake Muse Video 2 MP4s into NSH RGBA sprite sheets.")
    p.add_argument("--monster", help="Comma-separated monster IDs or indices (0..9). Default: all.")
    p.add_argument("--state", help="Comma-separated states (idle,attack,hit,death). Default: all.")
    p.add_argument("--input", help="Single MP4 file path to bake (requires --monster and --state).")
    p.add_argument(
        "--sample-dragon",
        action="store_true",
        help="Also bake root idle2-t1-muse.mp4 into inferno-drake/idle.png if raw idle.mp4 is absent.",
    )
    p.add_argument(
        "--quantize",
        type=int,
        default=0,
        help="Optional palette size (e.g. 256) for smaller PNGs; 0 = lossless 32-bit RGBA (default).",
    )
    p.add_argument(
        "--sync-only",
        action="store_true",
        help="Only rescan existing baked PNGs and regenerate manifest.json + sheets.ts.",
    )
    return p.parse_args()


def resolve_monsters(raw: str | None) -> list[str]:
    if not raw:
        return list(MONSTER_IDS)
    out: list[str] = []
    for token in raw.split(","):
        t = token.strip()
        if not t:
            continue
        if t.isdigit():
            idx = int(t)
            if not (0 <= idx < len(MONSTER_IDS)):
                raise SystemExit(f"Monster index out of range: {t}")
            mid = MONSTER_IDS[idx]
        elif t in MONSTER_IDS:
            mid = t
        else:
            raise SystemExit(f"Unknown monster id: {t}")
        if mid not in out:
            out.append(mid)
    return out


def main() -> None:
    args = parse_args()
    manifest = load_manifest()

    if args.sync_only:
        sync_manifest_and_sheets_ts(manifest)
        return

    monsters = resolve_monsters(args.monster)
    states = (
        [s.strip() for s in args.state.split(",") if s.strip() in SPRITE_SPEC]
        if args.state
        else list(SPRITE_SPEC.keys())
    )

    baked_count = 0

    if args.input:
        if len(monsters) != 1 or len(states) != 1:
            raise SystemExit("--input requires exactly one --monster and one --state.")
        src_video = Path(args.input)
        if not src_video.is_absolute():
            src_video = ROOT / src_video
        if not src_video.exists():
            raise SystemExit(f"Input video not found: {src_video}")
        mid = monsters[0]
        st = states[0]
        print(f"[bake] {src_video.name} -> {mid}/{st}.png")
        meta = bake_video_to_sheet(src_video, mid, st, quantize_colors=args.quantize)
        entry = manifest["monsters"].setdefault(mid, {"id": mid, "states": {}})
        entry.setdefault("states", {})[st] = meta
        baked_count += 1
    else:
        for mid in monsters:
            for st in states:
                raw_mp4 = RAW_DIR / mid / f"{st}.mp4"
                src_video: Path | None = raw_mp4 if raw_mp4.exists() else None
                if (
                    src_video is None
                    and args.sample_dragon
                    and mid == "inferno-drake"
                    and st == "idle"
                    and SAMPLE_DRAGON_MP4.exists()
                ):
                    src_video = SAMPLE_DRAGON_MP4

                if src_video is None:
                    continue

                print(f"[bake] {src_video.relative_to(ROOT)} -> {mid}/{st}.png")
                meta = bake_video_to_sheet(src_video, mid, st, quantize_colors=args.quantize)
                entry = manifest["monsters"].setdefault(mid, {"id": mid, "states": {}})
                entry.setdefault("states", {})[st] = meta
                baked_count += 1

    sync_manifest_and_sheets_ts(manifest)
    print(f"[done] Baked {baked_count} sprite sheet(s).")


if __name__ == "__main__":
    main()
