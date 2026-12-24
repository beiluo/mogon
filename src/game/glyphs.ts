import type { CanvasRenderingContext2D } from "nsh";
import intactG from "../assets/letters/letters_intact.webp";
import intactY from "../assets/letters/letters_gold.webp";
import slabsG from "../assets/letters/slabs_graphite.webp";
import slabsY from "../assets/letters/slabs_gold.webp";
import debrisImg from "../assets/letters/debris.webp";
import { DEBRIS, GLYPHS } from "./glyphMeta";
import type { DebrisTile, GlyphEntry, GlyphTile, SlabTile } from "./glyphMeta";

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Baked 3D sprite glyphs exist for A-Z; other characters fall back to Canvas text. */
export function glyphEntry(ch: string): GlyphEntry | null {
  if (!ch || ch.length !== 1) return null;
  const up = ch.toUpperCase();
  if (up < "A" || up > "Z") return null;
  return GLYPHS[up] ?? null;
}

/** Advance width in points for a baked 3D letter at the given font size. */
export function glyphAdvance(ch: string, fontPx: number): number | null {
  const e = glyphEntry(ch);
  if (!e) return null;
  return (e.adv / e.em) * fontPx;
}

function drawIntactLayer(
  cx: CanvasRenderingContext2D,
  img: typeof intactG,
  tile: GlyphTile,
  s: number,
  alpha: number
): void {
  if (alpha <= 0.004) return;
  cx.save();
  cx.globalAlpha = alpha;
  cx.drawImage(
    img,
    tile.x,
    tile.y,
    tile.w,
    tile.h,
    -tile.ax * s,
    -tile.ay * s,
    tile.w * s,
    tile.h * s
  );
  cx.restore();
}

/**
 * Draws an intact 3D extruded letter at the local origin (0, 0 = baseline centre).
 * Blends seamlessly from forged steel to FEVER molten gold via `fever` (0..1).
 */
export function drawGlyphIntactAt(
  cx: CanvasRenderingContext2D,
  ch: string,
  fontPx: number,
  fever: number,
  alpha: number
): boolean {
  const e = glyphEntry(ch);
  if (!e) return false;
  const s = fontPx / e.em;
  const gold = clamp01(fever / 0.45);
  drawIntactLayer(cx, intactG, e.intact, s, alpha * (1 - gold));
  drawIntactLayer(cx, intactY, e.intactGold, s, alpha * gold);
  return true;
}

function drawSlabLayer(
  cx: CanvasRenderingContext2D,
  img: typeof slabsG,
  tile: SlabTile,
  s: number,
  px: number,
  py: number,
  angle: number,
  alpha: number
): void {
  if (alpha <= 0.004) return;
  cx.save();
  cx.globalAlpha = alpha;
  cx.translate(px, py);
  cx.rotate(angle);
  cx.drawImage(
    img,
    tile.x,
    tile.y,
    tile.w,
    tile.h,
    -tile.pivotX * s,
    -tile.pivotY * s,
    tile.w * s,
    tile.h * s
  );
  cx.restore();
}

/**
 * Draws a forged 3D letter fractured into 3 glowing slabs along molten cracks.
 * Same local coordinate frame as `drawGlyphIntactAt` (origin = baseline centre).
 */
export function drawGlyphFracturedAt(
  cx: CanvasRenderingContext2D,
  ch: string,
  fontPx: number,
  fever: number,
  slotIndex: number,
  age: number,
  alpha: number
): boolean {
  const e = glyphEntry(ch);
  if (!e || e.slabs.length === 0) return false;
  const s = fontPx / e.em;
  const gold = clamp01(fever / 0.45);
  const t = clamp01(age / 0.34);
  const settle = 1 - Math.pow(1 - t, 3);
  const kick = 1 + 0.72 * Math.sin(Math.PI * Math.min(1, t * 1.15));
  const code = ch.toUpperCase().charCodeAt(0);
  const mid = (e.slabs.length - 1) / 2;

  for (let k = 0; k < e.slabs.length; k++) {
    const slab = e.slabs[k];
    const r1 = hash(code * 0.731 + k * 3.17 + slotIndex * 1.93);
    const r2 = hash(code * 1.311 + k * 5.71 + slotIndex * 2.41 + 4.2);
    const r3 = hash(code * 2.117 + k * 2.93 + slotIndex * 0.77 + 9.1);
    const dir = k - mid;
    const dx = (dir * 0.028 + (r1 - 0.5) * 0.022) * fontPx * settle * kick;
    const dy = (dir * 0.012 + (r2 - 0.5) * 0.018) * fontPx * settle * kick;
    const angle = (dir * 0.036 + (r3 - 0.5) * 0.034) * settle * kick;
    const px = (slab.pivotX - slab.ax) * s + dx;
    const py = (slab.pivotY - slab.ay) * s + dy;
    drawSlabLayer(cx, slabsG, slab, s, px, py, angle, alpha * (1 - gold));
    drawSlabLayer(cx, slabsY, slab, s, px, py, angle, alpha * gold);
  }
  return true;
}

/** Returns one of 12 forged-steel or 12 fever-gold 3D debris chunks. */
export function debrisTile(variant: number, gold: boolean): DebrisTile {
  const count = Math.max(1, Math.floor(DEBRIS.length / 2));
  const base = ((Math.floor(variant) % count) + count) % count;
  return DEBRIS[base + (gold ? count : 0)];
}

/** Draws a single 3D debris chunk centred on (x, y) with rotation and scale. */
export function drawDebris(
  cx: CanvasRenderingContext2D,
  tile: DebrisTile,
  x: number,
  y: number,
  unitScale: number,
  angle: number,
  alpha: number
): void {
  if (alpha <= 0.004) return;
  const w = tile.w * unitScale;
  const h = tile.h * unitScale;
  cx.save();
  cx.globalAlpha = alpha;
  cx.translate(x, y);
  cx.rotate(angle);
  cx.drawImage(debrisImg, tile.x, tile.y, tile.w, tile.h, -w * 0.5, -h * 0.5, w, h);
  cx.restore();
}
