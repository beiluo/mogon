import type { CanvasRenderingContext2D, ImageAsset } from "nsh";
import type {
  ArenaParticleStyle,
  MonsterAnimState,
  MonsterDef,
  MonsterId,
  MonsterSheetAsset,
  MonsterSheetPack,
} from "../types";

export type PortraitAwareSheetPack = MonsterSheetPack & { portrait?: ImageAsset };

/**
 * Seamless 4-state sprite-sheet + procedural fallback boss renderer and
 * elemental arena backdrop/particle system.
 *
 * Strictly NSH 0.9.0 safe:
 *  - Uses 9-arg `cx.drawImage` for sprite atlas frames
 *  - Uses `globalCompositeOperation = "lighter"` for hit-flash & elemental glow
 *  - ZERO `cx.filter`, ZERO `<Video>` on Canvas, low-spec capped particle pool
 */

const TAU = Math.PI * 2;

export interface MonsterRenderState {
  state: MonsterAnimState;
  stateTimeSec: number;
  prevState: MonsterAnimState | null;
  prevStateTimeSec: number;
  /** Seconds elapsed since last state transition (crossfade over 0.14s). */
  crossfadeSec: number;
  /** 0..1 attack lunge wave (peaks mid-lunge). */
  lungeProgress: number;
  /** 0..1 additive hit flash intensity. */
  hitFlash: number;
  /** Recoil displacement in pixels (decays rapidly). */
  recoilX: number;
  recoilY: number;
  /** Boss is in rage phase (HP <= 30% or last 3 words). */
  rage: boolean;
  /** Boss is frozen by Frost Shield. */
  frozen: boolean;
  /** 0..1 remaining freeze ratio for ice crystal glow. */
  freezeRatio: number;
  /** 0..1 boss attack charge meter (telegraphs danger >= 0.72). */
  chargeRatio: number;
  /** 0..1 death dissolve progress (only > 0 during death state). */
  deathProgress: number;
}

export function createInitialMonsterRenderState(): MonsterRenderState {
  return {
    state: "idle",
    stateTimeSec: 0,
    prevState: null,
    prevStateTimeSec: 0,
    crossfadeSec: 1,
    lungeProgress: 0,
    hitFlash: 0,
    recoilX: 0,
    recoilY: 0,
    rage: false,
    frozen: false,
    freezeRatio: 0,
    chargeRatio: 0,
    deathProgress: 0,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 0,
      parseInt(clean[1] + clean[1], 16) || 0,
      parseInt(clean[2] + clean[2], 16) || 0,
    ];
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (!Number.isFinite(num)) return [255, 120, 60];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbaStr(c: [number, number, number], a: number): string {
  return `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${clamp(a, 0, 1).toFixed(3)})`;
}

// ---------------------------------------------------------------------------
// Ambient Elemental Particle System (fixed pre-allocated pool, 60fps low-spec)
// ---------------------------------------------------------------------------

interface AmbientParticle {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  vx: number;
  vy: number;
  size: number;
  phase: number;
  speed: number;
  secondary: boolean;
  seed: number;
}

const MAX_AMBIENT = 40;

export class ArenaAmbientSystem {
  private pool: AmbientParticle[] = [];

  constructor() {
    for (let i = 0; i < MAX_AMBIENT; i++) {
      this.pool.push({
        x: hash(i * 3.17 + 0.11),
        y: hash(i * 5.43 + 0.73),
        vx: (hash(i * 7.11) - 0.5) * 0.04,
        vy: 0.03 + hash(i * 2.71) * 0.06,
        size: 1.5 + hash(i * 4.33) * 3.5,
        phase: hash(i * 9.13) * TAU,
        speed: 0.6 + hash(i * 6.07) * 1.6,
        secondary: i % 3 === 0,
        seed: i,
      });
    }
  }

  step(dt: number, style: ArenaParticleStyle, fever: number, frozen: boolean): void {
    const freezeSlow = frozen ? 0.25 : 1;
    const feverBoost = 1 + fever * 0.75;
    const mul = dt * freezeSlow * feverBoost;

    for (let i = 0; i < MAX_AMBIENT; i++) {
      const p = this.pool[i];
      p.phase += dt * p.speed;

      switch (style) {
        case "embers":
        case "ash":
        case "spores":
        case "bubbles": {
          p.y -= p.vy * mul * (style === "embers" ? 1.55 : 0.95);
          p.x += Math.sin(p.phase * 1.4) * 0.018 * dt + p.vx * mul * 0.4;
          if (p.y < -0.05) {
            p.y = 1.04;
            p.x = hash(p.seed * 13.7 + p.phase);
          }
          break;
        }
        case "snow":
        case "petals": {
          p.y += p.vy * mul * (style === "petals" ? 0.95 : 1.15);
          p.x += Math.sin(p.phase * 1.1) * 0.025 * dt + (style === "petals" ? 0.015 * dt : 0);
          if (p.y > 1.05) {
            p.y = -0.04;
            p.x = hash(p.seed * 11.3 + p.phase);
          }
          break;
        }
        case "sand": {
          p.x += (0.14 + p.vy * 1.2) * mul;
          p.y += Math.sin(p.phase * 1.8) * 0.02 * dt;
          if (p.x > 1.06) {
            p.x = -0.05;
            p.y = 0.08 + hash(p.seed * 8.9 + p.phase) * 0.84;
          }
          break;
        }
        case "sparks": {
          p.y -= p.vy * mul * 1.3;
          p.x += (Math.sin(p.phase * 4.5) * 0.045 + p.vx) * mul;
          if (p.y < -0.05) {
            p.y = 1.02;
            p.x = 0.08 + hash(p.seed * 17.1 + p.phase) * 0.84;
          }
          break;
        }
        case "bats": {
          p.x += (p.vx >= 0 ? 0.065 : -0.065) * mul;
          p.y += Math.sin(p.phase * 2.2) * 0.03 * dt;
          if (p.x > 1.08) p.x = -0.08;
          if (p.x < -0.08) p.x = 1.08;
          break;
        }
        case "stars":
        default: {
          p.x += Math.cos(p.phase * 0.5) * 0.005 * dt;
          p.y += Math.sin(p.phase * 0.6) * 0.005 * dt;
          break;
        }
      }

      if (p.x < -0.1) p.x = 1.08;
      else if (p.x > 1.1) p.x = -0.08;
    }
  }

  draw(
    cx: CanvasRenderingContext2D,
    width: number,
    height: number,
    monster: MonsterDef,
    fever: number,
    frozen: boolean,
    reduced: boolean
  ): void {
    const count = reduced ? 16 : MAX_AMBIENT;
    const style = monster.arena.particleStyle;
    const mainCol = frozen
      ? [165, 238, 255] as [number, number, number]
      : fever > 0.45
        ? [255, 186, 86] as [number, number, number]
        : hexToRgb(monster.arena.particleColor);
    const secCol = frozen
      ? [226, 250, 255] as [number, number, number]
      : fever > 0.45
        ? [255, 110, 48] as [number, number, number]
        : hexToRgb(monster.arena.particleSecondary);

    cx.save();
    for (let i = 0; i < count; i++) {
      const p = this.pool[i];
      const x = p.x * width;
      const y = p.y * height;
      const col = p.secondary ? secCol : mainCol;
      const twinkle = 0.45 + 0.55 * Math.sin(p.phase * 2.1);
      const alpha = (0.28 + 0.52 * twinkle) * (style === "stars" ? 0.9 : 0.78);
      if (alpha <= 0.02) continue;

      if (style === "sparks") {
        cx.strokeStyle = rgbaStr(col, alpha);
        cx.lineWidth = Math.max(1.2, p.size * 0.55);
        cx.beginPath();
        const len = 5 + p.size * 2.5;
        cx.moveTo(x, y);
        cx.lineTo(x + Math.sin(p.phase * 3) * len * 0.5, y - len);
        cx.stroke();
      } else if (style === "bubbles") {
        const r = p.size * 1.45;
        cx.strokeStyle = rgbaStr(col, alpha * 0.9);
        cx.lineWidth = 1.1;
        cx.beginPath();
        cx.arc(x, y, r, 0, TAU);
        cx.stroke();
        cx.fillStyle = rgbaStr([255, 255, 255], alpha * 0.45);
        cx.beginPath();
        cx.arc(x - r * 0.3, y - r * 0.3, Math.max(0.8, r * 0.28), 0, TAU);
        cx.fill();
      } else if (style === "bats") {
        const wing = p.size * 2.4;
        const flap = Math.sin(p.phase * 6.5) * wing * 0.42;
        cx.fillStyle = rgbaStr(col, alpha * 0.85);
        cx.beginPath();
        cx.moveTo(x, y);
        cx.quadraticCurveTo(x - wing * 0.55, y - wing * 0.5 + flap, x - wing, y + flap * 0.4);
        cx.quadraticCurveTo(x - wing * 0.4, y + wing * 0.25, x, y + wing * 0.18);
        cx.quadraticCurveTo(x + wing * 0.4, y + wing * 0.25, x + wing, y + flap * 0.4);
        cx.quadraticCurveTo(x + wing * 0.55, y - wing * 0.5 + flap, x, y);
        cx.fill();
      } else if (style === "petals" || style === "sand") {
        cx.save();
        cx.translate(x, y);
        cx.rotate(p.phase);
        cx.fillStyle = rgbaStr(col, alpha);
        cx.beginPath();
        cx.ellipse(0, 0, p.size * (style === "sand" ? 1.8 : 1.5), p.size * 0.65, 0, 0, TAU);
        cx.fill();
        cx.restore();
      } else if (style === "stars") {
        const r = p.size * (0.9 + 0.55 * twinkle);
        cx.fillStyle = rgbaStr(col, alpha);
        cx.beginPath();
        cx.moveTo(x, y - r * 1.7);
        cx.lineTo(x + r * 0.45, y - r * 0.45);
        cx.lineTo(x + r * 1.7, y);
        cx.lineTo(x + r * 0.45, y + r * 0.45);
        cx.lineTo(x, y + r * 1.7);
        cx.lineTo(x - r * 0.45, y + r * 0.45);
        cx.lineTo(x - r * 1.7, y);
        cx.lineTo(x - r * 0.45, y - r * 0.45);
        cx.closePath();
        cx.fill();
      } else {
        // embers, snow, spores, ash
        const r = p.size * (style === "embers" ? 0.95 : 1.05);
        cx.fillStyle = rgbaStr(col, alpha);
        cx.beginPath();
        cx.arc(x, y, r, 0, TAU);
        cx.fill();
        if (style === "embers" || style === "spores") {
          cx.fillStyle = rgbaStr([255, 250, 232], alpha * 0.55);
          cx.beginPath();
          cx.arc(x, y, r * 0.45, 0, TAU);
          cx.fill();
        }
      }
    }
    cx.restore();
  }
}

// ---------------------------------------------------------------------------
// Painterly Sumi-Ink Mountains & Mist Helpers (60fps low-spec, zero allocs)
// ---------------------------------------------------------------------------

// Static normalized mountain ridge profiles [x0..1, yOffsetFromHorizon]
const FAR_PEAKS: readonly [number, number][] = [
  [0.0, 0.04],
  [0.08, -0.14],
  [0.18, -0.07],
  [0.29, -0.21],
  [0.41, -0.11],
  [0.54, -0.18],
  [0.67, -0.09],
  [0.78, -0.22],
  [0.9, -0.12],
  [1.0, -0.04],
];

const MID_PEAKS: readonly [number, number][] = [
  [0.0, 0.02],
  [0.11, -0.09],
  [0.22, -0.15],
  [0.35, -0.06],
  [0.48, -0.12],
  [0.61, -0.05],
  [0.73, -0.14],
  [0.86, -0.08],
  [1.0, -0.02],
];

const NEAR_PEAKS: readonly [number, number][] = [
  [0.0, 0.01],
  [0.14, -0.06],
  [0.26, -0.03],
  [0.39, -0.07],
  [0.52, -0.02],
  [0.65, -0.065],
  [0.8, -0.035],
  [0.93, -0.075],
  [1.0, 0.01],
];

function drawInkMountainLayer(
  cx: CanvasRenderingContext2D,
  width: number,
  height: number,
  horizonY: number,
  peaks: readonly [number, number][],
  fillTop: string,
  fillBot: string,
  ridgeHighlight: string,
  yShift: number
): void {
  const topY = horizonY - height * 0.24 + yShift;
  const g = cx.createLinearGradient(0, topY, 0, horizonY + height * 0.04);
  g.addColorStop(0, fillTop);
  g.addColorStop(1, fillBot);

  cx.beginPath();
  cx.moveTo(0, horizonY + 8);
  for (let i = 0; i < peaks.length; i++) {
    const px = peaks[i][0] * width;
    const py = horizonY + peaks[i][1] * height + yShift;
    if (i === 0) {
      cx.lineTo(px, py);
    } else {
      const prevX = peaks[i - 1][0] * width;
      const prevY = horizonY + peaks[i - 1][1] * height + yShift;
      const midX = (prevX + px) * 0.5;
      const midY = (prevY + py) * 0.5;
      cx.quadraticCurveTo(prevX, prevY, midX, midY);
      if (i === peaks.length - 1) {
        cx.lineTo(px, py);
      }
    }
  }
  cx.lineTo(width, horizonY + 8);
  cx.closePath();
  cx.fillStyle = g;
  cx.fill();

  // Delicate ink-wash rim light along the ridge
  cx.strokeStyle = ridgeHighlight;
  cx.lineWidth = 1.1;
  cx.stroke();
}

// ---------------------------------------------------------------------------
// Arena Backdrop Renderer — 浓墨丹青水墨战场 (Sumi-Ink Wash Boss Arena)
// ---------------------------------------------------------------------------

export function renderArenaBackdrop(
  cx: CanvasRenderingContext2D,
  width: number,
  height: number,
  monster: MonsterDef,
  fever: number,
  frozen: boolean,
  rage: boolean,
  timeSec: number,
  reduced: boolean
): void {
  const arena = monster.arena;
  const horizonY = height * 0.595;
  const centerX = width * 0.5;
  const monsterCenterY = height * 0.455;
  const rimRgb = hexToRgb(arena.rimGlow);
  const accentRgb = hexToRgb(arena.accent);
  const activeGlowRgb: [number, number, number] = frozen
    ? [90, 224, 255]
    : rage
      ? [235, 52, 42]
      : rimRgb;

  // 1. Deep sumi-ink atmospheric sky wash (preserves 100% seamless dark fusion)
  const sky = cx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, arena.skyTop);
  sky.addColorStop(0.62, arena.skyBottom);
  sky.addColorStop(1, rgbaStr([24, 21, 24], 0.96));
  cx.fillStyle = sky;
  cx.fillRect(0, 0, width, horizonY + 2);

  // Subtle Xuan-paper moon / ink halo disk high behind the mountains
  const moonR = Math.min(width, height) * 0.25;
  const moonG = cx.createRadialGradient(centerX, horizonY - height * 0.16, moonR * 0.12, centerX, horizonY - height * 0.16, moonR * 1.4);
  moonG.addColorStop(0, rgbaStr([243, 232, 214], 0.11));
  moonG.addColorStop(0.45, rgbaStr(activeGlowRgb, 0.08));
  moonG.addColorStop(1, "rgba(0,0,0,0)");
  cx.fillStyle = moonG;
  cx.fillRect(centerX - moonR * 1.4, 0, moonR * 2.8, horizonY);

  // 2. Layered distant sumi-ink mountain silhouettes (远山淡墨剪影)
  drawInkMountainLayer(
    cx,
    width,
    height,
    horizonY,
    FAR_PEAKS,
    rgbaStr([26, 23, 28], 0.58),
    rgbaStr([12, 11, 14], 0.86),
    rgbaStr(activeGlowRgb, 0.12),
    -height * 0.015
  );
  drawInkMountainLayer(
    cx,
    width,
    height,
    horizonY,
    MID_PEAKS,
    rgbaStr([19, 17, 21], 0.78),
    rgbaStr([9, 8, 11], 0.94),
    rgbaStr([236, 224, 206], 0.09),
    height * 0.004
  );
  if (!reduced) {
    drawInkMountainLayer(
      cx,
      width,
      height,
      horizonY,
      NEAR_PEAKS,
      rgbaStr([12, 11, 14], 0.9),
      rgbaStr([7, 6, 9], 0.98),
      rgbaStr(activeGlowRgb, 0.08),
      height * 0.014
    );
  }

  // 3. Soft drifting pale-ink mist clouds (烟云流墨) gliding along the mountain foot
  const cloudCount = reduced ? 2 : 5;
  cx.save();
  for (let i = 0; i < cloudCount; i++) {
    const speed = 0.008 + (i % 3) * 0.004;
    const rawX = ((hash(i * 4.7 + 0.3) + timeSec * speed) % 1.36) - 0.18;
    const cxPos = rawX * width;
    const cyPos = horizonY - height * (0.045 - (i % 3) * 0.022);
    const rx = width * (0.16 + (i % 2) * 0.07);
    const ry = height * (0.036 + (i % 3) * 0.012);
    const cg = cx.createRadialGradient(cxPos, cyPos, rx * 0.08, cxPos, cyPos, rx);
    cg.addColorStop(0, rgbaStr([238, 228, 212], i % 2 === 0 ? 0.085 : 0.06));
    cg.addColorStop(0.6, rgbaStr(activeGlowRgb, 0.045));
    cg.addColorStop(1, "rgba(0,0,0,0)");
    cx.fillStyle = cg;
    cx.beginPath();
    cx.ellipse(cxPos, cyPos, rx, ry, 0, 0, TAU);
    cx.fill();
  }
  cx.restore();

  // 4. Perspective dark ink-stone arena floor
  const floor = cx.createLinearGradient(0, horizonY, 0, height);
  floor.addColorStop(0, arena.floorTop);
  floor.addColorStop(0.55, "#110e12");
  floor.addColorStop(1, arena.floorBottom);
  cx.fillStyle = floor;
  cx.fillRect(0, horizonY, width, height - horizonY);

  // 5. Elemental radial backglow directly behind the Boss — seamless dark-rim fusion
  const glowR = Math.min(width * 0.44, height * 0.52);
  const pulse = 0.92 + 0.08 * Math.sin(timeSec * (rage ? 5.2 : 2.1));
  const glow = cx.createRadialGradient(
    centerX,
    monsterCenterY,
    glowR * 0.06,
    centerX,
    monsterCenterY,
    glowR * pulse
  );
  glow.addColorStop(0, rgbaStr(activeGlowRgb, rage ? 0.34 : 0.26));
  glow.addColorStop(0.5, rgbaStr(activeGlowRgb, rage ? 0.14 : 0.1));
  glow.addColorStop(1, rgbaStr(activeGlowRgb, 0));
  cx.fillStyle = glow;
  cx.fillRect(0, 0, width, height);

  // 6. Calligraphic brush-stroke summoning circle (飞白泼墨法阵) underfoot
  cx.save();
  cx.translate(centerX, horizonY + height * 0.055);
  cx.scale(1, 0.27);
  const ringR = Math.min(width * 0.35, height * 0.47);
  const rot = timeSec * (frozen ? 0.025 : rage ? 0.32 : 0.1);

  // Ink-wash pool + subtle elemental glow
  const pool = cx.createRadialGradient(0, 0, ringR * 0.08, 0, 0, ringR * 1.18);
  pool.addColorStop(0, rgbaStr(activeGlowRgb, 0.2));
  pool.addColorStop(0.58, rgbaStr(accentRgb, 0.075));
  pool.addColorStop(1, "rgba(0,0,0,0)");
  cx.fillStyle = pool;
  cx.beginPath();
  cx.arc(0, 0, ringR * 1.18, 0, TAU);
  cx.fill();

  // Outer flying-white (飞白) broken brush-stroke arcs
  cx.lineCap = "round";
  const brushArcs: readonly [number, number, number, number][] = [
    [0.05, 1.48, 4.6, 0.36],
    [1.68, 3.05, 3.4, 0.28],
    [3.24, 4.78, 5.0, 0.34],
    [4.96, 6.12, 2.8, 0.24],
  ];
  for (let i = 0; i < brushArcs.length; i++) {
    const [a0, a1, lw, alpha] = brushArcs[i];
    // Dry-brush pale ivory/ink outer stroke
    cx.strokeStyle = rgbaStr([242, 232, 214], alpha * 0.65);
    cx.lineWidth = lw;
    cx.beginPath();
    cx.arc(0, 0, ringR * 0.92, a0 + rot, a1 + rot);
    cx.stroke();
    // Elemental inner brush streak
    cx.strokeStyle = rgbaStr(activeGlowRgb, alpha + (rage ? 0.14 : 0));
    cx.lineWidth = lw * 0.46;
    cx.beginPath();
    cx.arc(0, 0, ringR * 0.89, a0 + rot + 0.04, a1 + rot - 0.06);
    cx.stroke();
  }

  if (!reduced) {
    // Inner seal-script circle & eight-trigram style directional strokes
    cx.strokeStyle = rgbaStr(activeGlowRgb, 0.18);
    cx.lineWidth = 1.6;
    cx.beginPath();
    cx.arc(0, 0, ringR * 0.66, 0, TAU);
    cx.stroke();

    const sigils = 8;
    for (let i = 0; i < sigils; i++) {
      const a = (i / sigils) * TAU - rot * 0.7;
      const r0 = ringR * 0.7;
      const r1 = ringR * 0.82;
      cx.strokeStyle = i % 2 === 0 ? rgbaStr([200, 40, 34], 0.34) : rgbaStr([240, 228, 208], 0.2);
      cx.lineWidth = i % 2 === 0 ? 3.2 : 1.8;
      cx.beginPath();
      cx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      cx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      cx.stroke();
    }
  }
  cx.restore();

  // 7. Horizon ink-mist seam
  const mistH = height * 0.13;
  const mist = cx.createLinearGradient(0, horizonY - mistH * 0.55, 0, horizonY + mistH * 0.45);
  mist.addColorStop(0, "rgba(0, 0, 0, 0)");
  mist.addColorStop(0.5, arena.groundFog);
  mist.addColorStop(1, "rgba(0, 0, 0, 0)");
  cx.fillStyle = mist;
  cx.fillRect(0, horizonY - mistH * 0.55, width, mistH);

  // 8. FEVER golden-vermilion ink bloom overlay
  if (fever > 0.02) {
    const fg = cx.createRadialGradient(
      centerX,
      height * 0.78,
      width * 0.06,
      centerX,
      height * 0.6,
      Math.max(width, height) * 0.65
    );
    fg.addColorStop(0, rgbaStr([242, 184, 75], 0.22 * fever));
    fg.addColorStop(0.55, rgbaStr([200, 40, 34], 0.12 * fever));
    fg.addColorStop(1, "rgba(200, 40, 34, 0)");
    cx.fillStyle = fg;
    cx.fillRect(0, 0, width, height);
  }

  // 9. Frozen icy edge tint
  if (frozen) {
    const ig = cx.createRadialGradient(
      centerX,
      height * 0.5,
      Math.min(width, height) * 0.25,
      centerX,
      height * 0.5,
      Math.hypot(width, height) * 0.6
    );
    ig.addColorStop(0, "rgba(120, 232, 255, 0)");
    ig.addColorStop(1, "rgba(72, 198, 255, 0.24)");
    cx.fillStyle = ig;
    cx.fillRect(0, 0, width, height);
  }

  // 10. Soft sumi-ink vignette for readability & focus
  const vig = cx.createRadialGradient(
    centerX,
    height * 0.47,
    Math.min(width, height) * 0.3,
    centerX,
    height * 0.5,
    Math.hypot(width, height) * 0.64
  );
  vig.addColorStop(0, "rgba(0, 0, 0, 0)");
  vig.addColorStop(1, "rgba(8, 6, 8, 0.48)");
  cx.fillStyle = vig;
  cx.fillRect(0, 0, width, height);
}

// ---------------------------------------------------------------------------
// Sprite Sheet Frame Draw Helper (9-arg drawImage)
// ---------------------------------------------------------------------------

function drawSheetFrame(
  cx: CanvasRenderingContext2D,
  asset: MonsterSheetAsset,
  timeSec: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  alpha: number
): void {
  if (alpha <= 0.004) return;
  const m = asset.meta;
  const rawFrame = Math.floor(Math.max(0, timeSec) * m.fps);
  const frameIdx = m.loop
    ? rawFrame % Math.max(1, m.frameCount)
    : Math.min(Math.max(0, m.frameCount - 1), rawFrame);
  const col = frameIdx % m.cols;
  const row = Math.floor(frameIdx / m.cols);
  const sx = col * m.frameWidth;
  const sy = row * m.frameHeight;

  cx.save();
  cx.globalAlpha = clamp(alpha, 0, 1);
  cx.drawImage(asset.image, sx, sy, m.frameWidth, m.frameHeight, dx, dy, dw, dh);
  cx.restore();
}

// ---------------------------------------------------------------------------
// Bespoke Procedural Animated Boss Avatars (fallback when sheets not baked yet)
// ---------------------------------------------------------------------------

function drawProceduralMonster(
  cx: CanvasRenderingContext2D,
  id: MonsterId,
  monster: MonsterDef,
  size: number,
  timeSec: number,
  rs: MonsterRenderState,
  alpha: number
): void {
  if (alpha <= 0.005) return;
  const R = size * 0.42;
  const accent = monster.arena.accent;
  const rim = monster.arena.rimGlow;
  const p1 = monster.arena.particleColor;
  const p2 = monster.arena.particleSecondary;
  const breathe = Math.sin(timeSec * (rs.rage ? 5.0 : 2.6));
  const flap = Math.sin(timeSec * (rs.rage ? 6.5 : 3.2));
  const eyeGlow = rs.rage ? "#ff2a2a" : rs.frozen ? "#b8f4ff" : p2;

  cx.save();
  cx.globalAlpha = clamp(alpha, 0, 1);

  // Outer elemental aura halo
  const aura = cx.createRadialGradient(0, -R * 0.1, R * 0.18, 0, -R * 0.1, R * 1.28);
  aura.addColorStop(0, rgbaStr(hexToRgb(rim), 0.34));
  aura.addColorStop(0.65, rgbaStr(hexToRgb(accent), 0.12));
  aura.addColorStop(1, "rgba(0,0,0,0)");
  cx.fillStyle = aura;
  cx.beginPath();
  cx.arc(0, -R * 0.1, R * 1.28, 0, TAU);
  cx.fill();

  // Boss-specific wings / tails / appendages (drawn behind torso)
  switch (id) {
    case "inferno-drake":
    case "umbra-batlord": {
      // Majestic twin bat/dragon wings
      const wingSpread = R * (1.12 + 0.12 * flap);
      const wingLift = -R * (0.28 + 0.14 * flap);
      for (const side of [-1, 1]) {
        cx.save();
        cx.scale(side, 1);
        const wg = cx.createLinearGradient(0, -R * 0.4, wingSpread, R * 0.3);
        wg.addColorStop(0, id === "inferno-drake" ? "#5a1414" : "#2b0d2c");
        wg.addColorStop(1, id === "inferno-drake" ? "#b82914" : "#701442");
        cx.fillStyle = wg;
        cx.beginPath();
        cx.moveTo(R * 0.22, -R * 0.15);
        cx.quadraticCurveTo(wingSpread * 0.62, wingLift - R * 0.55, wingSpread, wingLift);
        cx.quadraticCurveTo(wingSpread * 0.86, R * 0.26, wingSpread * 0.62, R * 0.15);
        cx.quadraticCurveTo(wingSpread * 0.48, R * 0.32, R * 0.32, R * 0.16);
        cx.closePath();
        cx.fill();
        cx.strokeStyle = rim;
        cx.lineWidth = Math.max(1.5, R * 0.025);
        cx.stroke();
        cx.restore();
      }
      break;
    }
    case "prism-kitsune": {
      // Nine luminous aurora tails fanning behind like a royal halo
      for (let i = 0; i < 9; i++) {
        const frac = (i - 4) / 4;
        const baseA = frac * 1.38 - Math.PI / 2 + Math.sin(timeSec * 2.6 + i * 0.6) * 0.08;
        const len = R * (1.02 + (1 - Math.abs(frac)) * 0.26);
        cx.save();
        cx.rotate(baseA + Math.PI / 2);
        const tg = cx.createLinearGradient(0, 0, 0, -len);
        tg.addColorStop(0, "#3b236b");
        tg.addColorStop(0.55, i % 2 === 0 ? "#e879f9" : "#38bdf8");
        tg.addColorStop(1, "#fef08a");
        cx.fillStyle = tg;
        cx.beginPath();
        cx.moveTo(-R * 0.1, 0);
        cx.quadraticCurveTo(-R * 0.2, -len * 0.6, 0, -len);
        cx.quadraticCurveTo(R * 0.2, -len * 0.6, R * 0.1, 0);
        cx.closePath();
        cx.fill();
        cx.restore();
      }
      break;
    }
    case "frostfang-wolf":
    case "volt-lion": {
      // Spiky crystal/lightning royal mane
      const spikes = id === "volt-lion" ? 14 : 10;
      for (let i = 0; i < spikes; i++) {
        const a = (i / spikes) * TAU + (id === "volt-lion" ? Math.sin(timeSec * 8 + i) * 0.04 : 0);
        const rOut = R * (0.95 + (i % 2) * 0.18 + 0.04 * breathe);
        cx.fillStyle = i % 2 === 0 ? rim : accent;
        cx.beginPath();
        cx.moveTo(Math.cos(a - 0.16) * R * 0.48, -R * 0.08 + Math.sin(a - 0.16) * R * 0.48);
        cx.lineTo(Math.cos(a) * rOut, -R * 0.08 + Math.sin(a) * rOut);
        cx.lineTo(Math.cos(a + 0.16) * R * 0.48, -R * 0.08 + Math.sin(a + 0.16) * R * 0.48);
        cx.closePath();
        cx.fill();
      }
      break;
    }
    case "abyssal-leviathan": {
      // Translucent bioluminescent aqua wing-fins
      for (const side of [-1, 1]) {
        cx.save();
        cx.scale(side, 1);
        const fg = cx.createLinearGradient(R * 0.2, 0, R * 1.25, -R * 0.2);
        fg.addColorStop(0, "rgba(14, 116, 144, 0.85)");
        fg.addColorStop(0.6, "rgba(44, 242, 213, 0.65)");
        fg.addColorStop(1, "rgba(186, 255, 246, 0.2)");
        cx.fillStyle = fg;
        cx.beginPath();
        cx.moveTo(R * 0.24, -R * 0.08);
        cx.bezierCurveTo(R * 0.85, -R * 0.55 + flap * R * 0.14, R * 1.25, -R * 0.12, R * 1.05, R * 0.28 + flap * R * 0.1);
        cx.quadraticCurveTo(R * 0.62, R * 0.35, R * 0.24, R * 0.18);
        cx.closePath();
        cx.fill();
        cx.restore();
      }
      break;
    }
    case "astral-golem":
    case "magma-colossus": {
      // Floating heavy gauntlets / stone pauldrons
      const fistBob = Math.sin(timeSec * 3.1) * R * 0.08;
      for (const side of [-1, 1]) {
        cx.save();
        cx.translate(side * R * 0.88, R * 0.08 + side * fistBob);
        cx.rotate(side * (0.14 + 0.06 * breathe));
        cx.fillStyle = id === "astral-golem" ? "#261a4d" : "#2f1b14";
        cx.strokeStyle = rim;
        cx.lineWidth = Math.max(2, R * 0.032);
        cx.beginPath();
        cx.roundRect(-R * 0.24, -R * 0.3, R * 0.48, R * 0.6, R * 0.14);
        cx.fill();
        cx.stroke();
        cx.restore();
      }
      break;
    }
    case "dune-scarab": {
      // Twin golden pincers + arched scorpion tail
      for (const side of [-1, 1]) {
        cx.save();
        cx.scale(side, 1);
        cx.fillStyle = "#5c3610";
        cx.strokeStyle = "#ffd166";
        cx.lineWidth = Math.max(2, R * 0.03);
        cx.beginPath();
        cx.arc(R * 0.78, R * 0.02 + flap * R * 0.05, R * 0.28, -Math.PI * 0.75, Math.PI * 0.65);
        cx.lineTo(R * 0.62, R * 0.06);
        cx.closePath();
        cx.fill();
        cx.stroke();
        cx.restore();
      }
      // Arched overhead tail
      cx.strokeStyle = "#fbbf24";
      cx.lineWidth = R * 0.13;
      cx.lineCap = "round";
      cx.beginPath();
      cx.moveTo(0, -R * 0.35);
      cx.quadraticCurveTo(R * 0.16 * flap, -R * 1.1, 0, -R * 0.94);
      cx.stroke();
      break;
    }
    case "bramble-phantom": {
      // Swaying neon-emerald vine tendrils
      for (let i = -2; i <= 2; i++) {
        if (i === 0) continue;
        cx.strokeStyle = i % 2 === 0 ? "#4dff9e" : "#15803d";
        cx.lineWidth = R * 0.08;
        cx.lineCap = "round";
        cx.beginPath();
        cx.moveTo(i * R * 0.2, 0);
        cx.quadraticCurveTo(
          i * R * 0.55,
          -R * 0.2 + Math.sin(timeSec * 3.4 + i) * R * 0.16,
          i * R * 0.48,
          R * 0.45
        );
        cx.stroke();
      }
      break;
    }
  }

  // Sculpted armored boss torso + head
  const bodyGrad = cx.createLinearGradient(0, -R * 0.75, 0, R * 0.62);
  bodyGrad.addColorStop(0, monster.arena.skyBottom);
  bodyGrad.addColorStop(0.55, monster.arena.floorTop);
  bodyGrad.addColorStop(1, "#0b0910");
  cx.fillStyle = bodyGrad;
  cx.strokeStyle = rim;
  cx.lineWidth = Math.max(2.2, R * 0.036);

  cx.beginPath();
  cx.moveTo(0, -R * 0.72);
  cx.quadraticCurveTo(R * 0.62, -R * 0.56, R * 0.56, R * 0.06);
  cx.quadraticCurveTo(R * 0.44, R * 0.56, 0, R * 0.64);
  cx.quadraticCurveTo(-R * 0.44, R * 0.56, -R * 0.56, R * 0.06);
  cx.quadraticCurveTo(-R * 0.62, -R * 0.56, 0, -R * 0.72);
  cx.closePath();
  cx.fill();
  cx.stroke();

  // Horns / Crown
  for (const side of [-1, 1]) {
    cx.fillStyle = p1;
    cx.beginPath();
    cx.moveTo(side * R * 0.22, -R * 0.56);
    cx.quadraticCurveTo(side * R * 0.54, -R * 0.96, side * R * 0.36, -R * 1.04);
    cx.quadraticCurveTo(side * R * 0.28, -R * 0.78, side * R * 0.1, -R * 0.64);
    cx.closePath();
    cx.fill();
  }

  // Radiant chest elemental core
  const corePulse = 1 + 0.16 * Math.sin(timeSec * (rs.rage ? 7 : 3.6));
  const coreR = R * 0.19 * corePulse;
  const cg = cx.createRadialGradient(0, R * 0.12, coreR * 0.1, 0, R * 0.12, coreR * 1.8);
  cg.addColorStop(0, "#ffffff");
  cg.addColorStop(0.35, p1);
  cg.addColorStop(0.75, rgbaStr(hexToRgb(rim), 0.5));
  cg.addColorStop(1, "rgba(0,0,0,0)");
  cx.fillStyle = cg;
  cx.beginPath();
  cx.arc(0, R * 0.12, coreR * 1.8, 0, TAU);
  cx.fill();

  // Fierce glowing boss eyes
  const eyeY = -R * 0.24;
  const eyeX = R * 0.22;
  const squint = rs.state === "hit" ? 0.45 : rs.rage ? 0.75 : 1;
  for (const side of [-1, 1]) {
    cx.save();
    cx.translate(side * eyeX, eyeY);
    cx.rotate(side * -0.22);
    cx.fillStyle = eyeGlow;
    cx.beginPath();
    cx.moveTo(-R * 0.13, 0);
    cx.quadraticCurveTo(0, -R * 0.11 * squint, R * 0.13, 0);
    cx.quadraticCurveTo(0, R * 0.08 * squint, -R * 0.13, 0);
    cx.closePath();
    cx.fill();
    cx.fillStyle = "#ffffff";
    cx.beginPath();
    cx.arc(0, 0, R * 0.035, 0, TAU);
    cx.fill();
    cx.restore();
  }

  // Orbiting astral / prism ring for astral-golem & prism-kitsune
  if (id === "astral-golem" || id === "prism-kitsune") {
    cx.save();
    cx.rotate(timeSec * 0.7);
    cx.strokeStyle = rgbaStr(hexToRgb(p2), 0.65);
    cx.lineWidth = Math.max(1.8, R * 0.028);
    cx.beginPath();
    cx.ellipse(0, -R * 0.1, R * 0.96, R * 0.24, 0.35, 0, TAU);
    cx.stroke();
    cx.restore();
  }

  cx.restore();
}

// ---------------------------------------------------------------------------
// Main Monster Renderer (4-State Sprite Sheet + Seamless Effects + Fallback)
// ---------------------------------------------------------------------------

export function renderMonster(
  cx: CanvasRenderingContext2D,
  centerX: number,
  baseY: number,
  size: number,
  monster: MonsterDef,
  sheetPack: MonsterSheetPack | undefined,
  rs: MonsterRenderState,
  timeSec: number
): void {
  const rimRgb = hexToRgb(monster.arena.rimGlow);
  const accentRgb = hexToRgb(monster.arena.accent);

  // Breathing & hover kinematics
  const hoverAmp = rs.frozen ? 0.004 : rs.rage ? 0.032 : 0.02;
  const hoverSpeed = rs.rage ? 4.4 : 2.3;
  const hoverY = Math.sin(timeSec * hoverSpeed) * size * hoverAmp;
  const breatheScale = 1 + Math.sin(timeSec * hoverSpeed + 0.6) * (rs.frozen ? 0.004 : 0.022);

  // Attack lunge zoom + forward push
  const lungeWave = Math.sin(clamp(rs.lungeProgress, 0, 1) * Math.PI);
  const lungeScale = 1 + lungeWave * 0.28;
  const lungeDropY = lungeWave * size * 0.12;

  // Rage subtle enlargement
  const rageScale = rs.rage ? 1.07 : 1.0;

  // Death dissolve fade & lift when dedicated death sprite isn't present
  const hasDeathSheet = Boolean(sheetPack?.death);
  const deathAlpha =
    rs.state === "death"
      ? hasDeathSheet
        ? clamp(1 - Math.max(0, rs.deathProgress - 0.82) / 0.18, 0, 1)
        : clamp(1 - rs.deathProgress * 1.05, 0, 1)
      : 1;
  const deathLiftY = rs.state === "death" && !hasDeathSheet ? -rs.deathProgress * size * 0.2 : 0;
  const deathScale = rs.state === "death" && !hasDeathSheet ? 1 + rs.deathProgress * 0.18 : 1;

  if (deathAlpha <= 0.005) return;

  const drawX = centerX + rs.recoilX;
  const drawCenterY = baseY - size * 0.48 + hoverY + lungeDropY + rs.recoilY + deathLiftY;
  const finalScale = breatheScale * lungeScale * rageScale * deathScale;

  // 1. Grounded contact shadow nestled directly beneath the creature's feet/paws
  cx.save();
  cx.globalAlpha = deathAlpha * 0.82;
  const shadowY = baseY - size * 0.095;
  const shadowScale = (1 - hoverY / (size * 0.45)) * (0.95 + lungeWave * 0.2);
  const shadowRx = size * 0.34 * shadowScale;
  const shadowRy = size * 0.072 * shadowScale;
  const sg = cx.createRadialGradient(drawX, shadowY, shadowRx * 0.08, drawX, shadowY, shadowRx);
  sg.addColorStop(0, monster.arena.shadowTint);
  sg.addColorStop(0.55, rgbaStr([0, 0, 0], 0.36));
  sg.addColorStop(1, "rgba(0, 0, 0, 0)");
  cx.fillStyle = sg;
  cx.beginPath();
  cx.ellipse(drawX, shadowY, shadowRx, shadowRy, 0, 0, TAU);
  cx.fill();
  cx.restore();

  // 2. Boss attack telegraph warning ring when chargeRatio >= 0.72 and not frozen
  if (!rs.frozen && rs.state !== "death" && rs.chargeRatio >= 0.72) {
    const warn = clamp((rs.chargeRatio - 0.72) / 0.28, 0, 1);
    const pulse = 0.55 + 0.45 * Math.sin(timeSec * 16);
    cx.save();
    cx.globalCompositeOperation = "lighter";
    cx.strokeStyle = rgbaStr([255, 62, 40], warn * (0.38 + 0.42 * pulse));
    cx.lineWidth = 3 + warn * 4;
    cx.beginPath();
    cx.arc(drawX, drawCenterY, size * (0.46 + 0.06 * pulse), 0, TAU);
    cx.stroke();
    cx.restore();
  }

  // 3. Rage aura ring behind boss when HP <= 30% or last 3 words
  if (rs.rage && rs.state !== "death" && !rs.frozen) {
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 7.5);
    cx.save();
    cx.globalCompositeOperation = "lighter";
    const rg = cx.createRadialGradient(
      drawX,
      drawCenterY,
      size * 0.15,
      drawX,
      drawCenterY,
      size * (0.58 + 0.08 * pulse)
    );
    rg.addColorStop(0, rgbaStr([255, 72, 32], 0.34));
    rg.addColorStop(0.6, rgbaStr([255, 36, 48], 0.18));
    rg.addColorStop(1, "rgba(255, 36, 48, 0)");
    cx.fillStyle = rg;
    cx.beginPath();
    cx.arc(drawX, drawCenterY, size * (0.58 + 0.08 * pulse), 0, TAU);
    cx.fill();
    cx.restore();
  }

  // 4. Render Monster (Sprite Sheet pack with smooth crossfade OR procedural fallback)
  const curAsset = sheetPack?.[rs.state] ?? sheetPack?.idle;
  const prevAsset =
    rs.prevState && rs.prevState !== rs.state
      ? sheetPack?.[rs.prevState] ?? sheetPack?.idle
      : undefined;

  cx.save();
  cx.translate(drawX, drawCenterY);
  cx.scale(finalScale, finalScale);

  // Subtle recoil tilt when hit
  if (Math.abs(rs.recoilX) > 0.4) {
    cx.rotate(clamp(rs.recoilX / (size * 0.45), -0.14, 0.14));
  }

  const half = size * 0.5;
  if (curAsset) {
    const fadeDur = 0.14;
    const blend = clamp(rs.crossfadeSec / fadeDur, 0, 1);
    if (prevAsset && prevAsset !== curAsset && blend < 0.995) {
      drawSheetFrame(cx, prevAsset, rs.prevStateTimeSec, -half, -half, size, size, deathAlpha * (1 - blend));
      drawSheetFrame(cx, curAsset, rs.stateTimeSec, -half, -half, size, size, deathAlpha * blend);
    } else {
      drawSheetFrame(cx, curAsset, rs.stateTimeSec, -half, -half, size, size, deathAlpha);
    }

    // Additive hit flash pass (NSH-safe substitute for cx.filter brightness!)
    if (rs.hitFlash > 0.02) {
      cx.save();
      cx.globalCompositeOperation = "lighter";
      drawSheetFrame(
        cx,
        curAsset,
        rs.stateTimeSec,
        -half,
        -half,
        size,
        size,
        deathAlpha * rs.hitFlash * 0.85
      );
      cx.restore();
    }
  } else {
    drawProceduralMonster(cx, monster.id, monster, size, timeSec, rs, deathAlpha);

    if (rs.hitFlash > 0.02) {
      cx.save();
      cx.globalCompositeOperation = "lighter";
      drawProceduralMonster(cx, monster.id, monster, size, timeSec, rs, deathAlpha * rs.hitFlash * 0.85);
      cx.restore();
    }
  }

  // Bright central impact flash bloom when struck
  if (rs.hitFlash > 0.05) {
    cx.save();
    cx.globalCompositeOperation = "lighter";
    const flashR = size * (0.3 + 0.18 * (1 - rs.hitFlash));
    const fg = cx.createRadialGradient(0, 0, 2, 0, 0, flashR);
    fg.addColorStop(0, rgbaStr([255, 248, 224], rs.hitFlash * 0.65));
    fg.addColorStop(0.5, rgbaStr(rimRgb, rs.hitFlash * 0.3));
    fg.addColorStop(1, "rgba(255,255,255,0)");
    cx.fillStyle = fg;
    cx.beginPath();
    cx.arc(0, 0, flashR, 0, TAU);
    cx.fill();
    cx.restore();
  }

  // Attack elemental shockwave burst during lunge peak
  if (lungeWave > 0.25) {
    cx.save();
    cx.globalCompositeOperation = "lighter";
    cx.strokeStyle = rgbaStr(accentRgb, lungeWave * 0.72);
    cx.lineWidth = Math.max(3, size * 0.022);
    cx.beginPath();
    cx.arc(0, 0, size * (0.28 + lungeWave * 0.28), 0, TAU);
    cx.stroke();
    cx.restore();
  }

  // 5. Frost Shield Ice Crystal Prison Overlay when frozen
  if (rs.frozen && rs.state !== "death") {
    const iceA = clamp(0.45 + 0.55 * rs.freezeRatio, 0.2, 0.95);
    cx.save();
    cx.globalAlpha = iceA * deathAlpha;
    const iceG = cx.createLinearGradient(-half * 0.7, -half * 0.8, half * 0.7, half * 0.8);
    iceG.addColorStop(0, "rgba(205, 248, 255, 0.42)");
    iceG.addColorStop(0.5, "rgba(76, 206, 255, 0.22)");
    iceG.addColorStop(1, "rgba(180, 242, 255, 0.48)");
    cx.fillStyle = iceG;
    cx.strokeStyle = "rgba(218, 250, 255, 0.88)";
    cx.lineWidth = Math.max(2, size * 0.012);
    cx.beginPath();
    cx.moveTo(0, -half * 0.92);
    cx.lineTo(half * 0.74, -half * 0.36);
    cx.lineTo(half * 0.62, half * 0.72);
    cx.lineTo(0, half * 0.92);
    cx.lineTo(-half * 0.62, half * 0.72);
    cx.lineTo(-half * 0.74, -half * 0.36);
    cx.closePath();
    cx.fill();
    cx.stroke();

    // Facet specular highlight lines
    cx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    cx.lineWidth = 1.4;
    cx.beginPath();
    cx.moveTo(-half * 0.35, -half * 0.55);
    cx.lineTo(half * 0.25, half * 0.45);
    cx.moveTo(half * 0.32, -half * 0.42);
    cx.lineTo(-half * 0.18, half * 0.52);
    cx.stroke();
    cx.restore();
  }

  cx.restore();
}

// ---------------------------------------------------------------------------
// Bestiary / Card Preview Helper
// ---------------------------------------------------------------------------

/**
 * Draws a compact boss portrait framed inside a Chinese Sumi-Ink Medallion
 * for Xuan-paper Home Stage cards, Bestiary, and Victory Scroll plaques.
 * Prefers the lightweight 160x160 `sheetPack.portrait` when available so the
 * Bestiary never decodes ten 1920x1920 idle atlases (~147 MB) into RAM.
 * When `locked` is true, renders a mysterious dark ink-wash silhouette.
 */
export function renderMonsterPreview(
  cx: CanvasRenderingContext2D,
  width: number,
  height: number,
  monster: MonsterDef,
  sheetPack: PortraitAwareSheetPack | undefined,
  timeSec: number,
  locked = false
): void {
  cx.clearRect(0, 0, width, height);

  const cxMid = width * 0.5;
  const cyMid = height * 0.5;
  const minSide = Math.min(width, height);
  const medR = minSide * 0.46;
  const rim = hexToRgb(monster.arena.rimGlow);

  // 1. Deep sumi-ink medallion disc clipped cleanly (pops dramatically on Xuan paper)
  cx.save();
  cx.beginPath();
  cx.arc(cxMid, cyMid, medR, 0, TAU);
  cx.clip();

  const bg = cx.createRadialGradient(cxMid, cyMid * 0.9, medR * 0.08, cxMid, cyMid, medR);
  bg.addColorStop(0, monster.arena.skyBottom);
  bg.addColorStop(0.68, monster.arena.skyTop);
  bg.addColorStop(1, "#0d0b0e");
  cx.fillStyle = bg;
  cx.fillRect(0, 0, width, height);

  // Subtle distant ink-mountain silhouette inside the medallion
  cx.fillStyle = "rgba(8, 7, 10, 0.55)";
  cx.beginPath();
  cx.moveTo(0, height);
  cx.lineTo(0, cyMid + medR * 0.22);
  cx.quadraticCurveTo(cxMid * 0.55, cyMid - medR * 0.14, cxMid, cyMid + medR * 0.16);
  cx.quadraticCurveTo(cxMid * 1.45, cyMid - medR * 0.1, width, cyMid + medR * 0.24);
  cx.lineTo(width, height);
  cx.closePath();
  cx.fill();

  const glow = cx.createRadialGradient(cxMid, cyMid, 4, cxMid, cyMid, medR * 0.88);
  glow.addColorStop(0, rgbaStr(rim, locked ? 0.16 : 0.4));
  glow.addColorStop(1, "rgba(0,0,0,0)");
  cx.fillStyle = glow;
  cx.fillRect(0, 0, width, height);

  const size = minSide * 0.86;
  if (!locked && sheetPack?.portrait) {
    const hover = Math.sin(timeSec * 2.2) * size * 0.02;
    const dx = (width - size) * 0.5;
    const dy = (height - size) * 0.5 + hover;
    cx.drawImage(sheetPack.portrait, dx, dy, size, size);
  } else {
    const rs = createInitialMonsterRenderState();
    renderMonster(
      cx,
      cxMid,
      height * 0.9,
      minSide * 0.8,
      monster,
      locked ? undefined : sheetPack,
      rs,
      timeSec
    );
  }

  if (locked) {
    cx.fillStyle = "rgba(14, 12, 16, 0.8)";
    cx.fillRect(0, 0, width, height);
    cx.fillStyle = "rgba(243, 236, 224, 0.62)";
    cx.font = `900 ${Math.round(minSide * 0.34)}px "SF Pro Display", "PingFang SC", "Segoe UI", sans-serif`;
    cx.textAlign = "center";
    cx.textBaseline = "middle";
    cx.fillText("?", cxMid, cyMid + 1);
  }
  cx.restore();

  // 2. Handcrafted calligraphic sumi-ink & antique-gold/elemental brush ring border
  cx.save();
  cx.lineCap = "round";
  cx.strokeStyle = "rgba(31, 27, 24, 0.88)";
  cx.lineWidth = Math.max(2, minSide * 0.036);
  cx.beginPath();
  cx.arc(cxMid, cyMid, medR, 0, TAU);
  cx.stroke();

  // Broken inner flying-white elemental accent arc
  cx.strokeStyle = locked ? "rgba(182, 131, 40, 0.38)" : rgbaStr(rim, 0.72);
  cx.lineWidth = Math.max(1.2, minSide * 0.02);
  cx.beginPath();
  cx.arc(cxMid, cyMid, medR * 0.95, -0.8, 1.9);
  cx.stroke();
  cx.beginPath();
  cx.arc(cxMid, cyMid, medR * 0.95, 2.35, 4.9);
  cx.stroke();
  cx.restore();
}

// ---------------------------------------------------------------------------
// Lightweight Static Xuan-Paper Scroll Backdrop for Home Adventure Map
// ---------------------------------------------------------------------------

/**
 * Draws an ultra-fast (~0.2ms), static-friendly warm Xuan-paper scroll
 * backdrop (`#F6F0E4` -> `#ECE2CE`) with faint layered distant sumi-ink
 * mountain washes along the lower horizon and delicate parchment vignette.
 */
export function renderHomeInkBackdrop(
  cx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  if (width <= 0 || height <= 0) return;

  // 1. Warm Xuan-paper vertical wash
  const paper = cx.createLinearGradient(0, 0, 0, height);
  paper.addColorStop(0, "#F6F0E4");
  paper.addColorStop(0.58, "#F1E8D8");
  paper.addColorStop(1, "#ECE2CE");
  cx.fillStyle = paper;
  cx.fillRect(0, 0, width, height);

  // 2. Soft sunlit rice-paper luminosity at upper center
  const sunR = Math.max(width, height) * 0.62;
  const sun = cx.createRadialGradient(width * 0.5, height * 0.16, 12, width * 0.5, height * 0.16, sunR);
  sun.addColorStop(0, "rgba(255, 252, 245, 0.52)");
  sun.addColorStop(0.55, "rgba(255, 250, 240, 0.15)");
  sun.addColorStop(1, "rgba(255, 250, 240, 0)");
  cx.fillStyle = sun;
  cx.fillRect(0, 0, width, height);

  // 3. Faint layered distant sumi-ink mountain washes along lower horizon
  const horizonY = height * 0.96;
  drawInkMountainLayer(
    cx,
    width,
    height * 1.15,
    horizonY,
    FAR_PEAKS,
    "rgba(31, 27, 24, 0.045)",
    "rgba(31, 27, 24, 0.015)",
    "rgba(31, 27, 24, 0.03)",
    -height * 0.11
  );
  drawInkMountainLayer(
    cx,
    width,
    height * 0.95,
    horizonY,
    MID_PEAKS,
    "rgba(31, 27, 24, 0.062)",
    "rgba(31, 27, 24, 0.02)",
    "rgba(31, 27, 24, 0.038)",
    -height * 0.055
  );
  drawInkMountainLayer(
    cx,
    width,
    height * 0.85,
    horizonY,
    NEAR_PEAKS,
    "rgba(31, 27, 24, 0.075)",
    "rgba(31, 27, 24, 0.03)",
    "rgba(31, 27, 24, 0.042)",
    0
  );

  // 4. Delicate pale Xuan-paper mist veil softening mountain bases
  const mist = cx.createLinearGradient(0, height * 0.72, 0, height);
  mist.addColorStop(0, "rgba(243, 236, 224, 0)");
  mist.addColorStop(0.55, "rgba(243, 236, 224, 0.42)");
  mist.addColorStop(1, "rgba(236, 226, 206, 0.72)");
  cx.fillStyle = mist;
  cx.fillRect(0, height * 0.72, width, height * 0.28);

  // 5. Subtle warm parchment corner vignette
  const vig = cx.createRadialGradient(
    width * 0.5,
    height * 0.46,
    Math.min(width, height) * 0.34,
    width * 0.5,
    height * 0.5,
    Math.hypot(width, height) * 0.66
  );
  vig.addColorStop(0, "rgba(128, 102, 72, 0)");
  vig.addColorStop(1, "rgba(128, 102, 72, 0.11)");
  cx.fillStyle = vig;
  cx.fillRect(0, 0, width, height);
}
