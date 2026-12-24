import { Sound } from "nsh";

/**
 * Procedural 16-bit mono 32 kHz WAV SFX engine for WORDFORGE Boss Dictation.
 *
 * All sounds are synthesized at runtime into Uint8Array WAV buffers and loaded
 * via NSH `Sound.load(...)` with `setTimeout(0)` yields between instruments so
 * startup stays smooth on both Windows and macOS. Total bank: 19 short sounds
 * (well under NSH's 64-sound / 16 MB decoded budget).
 */

const SR = 32000;
const TAU = Math.PI * 2;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function toWav(buf: Float32Array): Uint8Array {
  const numSamples = buf.length;
  const dataBytes = numSamples * 2;
  const out = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(out);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SR, true);
  view.setUint32(28, SR * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < numSamples; i++) {
    const v = clamp(buf[i], -1, 1);
    view.setInt16(44 + i * 2, Math.round(v * 32767), true);
  }
  return new Uint8Array(out);
}

function add(
  buf: Float32Array,
  startSec: number,
  durSec: number,
  fn: (t: number, noise: number, p: number) => number,
  seed: number
): void {
  const rng = mulberry32(seed * 9973 + 12345);
  const s0 = Math.round(startSec * SR);
  const n = Math.max(1, Math.round(durSec * SR));
  for (let i = 0; i < n; i++) {
    const idx = s0 + i;
    if (idx >= buf.length) break;
    if (idx < 0) continue;
    buf[idx] += fn(i / SR, rng() * 2 - 1, i / n);
  }
}

function renderSound(durSec: number, build: (buf: Float32Array) => void): Uint8Array {
  const buf = new Float32Array(Math.max(1, Math.ceil(durSec * SR)));
  build(buf);
  let peak = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = Math.abs(buf[i]);
    if (v > peak) peak = v;
  }
  const scale = peak > 1e-5 ? 0.9 / peak : 0;
  const fade = Math.min(96, buf.length >> 2);
  for (let i = 0; i < buf.length; i++) {
    let v = buf[i] * scale;
    if (i < fade) v *= i / fade;
    if (i > buf.length - fade) v *= (buf.length - i) / fade;
    buf[i] = v;
  }
  return toWav(buf);
}

function rngOffset(c: number): number {
  return (c * 0.173) % 1;
}

// ---------------------------------------------------------------------------
// Individual synthesized SFX
// ---------------------------------------------------------------------------

/** Forged anvil letter impact: weighty metallic thud + crisp spark click. */
function makeForge(seed: number, tune: number): Uint8Array {
  return renderSound(0.11, (buf) => {
    add(
      buf,
      0,
      0.098,
      (t) => {
        const f = 215 * tune * Math.exp(-t * 34) + 92 * tune;
        const body = Math.sin(TAU * f * t) * Math.exp(-t * 46);
        const ring = Math.sin(TAU * f * 2.74 * t) * Math.exp(-t * 84) * 0.34;
        const shimmer = Math.sin(TAU * f * 4.18 * t) * Math.exp(-t * 130) * 0.16;
        return body + ring + shimmer;
      },
      seed + 1
    );
    {
      let lp = 0;
      let hp = 0;
      add(
        buf,
        0,
        0.065,
        (t, n) => {
          lp += (n - lp) * 0.24;
          hp += (lp - hp) * 0.04;
          return (lp - hp) * Math.exp(-t * 78) * 2.2;
        },
        seed + 2
      );
    }
    {
      let prev = 0;
      add(
        buf,
        0,
        0.028,
        (t, n) => {
          const hi = n - prev;
          prev = n;
          return hi * Math.exp(-t * 250) * 0.65;
        },
        seed + 3
      );
    }
  });
}

/** Bright pentatonic forge chime layered onto letter impacts. */
function makeNote(): Uint8Array {
  return renderSound(0.22, (buf) => {
    add(
      buf,
      0,
      0.21,
      (t) => {
        const f = 440;
        const att = Math.min(1, t / 0.004);
        const env = att * Math.exp(-t * 13.5);
        return (
          (Math.sin(TAU * f * t) +
            0.34 * Math.sin(TAU * f * 2 * t) * Math.exp(-t * 20) +
            0.14 * Math.sin(TAU * f * 3 * t) * Math.exp(-t * 30)) *
          env *
          0.7
        );
      },
      9
    );
  });
}

/** Soft stone unforge click for Backspace. */
function makeBackspace(): Uint8Array {
  return renderSound(0.08, (buf) => {
    add(
      buf,
      0,
      0.075,
      (t) => {
        const f = 150 * Math.exp(-t * 26) + 75;
        return Math.sin(TAU * f * t) * Math.exp(-t * 58) * 0.7;
      },
      19
    );
    {
      let lp = 0;
      add(
        buf,
        0,
        0.045,
        (t, n) => {
          lp += (n - lp) * 0.16;
          return lp * Math.exp(-t * 85) * 1.3;
        },
        20
      );
    }
  });
}

/** Shatter + missile launch sweep when forged letters launch at the boss. */
function makeLaunch(): Uint8Array {
  return renderSound(0.32, (buf) => {
    // Rising air whoosh
    {
      let lp = 0;
      let bp = 0;
      add(
        buf,
        0,
        0.28,
        (t, n, p) => {
          const env = Math.sin(p * Math.PI) * Math.exp(-t * 3.5);
          lp += (n - lp) * (0.08 + 0.34 * p);
          bp += (lp - bp) * 0.04;
          return (lp - bp) * env * 2.8;
        },
        31
      );
    }
    // Crisp crystalline launch zing
    add(
      buf,
      0,
      0.24,
      (t, _n, p) => {
        const f = 320 + 780 * Math.pow(p, 1.3);
        const env = Math.min(1, t / 0.01) * Math.exp(-t * 11);
        return (Math.sin(TAU * f * t) * 0.55 + Math.sin(TAU * f * 1.5 * t) * 0.25) * env;
      },
      32
    );
  });
}

/** Heavy boss impact crunch + sub drop + molten debris pings. */
function makeBossHit(seedBase: number, heavy: boolean): Uint8Array {
  const dur = heavy ? 0.72 : 0.44;
  const subF0 = heavy ? 138 : 162;
  return renderSound(dur, (buf) => {
    add(
      buf,
      0,
      Math.min(0.55, dur),
      (t) => {
        const k = 15;
        const fEnd = 42;
        const phase = TAU * (fEnd * t + ((subF0 - fEnd) * (1 - Math.exp(-k * t))) / k);
        const env = Math.min(1, t / 0.004) * Math.exp(-t * (heavy ? 6.5 : 10));
        return Math.tanh(Math.sin(phase) * 1.85) * env * 0.96;
      },
      seedBase + 1
    );
    {
      let lp = 0;
      let bp = 0;
      add(
        buf,
        0,
        0.18,
        (t, n) => {
          lp += (n - lp) * 0.12;
          bp += (lp - bp) * 0.02;
          return (lp - bp) * Math.exp(-t * 28) * 3.5;
        },
        seedBase + 2
      );
    }
    {
      let prev = 0;
      add(
        buf,
        0,
        0.055,
        (t, n) => {
          const hi = n - prev;
          prev = n;
          return hi * Math.exp(-t * 82) * 0.92;
        },
        seedBase + 3
      );
    }
    const rng = mulberry32(seedBase * 41 + 7);
    const grains = heavy ? 14 : 8;
    for (let g = 0; g < grains; g++) {
      const start = 0.014 + rng() * (heavy ? 0.22 : 0.14);
      const gd = 0.05 + rng() * 0.12;
      const freq = 1200 + rng() * 4200;
      const gain = 0.14 + rng() * 0.2;
      add(
        buf,
        start,
        gd,
        (t) => Math.sin(TAU * freq * t) * Math.exp(-t * 38) * gain,
        seedBase + 50 + g
      );
    }
  });
}

/** Bright heroic CRIT chime. */
function makeCrit(): Uint8Array {
  return renderSound(0.42, (buf) => {
    const notes = [1174.66, 1567.98, 2093.0, 2637.02];
    for (let k = 0; k < notes.length; k++) {
      const f = notes[k];
      add(
        buf,
        k * 0.042,
        0.34,
        (t) => {
          const env = Math.min(1, t / 0.004) * Math.exp(-t * 10);
          return (
            (Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * f * 2 * t) * Math.exp(-t * 18)) *
            env *
            0.38
          );
        },
        160 + k
      );
    }
  });
}

/** FEVER ignition: riser -> sub impact -> chord stab -> upward gold arp. */
function makeFever(): Uint8Array {
  return renderSound(1.05, (buf) => {
    {
      let lp = 0;
      let phase = 0;
      add(
        buf,
        0,
        0.3,
        (_t, n, p) => {
          const f = 115 * Math.pow(4.2, p);
          phase += (TAU * f) / SR;
          const saw = ((phase / TAU) % 1) * 2 - 1;
          lp += (saw - lp) * (0.06 + 0.4 * p);
          return (lp * 0.76 + n * 0.4) * Math.pow(p, 2.1) * 0.55;
        },
        511
      );
    }
    add(
      buf,
      0.27,
      0.52,
      (t) => {
        const phase = TAU * (44 * t + (116 * (1 - Math.exp(-13 * t))) / 13);
        return Math.tanh(Math.sin(phase) * 1.9) * Math.exp(-t * 6.4) * 0.94;
      },
      512
    );
    const chord = [220, 329.63, 440, 554.37, 659.25, 880];
    for (let c = 0; c < chord.length; c++) {
      const f = chord[c];
      let ph = rngOffset(c);
      add(
        buf,
        0.27,
        0.68,
        (t) => {
          ph += f / SR;
          const saw = (ph % 1) * 2 - 1;
          const env = Math.min(1, t / 0.008) * Math.exp(-t * 4.5);
          return (Math.sin(TAU * f * t) * 0.48 + saw * 0.28) * env * 0.17;
        },
        520 + c
      );
    }
    const arp = [659.25, 880, 1108.73, 1318.51, 1760, 2217.46];
    for (let a = 0; a < arp.length; a++) {
      const f = arp[a];
      add(
        buf,
        0.38 + a * 0.065,
        0.32,
        (t) => {
          const env = Math.min(1, t / 0.004) * Math.exp(-t * 10.5);
          return Math.sin(TAU * f * t) * env * 0.28;
        },
        540 + a
      );
    }
  });
}

/** ❄ Freeze Shield: shimmering crystalline frost wave + healing chime. */
function makeSkillFreeze(): Uint8Array {
  return renderSound(0.76, (buf) => {
    // Icy filtered noise sweep
    {
      let lp = 0;
      let hp = 0;
      add(
        buf,
        0,
        0.55,
        (t, n, p) => {
          lp += (n - lp) * (0.35 + 0.35 * (1 - p));
          hp += (lp - hp) * 0.16;
          const env = Math.min(1, t / 0.03) * Math.exp(-t * 5.2);
          return (lp - hp) * env * 2.2;
        },
        601
      );
    }
    // Crystalline bell cluster
    const bells = [1046.5, 1318.51, 1567.98, 2093.0, 2637.02, 3135.96];
    for (let i = 0; i < bells.length; i++) {
      const f = bells[i];
      add(
        buf,
        0.02 + i * 0.045,
        0.54,
        (t) => {
          const env = Math.min(1, t / 0.005) * Math.exp(-t * 7.2);
          return (
            (Math.sin(TAU * f * t) + 0.28 * Math.sin(TAU * f * 2.01 * t) * Math.exp(-t * 14)) *
            env *
            0.24
          );
        },
        610 + i
      );
    }
  });
}

/** ⚡ Thunder Hint: crisp electric crackle + bolt snap. */
function makeSkillThunder(): Uint8Array {
  return renderSound(0.46, (buf) => {
    // High-voltage crackle burst
    {
      let prev = 0;
      add(
        buf,
        0,
        0.16,
        (t, n) => {
          const hi = n - prev;
          prev = n;
          const pulse = Math.sin(t * 210) > 0 ? 1 : 0.45;
          return hi * pulse * Math.exp(-t * 24) * 1.35;
        },
        640
      );
    }
    // Descending electric zap
    {
      let ph = 0;
      add(
        buf,
        0,
        0.28,
        (t) => {
          const f = 1480 * Math.exp(-t * 9.5) + 180;
          ph += (TAU * f) / SR;
          const sq = Math.sin(ph) >= 0 ? 1 : -1;
          return (sq * 0.35 + Math.sin(ph) * 0.55) * Math.exp(-t * 12) * 0.55;
        },
        641
      );
    }
    // Spark chime confirmation
    add(
      buf,
      0.08,
      0.32,
      (t) =>
        (Math.sin(TAU * 1318.5 * t) * 0.4 + Math.sin(TAU * 1975.5 * t) * 0.25) *
        Math.exp(-t * 11),
      642
    );
  });
}

/** 🔥 Inferno Strike: blazing meteor roar + colossal sub explosion. */
function makeSkillInferno(): Uint8Array {
  return renderSound(1.15, (buf) => {
    // Sub blast
    add(
      buf,
      0.04,
      0.92,
      (t) => {
        const phase = TAU * (36 * t + (140 * (1 - Math.exp(-9 * t))) / 9);
        const env = Math.min(1, t / 0.008) * Math.exp(-t * 3.8);
        return Math.tanh(Math.sin(phase) * 2.2) * env * 0.98;
      },
      680
    );
    // Fire roar noise
    {
      let lp = 0;
      let bp = 0;
      add(
        buf,
        0,
        1.05,
        (t, n) => {
          lp += (n - lp) * 0.14;
          bp += (lp - bp) * 0.015;
          const env = Math.min(1, t / 0.04) * Math.exp(-t * 3.4);
          return (lp - bp) * env * 3.2;
        },
        681
      );
    }
    // Fiery brass power chord
    const notes = [293.66, 440, 587.33, 880, 1174.66];
    for (let i = 0; i < notes.length; i++) {
      const f = notes[i];
      let ph = rngOffset(i);
      add(
        buf,
        0.05,
        0.8,
        (t) => {
          ph += f / SR;
          const saw = (ph % 1) * 2 - 1;
          const env = Math.min(1, t / 0.015) * Math.exp(-t * 4.2);
          return (saw * 0.35 + Math.sin(TAU * f * t) * 0.5) * env * 0.22;
        },
        690 + i
      );
    }
  });
}

/** Tense low boss warning pulse when attack charge nears full. */
function makeBossWarning(): Uint8Array {
  return renderSound(0.32, (buf) => {
    add(
      buf,
      0,
      0.28,
      (t) => {
        const f = 140 + 45 * Math.sin(t * 24);
        const env = Math.min(1, t / 0.02) * Math.exp(-t * 8.5);
        return Math.tanh(Math.sin(TAU * f * t) * 1.6) * env * 0.65;
      },
      710
    );
  });
}

/** Heavy boss lunge roar + player hurt impact. */
function makeBossAttack(): Uint8Array {
  return renderSound(0.55, (buf) => {
    // Low monster growl + impact thud
    {
      let ph = 0;
      add(
        buf,
        0,
        0.48,
        (t) => {
          const f = 128 * Math.exp(-t * 4.5) + 42;
          ph += (TAU * f) / SR;
          const saw = ((ph / TAU) % 1) * 2 - 1;
          const env = Math.min(1, t / 0.01) * Math.exp(-t * 6.5);
          return Math.tanh((Math.sin(ph) * 0.7 + saw * 0.55) * 1.8) * env * 0.92;
        },
        720
      );
    }
    {
      let lp = 0;
      add(
        buf,
        0,
        0.34,
        (t, n) => {
          lp += (n - lp) * 0.18;
          return lp * Math.exp(-t * 11) * 2.1;
        },
        721
      );
    }
  });
}

/** Wrong letter/word metallic clang + dull double-thunk. */
function makeWrong(): Uint8Array {
  return renderSound(0.26, (buf) => {
    add(
      buf,
      0,
      0.1,
      (t) => {
        const phase = TAU * (95 * t + (52 * (1 - Math.exp(-38 * t))) / 38);
        return Math.tanh(Math.sin(phase) * 1.5) * Math.exp(-t * 28) * 0.8;
      },
      730
    );
    add(
      buf,
      0.072,
      0.15,
      (t) => {
        const phase = TAU * (78 * t + (44 * (1 - Math.exp(-34 * t))) / 34);
        return Math.tanh(Math.sin(phase) * 1.55) * Math.exp(-t * 22) * 0.92;
      },
      731
    );
    // Dissonant metallic clang
    add(
      buf,
      0,
      0.18,
      (t) =>
        (Math.sin(TAU * 311 * t) * 0.32 + Math.sin(TAU * 466 * t) * 0.25) * Math.exp(-t * 20),
      732
    );
  });
}

/** Victory fanfare: heroic ascending arpeggio + warm triumphant chord + bells. */
function makeVictory(): Uint8Array {
  return renderSound(1.85, (buf) => {
    add(
      buf,
      0,
      0.48,
      (t) => {
        const phase = TAU * (52 * t + (90 * (1 - Math.exp(-14 * t))) / 14);
        return Math.tanh(Math.sin(phase) * 1.6) * Math.exp(-t * 6.2) * 0.82;
      },
      801
    );
    const notes = [392, 523.25, 659.25, 783.99, 1046.5, 1318.51];
    for (let k = 0; k < notes.length; k++) {
      const f = notes[k];
      add(
        buf,
        0.02 + k * 0.088,
        0.5,
        (t) => {
          const env = Math.min(1, t / 0.005) * Math.exp(-t * 7.8);
          return (
            (Math.sin(TAU * f * t) +
              0.35 * Math.sin(TAU * f * 2 * t) * Math.exp(-t * 14) +
              0.14 * Math.sin(TAU * f * 3 * t) * Math.exp(-t * 22)) *
            env *
            0.34
          );
        },
        810 + k
      );
    }
    const chord = [261.63, 329.63, 392, 523.25, 659.25];
    for (let c = 0; c < chord.length; c++) {
      const f = chord[c];
      let ph = rngOffset(c);
      add(
        buf,
        0.54,
        1.25,
        (t) => {
          ph += f / SR;
          const saw = (ph % 1) * 2 - 1;
          const env = Math.min(1, t / 0.08) * Math.exp(-t * 2.6);
          return (Math.sin(TAU * f * t) * 0.62 + saw * 0.16) * env * 0.19;
        },
        830 + c
      );
    }
  });
}

/** Defeat rumble: somber descending minor tones + deep rumble. */
function makeDefeat(): Uint8Array {
  return renderSound(1.25, (buf) => {
    const notes = [329.63, 293.66, 246.94, 196.0];
    for (let k = 0; k < notes.length; k++) {
      const f = notes[k];
      add(
        buf,
        k * 0.16,
        0.58,
        (t) => {
          const env = Math.min(1, t / 0.015) * Math.exp(-t * 4.8);
          return (Math.sin(TAU * f * t) * 0.65 + Math.sin(TAU * f * 0.5 * t) * 0.35) * env * 0.34;
        },
        860 + k
      );
    }
    add(
      buf,
      0.1,
      1.05,
      (t) => Math.sin(TAU * (56 * Math.exp(-t * 1.2) + 32) * t) * Math.exp(-t * 2.5) * 0.55,
      870
    );
  });
}

/** Subtle airy swipe when next word enters. */
function makeWhoosh(): Uint8Array {
  return renderSound(0.22, (buf) => {
    let l1 = 0;
    let l2 = 0;
    add(
      buf,
      0,
      0.22,
      (_t, n, p) => {
        const arch = Math.sin(p * Math.PI);
        l1 += (n - l1) * (0.04 + 0.22 * arch);
        l2 += (l1 - l2) * 0.06;
        return (l1 - l2) * Math.pow(arch, 1.5) * 2.1;
      },
      880
    );
  });
}

/** Crisp tactile UI click. */
function makeClick(): Uint8Array {
  return renderSound(0.055, (buf) => {
    add(
      buf,
      0,
      0.05,
      (t) => Math.sin(TAU * (620 * Math.exp(-t * 45) + 260) * t) * Math.exp(-t * 85) * 0.75,
      890
    );
  });
}

// ---------------------------------------------------------------------------
// Bank & Engine
// ---------------------------------------------------------------------------

const SOUND_BUILDERS = {
  forge0: () => makeForge(11, 0.94),
  forge1: () => makeForge(23, 1.0),
  forge2: () => makeForge(37, 1.08),
  note: makeNote,
  backspace: makeBackspace,
  launch: makeLaunch,
  hit0: () => makeBossHit(101, false),
  hit1: () => makeBossHit(211, true),
  crit: makeCrit,
  fever: makeFever,
  freeze: makeSkillFreeze,
  thunder: makeSkillThunder,
  inferno: makeSkillInferno,
  warn: makeBossWarning,
  bossAttack: makeBossAttack,
  wrong: makeWrong,
  victory: makeVictory,
  defeat: makeDefeat,
  whoosh: makeWhoosh,
  click: makeClick,
};

type SoundName = keyof typeof SOUND_BUILDERS;

const FORGE_VARIANTS = ["forge0", "forge1", "forge2"] as const;
const PENTATONIC_RATES = [0.84, 0.944, 1.0, 1.122, 1.26, 1.335, 1.498, 1.587, 1.682, 1.782, 1.89];

class BattleSoundEngine {
  private muted = false;
  private initPromise: Promise<void> | null = null;
  private loaded: Partial<Record<SoundName, Sound>> = {};
  private disposed = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private ensureInit(): void {
    if (this.disposed || this.initPromise) return;
    this.initPromise = (async () => {
      try {
        const ok = await Sound.available();
        if (!ok || this.disposed) return;
        const names = Object.keys(SOUND_BUILDERS) as SoundName[];
        for (const name of names) {
          if (this.disposed) break;
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          if (this.disposed) break;
          let bytes: Uint8Array;
          try {
            bytes = SOUND_BUILDERS[name]();
          } catch {
            continue;
          }
          try {
            const s = await Sound.load(bytes);
            if (this.disposed) {
              s.dispose();
            } else {
              this.loaded[name] = s;
            }
          } catch {
            // Ignore decode/unavailable in headless or test environments
          }
        }
      } catch {
        // Sound unavailable
      }
    })();
  }

  preload(): void {
    this.ensureInit();
  }

  private play(name: SoundName, volume: number, rate = 1): void {
    if (this.muted || this.disposed) return;
    this.ensureInit();
    const s = this.loaded[name];
    if (!s) return;
    try {
      s.play({
        volume: clamp(volume, 0, 1),
        rate: clamp(rate, 0.5, 2),
      });
    } catch {
      // Ignore runtime audio glitches
    }
  }

  /** Forged-letter anvil impact with rising pentatonic combo pitch. */
  playForge(combo: number, letterIndex = 0): void {
    const idx = Math.max(0, combo + letterIndex) % PENTATONIC_RATES.length;
    const rate = PENTATONIC_RATES[idx];
    const variant = FORGE_VARIANTS[Math.abs(letterIndex) % FORGE_VARIANTS.length];
    const energy = Math.min(1, combo / 12);
    this.play(variant, 0.5 + 0.14 * energy, clamp(0.92 + (letterIndex % 5) * 0.04, 0.5, 2));
    this.play("note", 0.24 + 0.16 * energy, rate);
  }

  playBackspace(): void {
    this.play("backspace", 0.34, 0.96);
  }

  playShatterLaunch(wordLength: number): void {
    const rate = clamp(1.12 - Math.min(0.24, wordLength * 0.018), 0.75, 1.25);
    this.play("launch", 0.54, rate);
  }

  playBossHit(combo: number, isCrit = false): void {
    const heavy = isCrit || combo >= 5;
    const rate = clamp(0.94 + Math.min(0.18, combo * 0.012), 0.5, 2);
    this.play(heavy ? "hit1" : "hit0", heavy ? 0.7 : 0.58, rate);
    if (isCrit) {
      this.play("crit", 0.5, clamp(0.98 + Math.min(0.16, combo * 0.01), 0.5, 2));
    }
  }

  playCrit(): void {
    this.play("crit", 0.54, 1.04);
  }

  playFever(): void {
    this.play("fever", 0.74, 1);
  }

  playSkillFreeze(): void {
    this.play("freeze", 0.7, 1);
  }

  playSkillThunder(): void {
    this.play("thunder", 0.68, 1);
  }

  playSkillInferno(): void {
    this.play("inferno", 0.78, 1);
  }

  playBossWarning(): void {
    this.play("warn", 0.44, 1);
  }

  playBossAttack(): void {
    this.play("bossAttack", 0.74, 1);
  }

  playWrong(): void {
    this.play("wrong", 0.56, 1);
  }

  playVictory(): void {
    this.play("victory", 0.76, 1);
  }

  playDefeat(): void {
    this.play("defeat", 0.7, 1);
  }

  playNextWord(): void {
    this.play("whoosh", 0.24, 1);
  }

  playClick(): void {
    this.play("click", 0.36, 1);
  }

  dispose(): void {
    this.disposed = true;
    for (const s of Object.values(this.loaded)) {
      try {
        s?.dispose();
      } catch {
        // ignore
      }
    }
    this.loaded = {};
  }
}

export const sfx = new BattleSoundEngine();
