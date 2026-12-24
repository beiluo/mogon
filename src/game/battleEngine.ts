import type { CanvasRenderingContext2D } from "nsh";
import { sfx } from "../audio/sfx";
import { tts } from "../audio/tts";
import { getMonsterSheetPack } from "../assets/monsters/sheets";
import { getMonsterById, getMonsterByIndex } from "../data/monsters";
import type {
  BattleHudSnapshot as BaseBattleHudSnapshot,
  BattleMode,
  BattlePhase,
  BattleSummary,
  MonsterAnimState,
  MonsterDef,
  MonsterId,
  MonsterSheetPack,
  Unit,
  VocabWord,
  WordCountOption,
} from "../types";
import {
  debrisTile,
  drawDebris,
  drawGlyphFracturedAt,
  drawGlyphIntactAt,
  glyphAdvance,
} from "./glyphs";
import {
  ArenaAmbientSystem,
  createInitialMonsterRenderState,
  renderArenaBackdrop,
  renderMonster,
  type MonsterRenderState,
} from "./monsterRenderer";

/**
 * Complete stateful Boss Dictation Battle Engine + Canvas 2D renderer.
 *
 * Design rules:
 *  - ZERO virtual keyboard, keycaps, WPM, or weak-key analytics.
 *  - Kids type on their physical keyboard; 3D baked letters forge directly onto
 *    glowing elemental rune anvil slots, then shatter & launch as missiles into
 *    the Boss Monster!
 *  - Capped low-spec 60fps VFX pools, zero `cx.filter`, zero `<Video>` on Canvas.
 */

export type { BattleSummary };

export interface BattleHudSnapshot extends BaseBattleHudSnapshot {
  /** Convenience alias: current energy orbs (0..3), mirrors `skill.charge`. */
  energy: number;
  /** Convenience alias: max energy orbs (3), mirrors `skill.maxCharge`. */
  maxEnergy: number;
  /** Remaining freeze duration in milliseconds (0 when not frozen). */
  frozenMs: number;
  /** Current dramatic comic/battle callout banner text (empty when none). */
  banner: string;
  /** Unique wrong words recorded so far in this battle. */
  wrongWords: VocabWord[];
  /** Elapsed battle duration in integer seconds. */
  elapsedSec: number;
  /** Final battle summary once phase reaches "victory" or "defeat", else null. */
  summary: BattleSummary | null;
  /** Total target letters (A-Z only) of current word. */
  targetLetterCount: number;
  /** Number of letters revealed by Lightning Hint on the current word. */
  revealedCount: number;
  /** Skill availability flags for HUD buttons. */
  canCastFreeze: boolean;
  canCastThunder: boolean;
  canCastInferno: boolean;
}

export interface BattleStartConfig {
  bookId: string;
  bookName: string;
  unit: Unit;
  /** Explicit word pool override (e.g. mistake-only battle). Defaults to `unit.words`. */
  words?: VocabWord[];
  /** Lowercased English words previously missed — prioritized in mixed rounds. */
  priorityWrongWords?: ReadonlySet<string>;
  mode: BattleMode;
  wordCount: WordCountOption;
  /** Optional explicit MonsterDef; defaults to `unit.bossId` / `unit.bossIndex`. */
  monster?: MonsterDef;
  /** Optional sprite-sheet pack override; defaults to `MONSTER_SHEETS[monster.id]`. */
  sheetPack?: MonsterSheetPack;
  showLetterSlots?: boolean;
  autoPronounce?: boolean;
  reducedEffects?: boolean;
  /** Set `false` for deterministic ordering in tests. Defaults to `true`. */
  shuffle?: boolean;
  onHudChange?: (snapshot: BattleHudSnapshot) => void;
  onComplete?: (summary: BattleSummary) => void;
}

// ---------------------------------------------------------------------------
// Internal VFX Data Types (strictly capped for low-spec 60fps)
// ---------------------------------------------------------------------------

interface ForgedLetterVisual {
  letterIndex: number;
  char: string;
  bornSec: number;
  landed: boolean;
  fracturedAge: number;
  isHinted: boolean;
}

interface LetterMissile {
  char: string;
  fromXNorm: number;
  fromYNorm: number;
  toXNorm: number;
  toYNorm: number;
  fontPx: number;
  delaySec: number;
  elapsedSec: number;
  durationSec: number;
  gold: boolean;
  inferno: boolean;
  damageOnEnd: number;
  isCrit: boolean;
  isLast: boolean;
  launched: boolean;
}

interface DebrisShard {
  xNorm: number;
  yNorm: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  size: number;
  variant: number;
  gold: boolean;
  life: number;
  maxLife: number;
  settled: boolean;
}

interface SparkParticle {
  xNorm: number;
  yNorm: number;
  vx: number;
  vy: number;
  length: number;
  color: [number, number, number];
  life: number;
  maxLife: number;
}

interface ConfettiPiece {
  xNorm: number;
  yNorm: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  w: number;
  h: number;
  color: string;
  life: number;
  maxLife: number;
}

interface StarburstFx {
  xNorm: number;
  yNorm: number;
  radius: number;
  spikes: number;
  color: string;
  innerColor: string;
  life: number;
  maxLife: number;
}

interface ShockRingFx {
  xNorm: number;
  yNorm: number;
  maxRx: number;
  color: [number, number, number];
  life: number;
  maxLife: number;
}

interface LightningBoltFx {
  toXNorm: number;
  toYNorm: number;
  seed: number;
  life: number;
  maxLife: number;
}

interface InkSplatterFx {
  xNorm: number;
  yNorm: number;
  vx: number;
  vy: number;
  radius: number;
  stretch: number;
  angle: number;
  accentRim: [number, number, number];
  life: number;
  maxLife: number;
}

interface InkSlashFx {
  xNorm: number;
  yNorm: number;
  radius: number;
  angle: number;
  accent: [number, number, number];
  life: number;
  maxLife: number;
}

interface FloatingPop {
  text: string;
  xNorm: number;
  yNorm: number;
  vy: number;
  colorTop: string;
  colorBot: string;
  scale: number;
  life: number;
  maxLife: number;
}

interface BannerCallout {
  text: string;
  accent: string;
  tilt: number;
  life: number;
  maxLife: number;
}

interface LayoutSlot {
  kind: "letter" | "sep";
  char: string; // display char for sep, or target char for letter
  letterIndex: number; // -1 for sep
  weight: number;
}

const TAU = Math.PI * 2;
const SEP_REGEX = /[ \-'.’]/;
const LETTER_REGEX = /^[a-zA-Z]$/;

const MAX_ENERGY = 3;
const COST_FREEZE = 2;
const COST_THUNDER = 1;
const COST_INFERNO = 3;
const FREEZE_DURATION_SEC = 8.0;
const FEVER_COMBO_THRESHOLD = 5;
const MAX_HEARTS = 4;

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

function normalizeWordKey(en: string): string {
  return en.trim().toLowerCase();
}

function extractLetters(en: string): string {
  return en.replace(/[^a-zA-Z]/g, "").toLowerCase();
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const num = parseInt(clean.slice(0, 6), 16);
  if (!Number.isFinite(num)) return [255, 110, 48];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgba(c: [number, number, number], a: number): string {
  return `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${clamp(a, 0, 1).toFixed(3)})`;
}

// ---------------------------------------------------------------------------
// BattleEngine
// ---------------------------------------------------------------------------

export class BattleEngine {
  // Config & context
  private bookId = "";
  private bookName = "";
  private unitId = "";
  private unitCode = "01";
  private unitName = "";
  private mode: BattleMode = "standard";
  private monster: MonsterDef = getMonsterByIndex(0);
  private sheetPack: MonsterSheetPack | undefined = undefined;
  private sheetOverrides: Partial<Record<MonsterId, MonsterSheetPack>> = {};

  private showLetterSlots = true;
  private autoPronounce = true;
  private reducedEffects = false;

  private onHudChange?: (snapshot: BattleHudSnapshot) => void;
  private onComplete?: (summary: BattleSummary) => void;

  // Battle state
  private phase: BattlePhase = "intro";
  private introTimerSec = 0;
  private queue: VocabWord[] = [];
  private wordIndex = 0;
  private initialWordCount = 0;
  private typedLetters = "";
  private copyMode = false;
  private currentWordUsedHint = false;
  private currentWordMissed = false;
  private revealedIndices = new Set<number>();

  private monsterMaxHp = 10;
  private monsterHp = 10;
  private displayedMonsterHp = 10;
  private playerMaxHearts = MAX_HEARTS;
  private playerHearts = MAX_HEARTS;

  private bossAttackCharge = 0;
  private warningPlayedForCycle = false;
  private energy = 0;
  private freezeRemainingSec = 0;

  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private feverActive = false;
  private feverBlend = 0;
  private cleanClears = 0;
  private statusMessage = "";

  // Word outcome tracking
  private missedWordMap = new Map<string, VocabWord>();
  private masteredWordSet = new Set<string>();
  private retryScheduledKeys = new Set<string>();

  // Timers & state locks
  private wrongLockSec = 0;
  private wordAdvanceTimerSec = 0;
  private pendingDeathVictorySec = 0;
  private elapsedSec = 0;
  private lastHudBroadcastCharge = -1;
  private lastHudBroadcastFreeze = -1;
  private lastHudBroadcastSec = -1;
  private summary: BattleSummary | null = null;
  private completedFired = false;

  // Animation & VFX
  private clockSec = 0;
  private lastDrawNowMs: number | null = null;
  private steppedThisFrame = false;
  private monsterRender: MonsterRenderState = createInitialMonsterRenderState();
  private ambient = new ArenaAmbientSystem();

  private forgedVisuals: ForgedLetterVisual[] = [];
  private missiles: LetterMissile[] = [];
  private shards: DebrisShard[] = [];
  private sparks: SparkParticle[] = [];
  private confetti: ConfettiPiece[] = [];
  private bursts: StarburstFx[] = [];
  private rings: ShockRingFx[] = [];
  private bolts: LightningBoltFx[] = [];
  private inkDrops: InkSplatterFx[] = [];
  private inkSlashes: InkSlashFx[] = [];
  private pops: FloatingPop[] = [];
  private callout: BannerCallout | null = null;

  private screenShake = 0;
  private cameraPunch = 0;
  private redFlash = 0;
  private iceFlash = 0;
  private infernoFlash = 0;
  private feverFlash = 0;

  // Cached last layout positions for accurate missile launch origin
  private lastSlotXNorms: number[] = [];
  private lastLetterFontPx = 86;

  constructor(initialConfig?: BattleStartConfig) {
    if (initialConfig) {
      this.start(initialConfig);
    }
  }

  /** Starts a fresh Boss Dictation battle. */
  start(config: BattleStartConfig): void {
    this.bookId = config.bookId;
    this.bookName = config.bookName;
    this.unitId = config.unit.id;
    this.unitCode = config.unit.code;
    this.unitName = config.unit.name;
    this.mode = config.mode;
    this.showLetterSlots = config.showLetterSlots ?? true;
    this.autoPronounce = config.autoPronounce ?? true;
    this.reducedEffects = config.reducedEffects ?? false;
    this.onHudChange = config.onHudChange;
    this.onComplete = config.onComplete;

    this.monster =
      config.monster ??
      (config.unit.bossId
        ? getMonsterById(config.unit.bossId)
        : getMonsterByIndex(config.unit.bossIndex));
    this.sheetPack =
      config.sheetPack ??
      this.sheetOverrides[this.monster.id] ??
      getMonsterSheetPack(this.monster.id);

    tts.setEnabled(this.autoPronounce);
    sfx.preload();

    // Build battle word queue
    const sourceWords = (config.words && config.words.length > 0 ? config.words : config.unit.words).map(
      (w) => ({ ...w })
    );
    const shouldShuffle = config.shuffle ?? true;
    const limit = config.wordCount >= 999 ? sourceWords.length : Math.min(config.wordCount, sourceWords.length);

    let selected: VocabWord[];
    if (config.mode === "mistakes") {
      const pool = shouldShuffle ? shuffleInPlace(sourceWords) : sourceWords;
      selected = pool.slice(0, Math.max(1, limit));
    } else if (config.priorityWrongWords && config.priorityWrongWords.size > 0) {
      const bad: VocabWord[] = [];
      const rest: VocabWord[] = [];
      for (const w of sourceWords) {
        if (config.priorityWrongWords.has(normalizeWordKey(w.en))) bad.push(w);
        else rest.push(w);
      }
      if (shouldShuffle) {
        shuffleInPlace(bad);
        shuffleInPlace(rest);
      }
      const maxBad = Math.ceil(limit / 2);
      const mixed = [...bad.slice(0, maxBad), ...rest, ...bad.slice(maxBad)].slice(0, limit);
      selected = shouldShuffle ? shuffleInPlace(mixed) : mixed;
    } else {
      const pool = shouldShuffle ? shuffleInPlace(sourceWords) : sourceWords;
      selected = pool.slice(0, limit);
    }

    this.queue = selected;
    this.initialWordCount = selected.length;
    this.wordIndex = 0;
    this.monsterMaxHp = Math.max(1, selected.length);
    this.monsterHp = this.monsterMaxHp;
    this.displayedMonsterHp = this.monsterMaxHp;
    this.playerMaxHearts = MAX_HEARTS;
    this.playerHearts = MAX_HEARTS;

    this.bossAttackCharge = 0;
    this.warningPlayedForCycle = false;
    this.energy = 0;
    this.freezeRemainingSec = 0;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.feverActive = false;
    this.feverBlend = 0;
    this.cleanClears = 0;

    this.missedWordMap.clear();
    this.masteredWordSet.clear();
    this.retryScheduledKeys.clear();
    this.summary = null;
    this.completedFired = false;

    this.wrongLockSec = 0;
    this.wordAdvanceTimerSec = 0;
    this.pendingDeathVictorySec = 0;
    this.elapsedSec = 0;
    this.lastDrawNowMs = null;
    this.steppedThisFrame = false;

    this.monsterRender = createInitialMonsterRenderState();
    this.forgedVisuals = [];
    this.missiles = [];
    this.shards = [];
    this.sparks = [];
    this.confetti = [];
    this.bursts = [];
    this.rings = [];
    this.bolts = [];
    this.inkDrops = [];
    this.inkSlashes = [];
    this.pops = [];
    this.callout = null;

    this.screenShake = 0;
    this.cameraPunch = 0;
    this.redFlash = 0;
    this.iceFlash = 0;
    this.infernoFlash = 0;
    this.feverFlash = 0;

    if (this.queue.length === 0) {
      this.phase = "victory";
      this.finalizeBattle(true);
      return;
    }

    // Brief intro flash then directly fighting (playable immediately!)
    this.phase = "fighting";
    this.introTimerSec = 0.7;
    this.loadWord(0, false);
    this.triggerCallout(`${this.monster.name} 现身!`, this.monster.arena.accent, 1.15);
    this.statusMessage = this.monster.taunt;
    this.emitHud();
  }

  stop(): void {
    tts.stop();
    this.onHudChange = undefined;
    this.onComplete = undefined;
  }

  setSettings(opts: {
    showLetterSlots?: boolean;
    autoPronounce?: boolean;
    reducedEffects?: boolean;
    muted?: boolean;
  }): void {
    if (typeof opts.showLetterSlots === "boolean") {
      this.showLetterSlots = opts.showLetterSlots;
    }
    if (typeof opts.autoPronounce === "boolean") {
      this.autoPronounce = opts.autoPronounce;
      tts.setEnabled(opts.autoPronounce);
    }
    if (typeof opts.reducedEffects === "boolean") {
      this.reducedEffects = opts.reducedEffects;
    }
    if (typeof opts.muted === "boolean") {
      sfx.setMuted(opts.muted);
      tts.setMuted(opts.muted);
    }
  }

  setMonsterSheetPack(monsterId: MonsterId, pack: MonsterSheetPack): void {
    this.sheetOverrides[monsterId] = pack;
    if (this.monster.id === monsterId) {
      this.sheetPack = pack;
    }
  }

  // -------------------------------------------------------------------------
  // Player Physical Keyboard & Skill Actions
  // -------------------------------------------------------------------------

  typeChar(rawChar: string): boolean {
    if (this.phase !== "fighting" || this.wrongLockSec > 0) return false;
    const ch = rawChar.trim();
    if (!LETTER_REGEX.test(ch)) return false;

    const word = this.getCurrentWord();
    if (!word) return false;

    const target = extractLetters(word.en);
    if (this.typedLetters.length >= target.length) return false;

    const letterIdx = this.typedLetters.length;
    const upper = ch.toUpperCase();
    this.typedLetters += ch.toLowerCase();

    this.forgedVisuals.push({
      letterIndex: letterIdx,
      char: upper,
      bornSec: this.clockSec,
      landed: false,
      fracturedAge: 0,
      isHinted: this.revealedIndices.has(letterIdx),
    });

    sfx.playForge(this.combo, letterIdx);
    const xNorm = this.getSlotXNorm(letterIdx, target.length);
    const accentRgb = hexToRgb(this.monster.arena.accent);
    this.spawnSparks(xNorm, 0.80, this.reducedEffects ? 3 : 6, accentRgb);
    this.spawnInkSplatter(xNorm, 0.80, this.reducedEffects ? 2 : 5, 0.65, accentRgb);
    this.screenShake = Math.max(this.screenShake, 0.16);

    if (this.typedLetters.length < target.length) {
      this.emitHud();
      return true;
    }

    // All letters entered — evaluate spelling!
    if (this.typedLetters === target) {
      this.handleWordForged(word, false);
      return true;
    } else {
      this.handleWrongSpelling(word);
      return false;
    }
  }

  backspace(): void {
    if (this.phase !== "fighting" || this.wrongLockSec > 0) return;
    if (this.typedLetters.length === 0) return;

    const removedIdx = this.typedLetters.length - 1;
    this.typedLetters = this.typedLetters.slice(0, -1);
    const visIdx = this.forgedVisuals.findIndex((v) => v.letterIndex === removedIdx);
    if (visIdx >= 0) {
      const targetLen = Math.max(1, extractLetters(this.getCurrentWord()?.en ?? "").length);
      const xNorm = this.getSlotXNorm(removedIdx, targetLen);
      this.spawnShards(xNorm, 0.78, this.reducedEffects ? 2 : 4, 0.65, this.feverActive);
      this.forgedVisuals.splice(visIdx, 1);
    }
    sfx.playBackspace();
    this.emitHud();
  }

  /** Skill 1 (`1` / `Space`, costs 2 energy): Freeze boss 8s + heal 1 heart. */
  castFreezeShield(): boolean {
    if ((this.phase !== "fighting" && this.phase !== "word_clear") || this.energy < COST_FREEZE) {
      return false;
    }
    this.energy -= COST_FREEZE;
    this.freezeRemainingSec = FREEZE_DURATION_SEC;
    const healed = this.playerHearts < this.playerMaxHearts;
    this.playerHearts = Math.min(this.playerMaxHearts, this.playerHearts + 1);
    this.bossAttackCharge = Math.max(0, this.bossAttackCharge - 0.18);
    this.iceFlash = 0.85;
    this.screenShake = Math.max(this.screenShake, 0.35);

    sfx.playSkillFreeze();
    this.spawnRing(0, 0.52, 0.42, [120, 236, 255]);
    this.spawnSparks(0, 0.46, this.reducedEffects ? 10 : 22, [156, 240, 255]);
    this.spawnInkSplatter(0, 0.48, this.reducedEffects ? 4 : 9, 0.9, [120, 236, 255]);
    this.spawnPop(healed ? "+1 ♥ 冰封 8s" : "冰封 8s!", 0, 0.34, "#e0fbff", "#38bdf8", 1.15);
    this.triggerCallout("冰封破阵!", "#38bdf8", 1.0);
    this.statusMessage = healed ? "冰封破阵：怪兽冻结 8 秒，并恢复 1 颗心" : "冰封破阵：怪兽冻结 8 秒";
    this.emitHud();
    return true;
  }

  /**
   * Skill 2 (`2`, costs 1 energy): Lightning Bolt reveals & forges next letter
   * WITHOUT marking the word wrong or breaking combo.
   * If energy < 1, falls back to free hint (reveals next letter with miss mark).
   */
  castThunderHint(): boolean {
    if (this.phase !== "fighting" || this.wrongLockSec > 0) return false;
    const word = this.getCurrentWord();
    if (!word) return false;
    const target = extractLetters(word.en);
    if (!target) return false;

    const paidSkill = this.energy >= COST_THUNDER;
    if (paidSkill) {
      this.energy -= COST_THUNDER;
      sfx.playSkillThunder();
    } else {
      this.currentWordUsedHint = true;
      this.recordMiss(word);
      this.combo = 0;
      this.setFever(false);
    }

    // Keep matching prefix, trim any mistyped suffix
    let prefix = 0;
    while (prefix < this.typedLetters.length && this.typedLetters[prefix] === target[prefix]) {
      prefix++;
    }
    if (prefix < this.typedLetters.length) {
      this.typedLetters = this.typedLetters.slice(0, prefix);
      this.forgedVisuals = this.forgedVisuals.filter((v) => v.letterIndex < prefix);
    }

    const revealIdx = prefix;
    if (revealIdx >= target.length) return false;
    this.revealedIndices.add(revealIdx);

    const xNorm = this.getSlotXNorm(revealIdx, target.length);
    if (paidSkill) {
      this.bolts.push({
        toXNorm: xNorm,
        toYNorm: 0.80,
        seed: this.clockSec * 19.3 + revealIdx,
        life: 0,
        maxLife: 0.36,
      });
      this.spawnSparks(xNorm, 0.80, this.reducedEffects ? 8 : 16, [255, 232, 92]);
      this.spawnInkSplatter(xNorm, 0.80, this.reducedEffects ? 3 : 7, 0.85, [250, 204, 21]);
      this.spawnPop("雷笔启字", xNorm, 0.67, "#fff7b2", "#facc15", 0.95);
      this.statusMessage = `雷笔启字：揭示字母 "${target[revealIdx].toUpperCase()}"（无损连击）`;
    } else {
      this.statusMessage = `落笔提示：字母 "${target[revealIdx].toUpperCase()}"（该词将加入重考）`;
    }

    // Type the revealed letter through the standard forging flow
    this.typeChar(target[revealIdx]);
    return true;
  }

  /** Alias for `castThunderHint()` (convenient for Hint button). */
  useHint(): boolean {
    return this.castThunderHint();
  }

  /**
   * Skill 3 (`3`, costs 3 energy): 🔥 Inferno Strike!
   * Auto-completes the current word with blazing gold letters and unleashes a
   * supercharged 2x damage meteor volley straight into the Boss!
   */
  castInfernoStrike(): boolean {
    if (this.phase !== "fighting" || this.wrongLockSec > 0 || this.energy < COST_INFERNO) {
      return false;
    }
    const word = this.getCurrentWord();
    if (!word) return false;

    this.energy -= COST_INFERNO;
    const target = extractLetters(word.en);
    this.typedLetters = target;
    this.forgedVisuals = Array.from(target).map((ch, idx) => ({
      letterIndex: idx,
      char: ch.toUpperCase(),
      bornSec: this.clockSec - 0.16,
      landed: true,
      fracturedAge: 0.02,
      isHinted: false,
    }));

    this.infernoFlash = 0.95;
    this.screenShake = 1.0;
    this.cameraPunch = 1.0;
    sfx.playSkillInferno();
    this.triggerCallout("炎墨焚天!", "#ff5722", 1.2);
    this.spawnRing(0, 0.48, 0.56, [255, 118, 42]);
    this.spawnInkSlash(0, 0.45, 0.34, -0.45, [255, 102, 36]);
    this.spawnInkSlash(0, 0.45, 0.3, 0.52, [242, 184, 75]);
    this.spawnBurst(0, 0.45, 0.3, 18, "#ff4d1a", "#fff7d6");
    this.handleWordForged(word, true);
    return true;
  }

  /** `Tab` / Show Answer: enters copy-to-forge mode so kids learn & retype. */
  revealAnswer(): boolean {
    if (this.phase !== "fighting" || this.wrongLockSec > 0) return false;
    const word = this.getCurrentWord();
    if (!word) return false;

    this.copyMode = true;
    this.currentWordUsedHint = true;
    this.typedLetters = "";
    this.forgedVisuals = [];
    this.recordMiss(word);
    this.combo = 0;
    this.setFever(false);
    this.statusMessage = `照着拼一遍强化记忆：${word.en}`;
    tts.speak(word.en, true);
    this.emitHud();
    return true;
  }

  pronounceCurrentWord(): void {
    const word = this.getCurrentWord();
    if (word) {
      tts.speak(word.en, true);
    }
  }

  // -------------------------------------------------------------------------
  // Core Combat Resolution
  // -------------------------------------------------------------------------

  private loadWord(idx: number, announce = true): void {
    this.wordIndex = idx;
    this.typedLetters = "";
    this.copyMode = false;
    this.currentWordUsedHint = false;
    this.currentWordMissed = false;
    this.revealedIndices.clear();
    this.forgedVisuals = [];
    this.bossAttackCharge = 0;
    this.warningPlayedForCycle = false;

    const w = this.queue[idx];
    if (!w) return;

    if (idx >= this.initialWordCount) {
      this.statusMessage = "错词重考：再次破阵！";
    } else if (announce) {
      this.statusMessage = "";
    }

    if (announce) {
      sfx.playNextWord();
    }
    if (this.autoPronounce) {
      tts.speak(w.en, false);
    }
  }

  private recordMiss(word: VocabWord): void {
    this.currentWordMissed = true;
    const key = normalizeWordKey(word.en);
    if (!this.missedWordMap.has(key)) {
      this.missedWordMap.set(key, { ...word });
    }
    // Add one retry copy to the end of the current round if not already scheduled
    if (this.wordIndex < this.initialWordCount && !this.retryScheduledKeys.has(key)) {
      this.retryScheduledKeys.add(key);
      this.queue.push({ ...word });
    }
  }

  private hasRemainingCopyInQueue(word: VocabWord): boolean {
    const key = normalizeWordKey(word.en);
    for (let i = this.wordIndex + 1; i < this.queue.length; i++) {
      if (normalizeWordKey(this.queue[i].en) === key) return true;
    }
    return false;
  }

  private setFever(active: boolean): void {
    if (active && !this.feverActive) {
      this.feverActive = true;
      this.feverFlash = 0.85;
      sfx.playFever();
      this.triggerCallout("狂草燃墨!", "#f2b84b", 1.15);
      this.spawnRing(0, 0.52, 0.5, [242, 184, 75]);
      this.spawnConfetti(0, 0.45, this.reducedEffects ? 12 : 24);
    } else if (!active) {
      this.feverActive = false;
    }
  }

  private handleWordForged(word: VocabWord, isInferno: boolean): void {
    const key = normalizeWordKey(word.en);
    const clean = !this.copyMode && !this.currentWordMissed && !this.currentWordUsedHint && !this.missedWordMap.has(key);
    const isQuickCrit = (clean && this.bossAttackCharge < 0.45) || isInferno;
    const willDamageBoss = isInferno || !this.hasRemainingCopyInQueue(word);
    const damage = !willDamageBoss ? 0 : isInferno ? Math.min(2, this.monsterHp) : 1;

    if (clean) {
      this.cleanClears++;
      this.masteredWordSet.add(key);
      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      if (!isInferno) {
        this.energy = Math.min(MAX_ENERGY, this.energy + 1);
      }
      if (this.combo >= FEVER_COMBO_THRESHOLD) {
        this.setFever(true);
      }
    } else if (isInferno) {
      if (!this.currentWordMissed && !this.copyMode) {
        this.cleanClears++;
        this.masteredWordSet.add(key);
      }
      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    }

    const letterCount = Math.max(1, extractLetters(word.en).length);
    const basePts = clean ? 100 + this.combo * 20 + letterCount * 5 : 30;
    const critBonus = isQuickCrit ? 50 : 0;
    const infernoBonus = isInferno ? 120 : 0;
    const gained = basePts + critBonus + infernoBonus;
    this.score += gained;

    this.phase = "word_clear";
    this.statusMessage = isInferno
      ? `炎墨焚天！重创 ${this.monster.name}（-${damage} HP）`
      : isQuickCrit
        ? `墨韵暴击！+${gained}`
        : clean
          ? `一笔破敌！+${gained}`
          : `临摹破阵！+${gained}`;

    // Pronounce right after forging cleanly to reinforce audio-spelling link
    if (this.autoPronounce) {
      tts.speak(word.en, false);
    }

    // Launch forged 3D letters as arcing missiles into the Boss!
    const visuals = this.forgedVisuals.slice();
    this.forgedVisuals = [];
    sfx.playShatterLaunch(visuals.length);

    if (visuals.length === 0) {
      this.applyBossDamage(damage, isQuickCrit, isInferno);
    } else {
      const stagger = isInferno ? 0.032 : 0.045;
      visuals.forEach((v, idx) => {
        const fromX = this.getSlotXNorm(v.letterIndex, letterCount);
        const isLast = idx === visuals.length - 1;
        this.missiles.push({
          char: v.char,
          fromXNorm: fromX,
          fromYNorm: 0.81,
          toXNorm: (hash(idx * 3.7 + this.clockSec) - 0.5) * 0.14,
          toYNorm: 0.45 + (hash(idx * 5.1 + this.clockSec) - 0.5) * 0.1,
          fontPx: this.lastLetterFontPx,
          delaySec: idx * stagger,
          elapsedSec: 0,
          durationSec: isInferno ? 0.22 : 0.26,
          gold: this.feverActive || isInferno,
          inferno: isInferno,
          damageOnEnd: isLast ? damage : 0,
          isCrit: isQuickCrit,
          isLast,
          launched: false,
        });
      });
    }

    this.spawnPop(`+${gained}`, (Math.random() - 0.5) * 0.18, 0.34, "#fff2c2", "#ff8a2a", isQuickCrit ? 1.25 : 1.0);
    if (!isInferno) {
      if (isQuickCrit) {
        this.triggerCallout("墨韵暴击!", "#f2b84b", 1.08);
      } else if (this.combo >= 8) {
        this.triggerCallout(`泼墨无双 x${this.combo}!`, "#e53924", 1.05);
      } else if (clean) {
        this.triggerCallout("一笔破敌!", this.monster.arena.accent, 0.96);
      }
    }

    // Schedule advance to next word after missiles hit
    const totalFlight = visuals.length * (isInferno ? 0.032 : 0.045) + 0.42;
    this.wordAdvanceTimerSec = totalFlight;
    this.emitHud();
  }

  private handleWrongSpelling(word: VocabWord): void {
    this.recordMiss(word);
    this.combo = 0;
    this.setFever(false);
    this.bossAttackCharge = Math.min(0.96, this.bossAttackCharge + 0.3);
    this.redFlash = 0.85;
    this.screenShake = Math.max(this.screenShake, 0.62);
    this.wrongLockSec = 0.48;
    this.statusMessage = "墨迹有误，请重新落笔（按 2 启字或 Tab 看答案）";

    // Shatter the mistyped letters into dark shards
    const targetLen = Math.max(1, extractLetters(word.en).length);
    for (const v of this.forgedVisuals) {
      const xNorm = this.getSlotXNorm(v.letterIndex, targetLen);
      this.spawnShards(xNorm, 0.79, this.reducedEffects ? 2 : 4, 0.9, false);
    }
    this.forgedVisuals = [];

    // Boss warning lunge on mistake
    this.setMonsterState("attack");
    this.monsterRender.lungeProgress = 0.001;
    sfx.playWrong();
    this.emitHud();
  }

  private applyBossDamage(damage: number, isCrit: boolean, isInferno: boolean): void {
    if (damage > 0) {
      this.monsterHp = Math.max(0, this.monsterHp - damage);
    }
    this.monsterRender.rage = this.isBossInRage();
    this.monsterRender.hitFlash = 1.0;
    this.monsterRender.recoilX = (Math.random() > 0.5 ? 1 : -1) * (isInferno ? 22 : 14);
    this.monsterRender.recoilY = -(isInferno ? 14 : 8);
    this.screenShake = Math.max(this.screenShake, isInferno ? 1.0 : isCrit ? 0.72 : 0.52);
    this.cameraPunch = Math.max(this.cameraPunch, isInferno ? 1.0 : isCrit ? 0.65 : 0.35);

    this.spawnBurst(
      0,
      0.45,
      isInferno ? 0.32 : isCrit ? 0.24 : 0.18,
      isInferno ? 18 : 14,
      isInferno ? "#ff4814" : this.monster.arena.accent,
      "#fff7e2"
    );
    this.spawnRing(0, 0.54, isInferno ? 0.48 : 0.34, hexToRgb(this.monster.arena.rimGlow));
    this.spawnInkSlash(
      0,
      0.45,
      isInferno ? 0.36 : isCrit ? 0.28 : 0.23,
      (Math.random() > 0.5 ? 1 : -1) * (0.35 + Math.random() * 0.35),
      isInferno ? [255, 112, 42] : isCrit ? [242, 184, 75] : hexToRgb(this.monster.arena.rimGlow)
    );
    this.spawnInkSplatter(
      0,
      0.46,
      this.reducedEffects ? 6 : isInferno ? 18 : 12,
      isInferno ? 1.55 : 1.1,
      isInferno ? [255, 140, 48] : hexToRgb(this.monster.arena.rimGlow)
    );
    this.spawnShards(0, 0.46, this.reducedEffects ? 6 : 14, isInferno ? 1.55 : 1.15, this.feverActive || isInferno);
    this.spawnSparks(0, 0.46, this.reducedEffects ? 10 : 22, isInferno ? [255, 198, 72] : hexToRgb(this.monster.arena.particleColor));
    sfx.playBossHit(this.combo, isCrit);

    if (damage > 0) {
      this.spawnPop(
        `-${damage} HP`,
        (Math.random() - 0.5) * 0.12,
        0.38,
        isInferno ? "#ffe88a" : "#ffd0c2",
        isInferno ? "#ff4d1a" : "#e11d48",
        isInferno ? 1.35 : 1.05
      );
    } else {
      this.spawnPop("重考蓄势!", (Math.random() - 0.5) * 0.12, 0.38, "#fef08a", "#f59e0b", 0.92);
    }

    if (this.monsterHp <= 0) {
      this.triggerBossDeath();
    } else {
      this.setMonsterState("hit");
    }
    this.emitHud();
  }

  private triggerBossAttackOnPlayer(): void {
    this.bossAttackCharge = 0;
    this.warningPlayedForCycle = false;
    this.playerHearts = Math.max(0, this.playerHearts - 1);
    this.combo = 0;
    this.setFever(false);
    this.redFlash = 1.0;
    this.screenShake = 0.92;
    this.setMonsterState("attack");
    this.monsterRender.lungeProgress = 0.001;
    sfx.playBossAttack();
    this.spawnPop("-1 ♥", 0, 0.62, "#ffd0d0", "#ef4444", 1.25);
    this.triggerCallout(`${this.monster.name} 破防!`, "#c82822", 1.02);
    this.statusMessage = `受到 ${this.monster.name} 反击，失去 1 颗心`;

    if (this.playerHearts <= 0) {
      this.finalizeBattle(false);
      return;
    }
    this.emitHud();
  }

  private triggerBossDeath(): void {
    this.setMonsterState("death");
    this.monsterRender.deathProgress = 0.001;
    this.wordAdvanceTimerSec = 0;
    this.pendingDeathVictorySec = 2.0;
    this.screenShake = 1.0;
    this.cameraPunch = 1.0;
    sfx.playVictory();
    this.triggerCallout("妖兽伏诛!", "#f2b84b", 1.35);
    this.statusMessage = `讨伐告捷 · 降伏 ${this.monster.name}：${this.monster.defeatLine}`;
    this.spawnInkSlash(0, 0.45, 0.42, -0.5, [242, 184, 75]);
    this.spawnInkSplatter(0, 0.46, this.reducedEffects ? 12 : 26, 1.75, [200, 40, 34]);
    this.spawnBurst(0, 0.45, 0.38, 20, "#ffaa22", "#ffffff");
    this.spawnShards(0, 0.46, this.reducedEffects ? 16 : 36, 1.75, true);
    this.spawnConfetti(0, 0.36, this.reducedEffects ? 20 : 48);
    this.emitHud();
  }

  private finalizeBattle(victory: boolean): void {
    if (this.completedFired) return;
    this.completedFired = true;
    this.phase = victory ? "victory" : "defeat";
    if (!victory) {
      sfx.playDefeat();
      this.statusMessage = `被 ${this.monster.name} 击退，重整笔墨再战！`;
    }

    const denominator = victory
      ? Math.max(1, Math.min(this.initialWordCount, this.cleanClears + this.missedWordMap.size))
      : Math.max(1, this.initialWordCount);
    const accuracy = Math.round(clamp((this.cleanClears / denominator) * 100, 0, 100));
    const stars: 0 | 1 | 2 | 3 = !victory
      ? 0
      : accuracy === 100 && this.playerHearts >= this.playerMaxHearts - 1
        ? 3
        : accuracy >= 80
          ? 2
          : 1;
    const xpEarned = victory
      ? 40 + this.cleanClears * 12 + stars * 25 + this.maxCombo * 4
      : Math.max(10, this.cleanClears * 8);
    const coinsEarned = victory ? 15 + stars * 15 + Math.floor(this.score / 120) : Math.max(3, this.cleanClears * 2);

    this.summary = {
      victory,
      mode: this.mode,
      bookId: this.bookId,
      unitId: this.unitId,
      monsterId: this.monster.id,
      stars,
      score: this.score,
      xpEarned,
      coinsEarned,
      accuracy,
      durationSec: Math.max(1, Math.round(this.elapsedSec)),
      maxCombo: this.maxCombo,
      cleanCount: this.cleanClears,
      totalWords: this.initialWordCount,
      missedWords: Array.from(this.missedWordMap.values()),
      masteredWords: Array.from(this.masteredWordSet),
    };

    this.emitHud();
    this.onComplete?.(this.summary);
  }

  private setMonsterState(next: MonsterAnimState): void {
    if (this.monsterRender.state === "death" && next !== "death") return;
    if (this.monsterRender.state === next) {
      this.monsterRender.stateTimeSec = 0;
      return;
    }
    this.monsterRender.prevState = this.monsterRender.state;
    this.monsterRender.prevStateTimeSec = this.monsterRender.stateTimeSec;
    this.monsterRender.state = next;
    this.monsterRender.stateTimeSec = 0;
    this.monsterRender.crossfadeSec = 0;
  }

  private isBossInRage(): boolean {
    if (this.monsterHp <= 0) return false;
    return this.monsterHp <= 3 || this.monsterHp / Math.max(1, this.monsterMaxHp) <= 0.3;
  }

  // -------------------------------------------------------------------------
  // Simulation Step (called by RAF loop or directly in headless tests)
  // -------------------------------------------------------------------------

  step(dtRaw: number): boolean {
    const dt = clamp(Number.isFinite(dtRaw) ? dtRaw : 1 / 60, 0.001, 0.05);
    this.steppedThisFrame = true;
    this.clockSec += dt;

    let hudDirty = false;

    if (this.phase === "fighting" || this.phase === "word_clear") {
      this.elapsedSec += dt;
      const wholeSec = Math.floor(this.elapsedSec);
      if (wholeSec !== this.lastHudBroadcastSec) {
        this.lastHudBroadcastSec = wholeSec;
        hudDirty = true;
      }
    }

    if (this.introTimerSec > 0) {
      this.introTimerSec = Math.max(0, this.introTimerSec - dt);
    }

    // Smooth monster HP bar interpolation
    this.displayedMonsterHp += (this.monsterHp - this.displayedMonsterHp) * Math.min(1, dt * 8);

    // Fever smooth blend
    const targetFever = this.feverActive && this.phase !== "defeat" ? 1 : 0;
    this.feverBlend += (targetFever - this.feverBlend) * Math.min(1, dt * 6);

    // Wrong spelling shake-clear lock
    if (this.wrongLockSec > 0) {
      this.wrongLockSec = Math.max(0, this.wrongLockSec - dt);
      if (this.wrongLockSec === 0) {
        this.typedLetters = "";
        this.forgedVisuals = [];
        hudDirty = true;
      }
    }

    // Frost Shield freeze countdown
    if (this.freezeRemainingSec > 0 && (this.phase === "fighting" || this.phase === "word_clear")) {
      this.freezeRemainingSec = Math.max(0, this.freezeRemainingSec - dt);
      const freezeBucket = Math.ceil(this.freezeRemainingSec * 4);
      if (freezeBucket !== this.lastHudBroadcastFreeze) {
        this.lastHudBroadcastFreeze = freezeBucket;
        hudDirty = true;
      }
    }

    // Boss attack charge bar progression during active dictation
    if (this.phase === "fighting" && this.wrongLockSec <= 0 && this.freezeRemainingSec <= 0) {
      const word = this.getCurrentWord();
      const lettersLen = word ? Math.max(2, extractLetters(word.en).length) : 5;
      const speedMul = this.mode === "challenge" ? 0.8 : 1.0;
      const rageMul = this.isBossInRage() ? 0.88 : 1.0;
      const fillSeconds = (11.5 + lettersLen * 1.65) * speedMul * rageMul;
      this.bossAttackCharge = Math.min(1, this.bossAttackCharge + dt / fillSeconds);

      if (this.bossAttackCharge >= 0.78 && !this.warningPlayedForCycle) {
        this.warningPlayedForCycle = true;
        sfx.playBossWarning();
      }

      const chargeBucket = Math.floor(this.bossAttackCharge * 50);
      if (chargeBucket !== this.lastHudBroadcastCharge) {
        this.lastHudBroadcastCharge = chargeBucket;
        hudDirty = true;
      }

      if (this.bossAttackCharge >= 1) {
        this.triggerBossAttackOnPlayer();
        hudDirty = true;
      }
    }

    // Pending Boss death -> Victory summary transition
    if (this.pendingDeathVictorySec > 0) {
      this.pendingDeathVictorySec = Math.max(0, this.pendingDeathVictorySec - dt);
      if (this.pendingDeathVictorySec === 0 && !this.completedFired) {
        this.finalizeBattle(true);
        hudDirty = true;
      }
    }

    // Pending word clear -> Next word transition
    if (this.wordAdvanceTimerSec > 0) {
      this.wordAdvanceTimerSec = Math.max(0, this.wordAdvanceTimerSec - dt);
      if (this.wordAdvanceTimerSec === 0 && this.phase === "word_clear" && this.pendingDeathVictorySec <= 0) {
        if (this.monsterHp <= 0) {
          this.triggerBossDeath();
        } else if (this.wordIndex + 1 < this.queue.length) {
          this.phase = "fighting";
          this.loadWord(this.wordIndex + 1, true);
          hudDirty = true;
        } else {
          this.triggerBossDeath();
        }
      }
    }

    // Update MonsterRenderState
    const mr = this.monsterRender;
    mr.stateTimeSec += dt;
    mr.prevStateTimeSec += dt;
    mr.crossfadeSec = Math.min(1, mr.crossfadeSec + dt);
    mr.rage = this.isBossInRage();
    mr.frozen = this.freezeRemainingSec > 0;
    mr.freezeRatio = clamp(this.freezeRemainingSec / FREEZE_DURATION_SEC, 0, 1);
    mr.chargeRatio = this.bossAttackCharge;

    if (mr.lungeProgress > 0) {
      mr.lungeProgress += dt / 0.52;
      if (mr.lungeProgress >= 1) mr.lungeProgress = 0;
    }
    if (mr.hitFlash > 0) mr.hitFlash = Math.max(0, mr.hitFlash - dt * 3.8);
    mr.recoilX *= Math.pow(0.001, dt);
    mr.recoilY *= Math.pow(0.001, dt);

    if (mr.state === "death") {
      mr.deathProgress = clamp(mr.deathProgress + dt / 1.9, 0, 1);
    } else if (mr.state === "hit" && mr.stateTimeSec >= 0.88) {
      this.setMonsterState("idle");
    } else if (mr.state === "attack" && mr.stateTimeSec >= 1.25) {
      this.setMonsterState("idle");
    }

    // Update Forged Letter drop/settle visuals
    for (const v of this.forgedVisuals) {
      const age = this.clockSec - v.bornSec;
      if (age >= 0.14 && !v.landed) {
        v.landed = true;
        const targetLen = Math.max(1, extractLetters(this.getCurrentWord()?.en ?? "").length);
        const xNorm = this.getSlotXNorm(v.letterIndex, targetLen);
        this.spawnShards(xNorm, 0.82, this.reducedEffects ? 2 : 3, 0.52, this.feverActive);
      }
      if (v.landed) {
        v.fracturedAge += dt;
      }
    }

    // Update Flying Letter Missiles
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      if (m.delaySec > 0) {
        m.delaySec -= dt;
        continue;
      }
      if (!m.launched) {
        m.launched = true;
        this.spawnSparks(m.fromXNorm, m.fromYNorm, this.reducedEffects ? 2 : 4, m.gold ? [255, 210, 74] : [255, 130, 62]);
      }
      m.elapsedSec += dt;
      if (m.elapsedSec >= m.durationSec) {
        this.missiles.splice(i, 1);
        if (m.isLast) {
          this.applyBossDamage(m.damageOnEnd, m.isCrit, m.inferno);
        } else {
          // Intermediate missile hit
          this.monsterRender.hitFlash = Math.max(this.monsterRender.hitFlash, 0.55);
          this.monsterRender.recoilX = (Math.random() - 0.5) * 10;
          this.screenShake = Math.max(this.screenShake, 0.25);
          this.spawnShards(m.toXNorm, m.toYNorm, this.reducedEffects ? 2 : 4, 0.85, m.gold);
          this.spawnSparks(m.toXNorm, m.toYNorm, this.reducedEffects ? 3 : 6, m.gold ? [255, 210, 74] : hexToRgb(this.monster.arena.particleColor));
        }
      }
    }

    // Decay screen fx
    this.screenShake = Math.max(0, this.screenShake - dt * 3.8);
    this.cameraPunch = Math.max(0, this.cameraPunch - dt * 4.5);
    this.redFlash = Math.max(0, this.redFlash - dt * 2.8);
    this.iceFlash = Math.max(0, this.iceFlash - dt * 2.2);
    this.infernoFlash = Math.max(0, this.infernoFlash - dt * 2.4);
    this.feverFlash = Math.max(0, this.feverFlash - dt * 2.1);

    // Step ambient elemental particles
    this.ambient.step(dt, this.monster.arena.particleStyle, this.feverBlend, this.freezeRemainingSec > 0);

    // Step debris shards
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.shards.splice(i, 1);
        continue;
      }
      if (!s.settled) {
        s.vy += 1.65 * dt;
        s.xNorm += s.vx * dt;
        s.yNorm += s.vy * dt;
        s.angle += s.vAngle * dt;
        if (s.yNorm >= 0.88) {
          s.yNorm = 0.88;
          if (Math.abs(s.vy) > 0.18) {
            s.vy *= -0.35;
            s.vx *= 0.65;
            s.vAngle *= 0.6;
          } else {
            s.settled = true;
            s.vx = 0;
            s.vy = 0;
            s.vAngle = 0;
          }
        }
      }
    }

    // Step sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.sparks.splice(i, 1);
        continue;
      }
      sp.vy += 0.9 * dt;
      sp.xNorm += sp.vx * dt;
      sp.yNorm += sp.vy * dt;
    }

    // Step confetti
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const cf = this.confetti[i];
      cf.life += dt;
      if (cf.life >= cf.maxLife) {
        this.confetti.splice(i, 1);
        continue;
      }
      cf.vy += 0.55 * dt;
      cf.xNorm += cf.vx * dt;
      cf.yNorm += cf.vy * dt;
      cf.angle += cf.vAngle * dt;
    }

    // Step starbursts, rings, lightning bolts, ink drops, ink slashes, pops, callout
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      this.bursts[i].life += dt;
      if (this.bursts[i].life >= this.bursts[i].maxLife) this.bursts.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].life += dt;
      if (this.rings[i].life >= this.rings[i].maxLife) this.rings.splice(i, 1);
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      this.bolts[i].life += dt;
      if (this.bolts[i].life >= this.bolts[i].maxLife) this.bolts.splice(i, 1);
    }
    for (let i = this.inkDrops.length - 1; i >= 0; i--) {
      const d = this.inkDrops[i];
      d.life += dt;
      if (d.life >= d.maxLife) {
        this.inkDrops.splice(i, 1);
        continue;
      }
      d.vy += 1.05 * dt;
      d.vx *= Math.pow(0.18, dt);
      d.xNorm += d.vx * dt;
      d.yNorm += d.vy * dt;
    }
    for (let i = this.inkSlashes.length - 1; i >= 0; i--) {
      this.inkSlashes[i].life += dt;
      if (this.inkSlashes[i].life >= this.inkSlashes[i].maxLife) this.inkSlashes.splice(i, 1);
    }
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      p.life += dt;
      p.yNorm += p.vy * dt;
      if (p.life >= p.maxLife) this.pops.splice(i, 1);
    }
    if (this.callout) {
      this.callout.life += dt;
      if (this.callout.life >= this.callout.maxLife) {
        this.callout = null;
        hudDirty = true;
      }
    }

    if (hudDirty) {
      this.emitHud();
    }
    return hudDirty;
  }

  // -------------------------------------------------------------------------
  // Canvas 2D Master Render (`draw(cx, width, height, nowMs?)`)
  // -------------------------------------------------------------------------

  draw(cx: CanvasRenderingContext2D, width: number, height: number, nowMs?: number): void {
    if (width <= 0 || height <= 0) return;

    // Auto-step if caller drives purely via `draw(..., nowMs)` without calling `step(dt)`
    if (!this.steppedThisFrame && typeof nowMs === "number" && Number.isFinite(nowMs)) {
      const dt = this.lastDrawNowMs !== null ? (nowMs - this.lastDrawNowMs) / 1000 : 1 / 60;
      this.lastDrawNowMs = nowMs;
      this.step(dt);
    } else if (typeof nowMs === "number" && Number.isFinite(nowMs)) {
      this.lastDrawNowMs = nowMs;
    }
    this.steppedThisFrame = false;

    const uiScale = clamp(Math.min(width / 1220, height / 760), 0.72, 1.75);
    const centerX = width * 0.5;
    const frozen = this.freezeRemainingSec > 0;
    const rage = this.monsterRender.rage;

    // 1. Arena elemental backdrop
    renderArenaBackdrop(cx, width, height, this.monster, this.feverBlend, frozen, rage, this.clockSec, this.reducedEffects);

    // 2. Ambient elemental particles (behind monster & letters)
    this.ambient.draw(cx, width, height, this.monster, this.feverBlend, frozen, this.reducedEffects);

    // 3. Camera punch + screen shake wrapper
    cx.save();
    if (this.cameraPunch > 0.004) {
      const z = 1 + 0.028 * this.cameraPunch * this.cameraPunch;
      cx.translate(centerX, height * 0.48);
      cx.scale(z, z);
      cx.translate(-centerX, -height * 0.48);
    }
    if (this.screenShake > 0.004) {
      const mag = this.screenShake * 11 * uiScale;
      const sx = (hash(this.clockSec * 93.1 + 1.1) - 0.5) * 2 * mag;
      const sy = (hash(this.clockSec * 61.7 + 4.3) - 0.5) * 2 * mag;
      cx.translate(sx, sy);
    }

    // 4. Floor shockwave rings
    this.drawRings(cx, width, height, uiScale);

    // 5. Centered Boss Monster (4-state sprite sheet or procedural fallback)
    const monsterBaseY = height * 0.65;
    const monsterSize = Math.min(height * 0.43, width * 0.37);
    renderMonster(cx, centerX, monsterBaseY, monsterSize, this.monster, this.sheetPack, this.monsterRender, this.clockSec);

    // 6. Calligraphic ink slashes & starbursts over Boss
    this.drawInkSlashes(cx, width, height, uiScale);
    this.drawBursts(cx, width, height);

    // 7. Forged 3D Letter Slots on Elemental Rune Anvils (Lower Arena — ZERO virtual keyboard!)
    if (this.phase === "fighting" || this.phase === "word_clear") {
      this.drawForgedLetterStage(cx, width, height, uiScale);
    }

    // 8. Flying 3D Letter Missiles arcing into the Boss
    this.drawMissiles(cx, width, height);

    // 9. Sumi-Ink Splatters, 3D Debris Chunks, Sparks, Confetti, Lightning Bolts
    this.drawInkSplatters(cx, width, height, uiScale);
    this.drawDebrisShards(cx, width, height, uiScale);
    this.drawSparks(cx, width, height, uiScale);
    this.drawConfetti(cx, width, height, uiScale);
    this.drawLightningBolts(cx, width, height, uiScale);

    // 10. Floating damage/score pops & comic callout banner
    this.drawFloatingPops(cx, width, height, uiScale);
    this.drawBannerCallout(cx, width, height, uiScale);

    cx.restore();

    // 11. Screen-space feedback flashes (Fever, Freeze, Inferno, Wrong/Damage)
    this.drawScreenFlashes(cx, width, height);
  }

  // -------------------------------------------------------------------------
  // Forged 3D Letter Rune Anvil Stage
  // -------------------------------------------------------------------------

  private buildWordSlots(word: VocabWord): LayoutSlot[] {
    const showAll = this.showLetterSlots || this.copyMode || this.phase === "word_clear";
    const typedCount = this.typedLetters.length;
    const slots: LayoutSlot[] = [];
    let letterIdx = 0;

    for (const ch of word.en) {
      if (LETTER_REGEX.test(ch)) {
        if (showAll || letterIdx < typedCount || this.revealedIndices.has(letterIdx)) {
          slots.push({ kind: "letter", char: ch.toUpperCase(), letterIndex: letterIdx, weight: 1 });
        }
        letterIdx++;
      } else if (SEP_REGEX.test(ch) || ch.trim().length > 0) {
        if (showAll || letterIdx < typedCount) {
          slots.push({ kind: "sep", char: ch === " " ? "" : ch, letterIndex: -1, weight: ch === " " ? 0.48 : 0.42 });
        }
      }
    }

    // When `showLetterSlots` is false and nothing is typed yet, show one glowing active anvil cursor
    if (slots.length === 0) {
      slots.push({ kind: "letter", char: "", letterIndex: 0, weight: 1 });
    }
    return slots;
  }

  private drawForgedLetterStage(
    cx: CanvasRenderingContext2D,
    width: number,
    height: number,
    uiScale: number
  ): void {
    const word = this.getCurrentWord();
    if (!word) return;

    const slots = this.buildWordSlots(word);
    const totalWeight = Math.max(1, slots.reduce((sum, s) => sum + s.weight, 0));
    const maxStageW = width * 0.84;

    let fontPx = Math.min(116 * uiScale, height * 0.148, width * 0.1);
    const estStep = fontPx * 0.78;
    if (totalWeight * estStep > maxStageW) {
      fontPx = Math.max(36 * uiScale, (maxStageW / totalWeight) / 0.78);
    }
    this.lastLetterFontPx = fontPx;

    const step = fontPx * 0.78;
    const totalW = totalWeight * step;
    const baselineY = height * 0.822;
    const centerX = width * 0.5;
    const accentRgb = hexToRgb(this.monster.arena.accent);
    const rimRgb = hexToRgb(this.monster.arena.rimGlow);
    const activeIdx = this.typedLetters.length;
    const wrongShake = this.wrongLockSec > 0 ? Math.sin(this.clockSec * 75) * 10 * uiScale : 0;

    // Soft forge hearth glow beneath the rune anvils
    cx.save();
    const glowR = Math.min(width * 0.44, totalW * 0.68 + fontPx);
    const hg = cx.createRadialGradient(centerX, baselineY + fontPx * 0.08, 10, centerX, baselineY + fontPx * 0.08, glowR);
    hg.addColorStop(0, rgba(this.feverActive ? [255, 178, 56] : rimRgb, 0.24));
    hg.addColorStop(1, "rgba(0,0,0,0)");
    cx.fillStyle = hg;
    cx.beginPath();
    cx.ellipse(centerX, baselineY + fontPx * 0.08, glowR, fontPx * 0.42, 0, 0, TAU);
    cx.fill();
    cx.restore();

    let cursorX = centerX - totalW * 0.5 + wrongShake;
    const slotPositions: number[] = [];

    for (const sl of slots) {
      const slotW = sl.weight * step;
      const lx = cursorX + slotW * 0.5;
      cursorX += slotW;

      if (sl.kind === "sep") {
        if (sl.char) {
          cx.save();
          cx.font = `900 ${Math.round(fontPx * 0.62)}px "SF Pro Display", "Segoe UI", "Helvetica Neue", "Arial Black", sans-serif`;
          cx.textAlign = "center";
          cx.textBaseline = "alphabetic";
          cx.fillStyle = "rgba(255, 240, 224, 0.55)";
          cx.fillText(sl.char, lx, baselineY - fontPx * 0.1);
          cx.restore();
        }
        continue;
      }

      slotPositions[sl.letterIndex] = (lx - centerX) / width;

      const vis = this.forgedVisuals.find((v) => v.letterIndex === sl.letterIndex);
      const isCurrent = sl.letterIndex === activeIdx && this.phase === "fighting";
      const isFilled = Boolean(vis);

      // 1. Refined carved ink-stone brush plinth underneath each letter slot
      const pedW = Math.min(slotW * 0.82, fontPx * 0.66);
      const pedY = baselineY + fontPx * 0.105;
      const pedH = Math.max(3.5, fontPx * 0.052);
      cx.save();

      // Subtle sumi-ink grounded underside shadow
      cx.fillStyle = "rgba(10, 8, 8, 0.62)";
      cx.beginPath();
      cx.roundRect(lx - pedW * 0.5, pedY + pedH * 0.45, pedW, pedH * 1.15, 2);
      cx.fill();

      // Restrained obsidian-parchment plinth bar
      cx.beginPath();
      cx.roundRect(lx - pedW * 0.49, pedY, pedW * 0.98, pedH, 2);
      if (this.wrongLockSec > 0) {
        cx.fillStyle = "rgba(200, 40, 34, 0.75)";
      } else if (isFilled) {
        cx.fillStyle = this.feverActive
          ? "rgba(244, 188, 82, 0.42)"
          : "rgba(229, 212, 184, 0.24)";
      } else if (isCurrent) {
        cx.fillStyle = "rgba(244, 188, 82, 0.22)";
      } else {
        cx.fillStyle = "rgba(244, 232, 210, 0.14)";
      }
      cx.fill();

      // Filled slots get a delicate kintsugi bronze hairline; active cursor gets a refined antique-gold / vermilion brush line + soft ember glow
      if (isCurrent && this.wrongLockSec <= 0) {
        const pulse = 0.6 + 0.4 * Math.sin(this.clockSec * 6.5);
        const emberR = pedW * 0.78;
        const eg = cx.createRadialGradient(lx, pedY + pedH * 0.5, 2, lx, pedY + pedH * 0.5, emberR);
        eg.addColorStop(0, rgba([244, 188, 82], 0.34 * pulse));
        eg.addColorStop(0.55, rgba([230, 78, 36], 0.16 * pulse));
        eg.addColorStop(1, "rgba(230, 78, 36, 0)");
        cx.fillStyle = eg;
        cx.beginPath();
        cx.ellipse(lx, pedY + pedH * 0.5, emberR, pedH * 3.8, 0, 0, TAU);
        cx.fill();

        const brushG = cx.createLinearGradient(lx - pedW * 0.5, pedY, lx + pedW * 0.5, pedY);
        brushG.addColorStop(0, "rgba(230, 78, 36, 0.25)");
        brushG.addColorStop(0.22, rgba([230, 78, 36], 0.92 * pulse));
        brushG.addColorStop(0.55, rgba([244, 188, 82], 0.98 * pulse));
        brushG.addColorStop(0.84, rgba([230, 78, 36], 0.85 * pulse));
        brushG.addColorStop(1, "rgba(230, 78, 36, 0.2)");
        cx.strokeStyle = brushG;
        cx.lineCap = "round";
        cx.lineWidth = Math.max(2.2, uiScale * 2.6);
        cx.beginPath();
        cx.moveTo(lx - pedW * 0.48, pedY + pedH * 0.3);
        cx.lineTo(lx + pedW * 0.48, pedY + pedH * 0.3);
        cx.stroke();
      } else if (isFilled && this.wrongLockSec <= 0) {
        cx.strokeStyle = this.feverActive
          ? "rgba(255, 232, 166, 0.72)"
          : "rgba(244, 188, 82, 0.48)";
        cx.lineWidth = Math.max(1.1, uiScale * 1.25);
        cx.beginPath();
        cx.moveTo(lx - pedW * 0.44, pedY + 0.5);
        cx.lineTo(lx + pedW * 0.44, pedY + 0.5);
        cx.stroke();
      }
      cx.restore();

      // 2. Copy-mode translucent ghost guide letter
      if (this.copyMode && !isFilled && sl.char) {
        cx.save();
        cx.font = `900 ${Math.round(fontPx * 0.88)}px "SF Pro Display", "Segoe UI", "Helvetica Neue", "Arial Black", sans-serif`;
        cx.textAlign = "center";
        cx.textBaseline = "alphabetic";
        cx.fillStyle = "rgba(255, 245, 228, 0.28)";
        cx.fillText(sl.char, lx, baselineY);
        cx.restore();
      }

      // 3. Forged 3D Baked Letter Sprite dropping & cracking onto its anvil!
      if (vis) {
        const age = Math.max(0, this.clockSec - vis.bornSec);
        const dropT = clamp(age / 0.14, 0, 1);
        const dropY = -(1 - dropT * dropT) * fontPx * 1.15;
        const squash =
          age > 0.14 && age < 0.28
            ? Math.sin(((age - 0.14) / 0.14) * Math.PI) * 0.14
            : 0;
        const feverAmt = this.feverBlend > 0.05 ? this.feverBlend : vis.isHinted ? 0.55 : 0;

        cx.save();
        cx.translate(lx, baselineY + dropY);
        cx.scale(1 + squash, 1 - squash);

        // Fit sprite comfortably inside slot if wide letter (W/M)
        const adv = glyphAdvance(vis.char, fontPx);
        const fit = adv && adv > slotW * 0.96 ? (slotW * 0.96) / adv : 1;
        if (fit < 1) cx.scale(fit, fit);

        const drew =
          vis.landed && vis.fracturedAge > 0.01
            ? drawGlyphFracturedAt(cx, vis.char, fontPx, feverAmt, sl.letterIndex, vis.fracturedAge, 1)
            : drawGlyphIntactAt(cx, vis.char, fontPx, feverAmt, 1);

        if (!drew) {
          cx.font = `900 ${Math.round(fontPx * 0.88)}px "SF Pro Display", "Segoe UI", "Helvetica Neue", "Arial Black", sans-serif`;
          cx.textAlign = "center";
          cx.textBaseline = "alphabetic";
          cx.fillStyle = feverAmt > 0.3 ? "#ffd166" : "#f4f6fb";
          cx.fillText(vis.char, 0, 0);
        }
        cx.restore();
      }
    }

    this.lastSlotXNorms = slotPositions;
  }

  private getSlotXNorm(letterIndex: number, totalLetters: number): number {
    if (
      letterIndex >= 0 &&
      letterIndex < this.lastSlotXNorms.length &&
      Number.isFinite(this.lastSlotXNorms[letterIndex])
    ) {
      return this.lastSlotXNorms[letterIndex];
    }
    if (totalLetters <= 1) return 0;
    const span = Math.min(0.66, totalLetters * 0.068);
    return -span * 0.5 + (letterIndex / (totalLetters - 1)) * span;
  }

  // -------------------------------------------------------------------------
  // VFX Draw Helpers
  // -------------------------------------------------------------------------

  private drawMissiles(cx: CanvasRenderingContext2D, width: number, height: number): void {
    const centerX = width * 0.5;
    for (const m of this.missiles) {
      if (m.delaySec > 0) {
        // Still waiting to launch on anvil
        const x = centerX + m.fromXNorm * width;
        const y = m.fromYNorm * height;
        cx.save();
        cx.translate(x, y);
        drawGlyphIntactAt(cx, m.char, m.fontPx, m.gold ? 1 : 0, 1);
        cx.restore();
        continue;
      }

      const p = clamp(m.elapsedSec / m.durationSec, 0, 1);
      const ease = 1 - Math.pow(1 - p, 2);
      const x = centerX + lerp(m.fromXNorm, m.toXNorm, ease) * width;
      const y = lerp(m.fromYNorm, m.toYNorm, ease) * height - Math.sin(ease * Math.PI) * height * 0.14;
      const scale = lerp(1.0, 0.54, p);
      const rot = p * (m.fromXNorm >= 0 ? -4.2 : 4.2);

      // Calligraphic ink-and-flame motion trail
      const prevEase = Math.max(0, ease - 0.14);
      const px0 = centerX + lerp(m.fromXNorm, m.toXNorm, prevEase) * width;
      const py0 = lerp(m.fromYNorm, m.toYNorm, prevEase) * height - Math.sin(prevEase * Math.PI) * height * 0.14;
      cx.save();
      cx.lineCap = "round";
      cx.strokeStyle = "rgba(18, 14, 20, 0.72)";
      cx.lineWidth = Math.max(4, m.fontPx * 0.24 * scale);
      cx.beginPath();
      cx.moveTo(px0, py0);
      cx.lineTo(x, y);
      cx.stroke();
      cx.globalCompositeOperation = "lighter";
      const trailR = m.fontPx * (m.inferno ? 0.42 : 0.28) * scale;
      const tg = cx.createRadialGradient(x, y, 2, x, y, trailR);
      tg.addColorStop(0, m.inferno ? "rgba(255, 240, 160, 0.85)" : "rgba(255, 190, 96, 0.65)");
      tg.addColorStop(1, "rgba(255, 86, 28, 0)");
      cx.fillStyle = tg;
      cx.beginPath();
      cx.arc(x, y, trailR, 0, TAU);
      cx.fill();
      cx.restore();

      cx.save();
      cx.translate(x, y);
      cx.rotate(rot);
      cx.scale(scale, scale);
      drawGlyphIntactAt(cx, m.char, m.fontPx, m.gold ? 1 : 0, 1);
      cx.restore();
    }
  }

  private drawRings(cx: CanvasRenderingContext2D, width: number, height: number, uiScale: number): void {
    const centerX = width * 0.5;
    for (const r of this.rings) {
      const p = clamp(r.life / r.maxLife, 0, 1);
      const alpha = Math.pow(1 - p, 1.3);
      const rx = (0.04 + r.maxRx * p) * width;
      const ry = rx * 0.34;
      cx.save();
      cx.globalCompositeOperation = "lighter";
      cx.strokeStyle = rgba(r.color, alpha * 0.85);
      cx.lineWidth = Math.max(1.5, (5.5 * (1 - p) + 1) * uiScale);
      cx.beginPath();
      cx.ellipse(centerX + r.xNorm * width, r.yNorm * height, rx, ry, 0, 0, TAU);
      cx.stroke();
      cx.restore();
    }
  }

  private drawBursts(cx: CanvasRenderingContext2D, width: number, height: number): void {
    const centerX = width * 0.5;
    for (const b of this.bursts) {
      const p = clamp(b.life / b.maxLife, 0, 1);
      const alpha = Math.pow(1 - p, 1.4);
      if (alpha <= 0.01) continue;
      const grow = 1 - Math.pow(1 - Math.min(1, p * 2.5), 3);
      const R = b.radius * Math.min(width, height) * (0.55 + 0.65 * grow);
      const x = centerX + b.xNorm * width;
      const y = b.yNorm * height;

      cx.save();
      cx.translate(x, y);
      cx.globalAlpha = alpha;
      cx.globalCompositeOperation = "lighter";

      cx.beginPath();
      for (let i = 0; i < b.spikes * 2; i++) {
        const a = (i / (b.spikes * 2)) * TAU - Math.PI / 2;
        const rad = i % 2 === 0 ? R * (0.88 + ((i * 29) % 7) * 0.03) : R * 0.44;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) cx.moveTo(px, py);
        else cx.lineTo(px, py);
      }
      cx.closePath();
      cx.fillStyle = b.color;
      cx.fill();

      cx.beginPath();
      for (let i = 0; i < b.spikes * 2; i++) {
        const a = (i / (b.spikes * 2)) * TAU - Math.PI / 2 + 0.14;
        const rad = i % 2 === 0 ? R * 0.56 : R * 0.25;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) cx.moveTo(px, py);
        else cx.lineTo(px, py);
      }
      cx.closePath();
      cx.fillStyle = b.innerColor;
      cx.fill();
      cx.restore();
    }
  }

  private drawInkSplatters(cx: CanvasRenderingContext2D, width: number, height: number, uiScale: number): void {
    const centerX = width * 0.5;
    for (const d of this.inkDrops) {
      const p = clamp(d.life / d.maxLife, 0, 1);
      const alpha = Math.max(0, 1 - p * p);
      if (alpha <= 0.02) continue;
      const x = centerX + d.xNorm * width;
      const y = d.yNorm * height;
      const rx = d.radius * d.stretch * uiScale * (1 - p * 0.25);
      const ry = d.radius * uiScale * (1 - p * 0.25);

      cx.save();
      cx.translate(x, y);
      cx.rotate(d.angle);
      cx.globalAlpha = alpha;
      // Luminous elemental rim so black sumi-ink drops stay crisp against dark arenas
      cx.fillStyle = rgba(d.accentRim, 0.58);
      cx.beginPath();
      cx.ellipse(0, 0, rx + 1.6 * uiScale, ry + 1.6 * uiScale, 0, 0, TAU);
      cx.fill();
      // Rich dense sumi-ink core
      cx.fillStyle = "#110e12";
      cx.beginPath();
      cx.ellipse(0, 0, rx, ry, 0, 0, TAU);
      cx.fill();
      cx.restore();
    }
  }

  private drawInkSlashes(cx: CanvasRenderingContext2D, width: number, height: number, uiScale: number): void {
    const centerX = width * 0.5;
    const minSide = Math.min(width, height);
    for (const sl of this.inkSlashes) {
      const p = clamp(sl.life / sl.maxLife, 0, 1);
      const alpha = Math.pow(1 - p, 1.35);
      if (alpha <= 0.02) continue;
      const x = centerX + sl.xNorm * width;
      const y = sl.yNorm * height;
      const R = sl.radius * minSide * (0.78 + 0.34 * p);
      const sweep = Math.PI * (0.68 + 0.2 * p);

      cx.save();
      cx.translate(x, y);
      cx.rotate(sl.angle);
      cx.globalAlpha = alpha;
      cx.lineCap = "round";

      // Wide sumi-ink brush sweep
      cx.strokeStyle = "rgba(15, 12, 16, 0.84)";
      cx.lineWidth = Math.max(8, 22 * uiScale * (1 - p * 0.45));
      cx.beginPath();
      cx.arc(0, 0, R, -sweep * 0.5, sweep * 0.5);
      cx.stroke();

      // Luminous elemental + ivory flying-white edge inside the brush slash
      cx.globalCompositeOperation = "lighter";
      cx.strokeStyle = rgba(sl.accent, 0.88);
      cx.lineWidth = Math.max(3, 9 * uiScale * (1 - p * 0.4));
      cx.beginPath();
      cx.arc(0, 0, R * 0.99, -sweep * 0.46, sweep * 0.46);
      cx.stroke();

      cx.strokeStyle = "rgba(255, 250, 238, 0.92)";
      cx.lineWidth = Math.max(1.4, 3.2 * uiScale * (1 - p * 0.5));
      cx.beginPath();
      cx.arc(0, 0, R * 1.01, -sweep * 0.34, sweep * 0.34);
      cx.stroke();
      cx.restore();
    }
  }

  private drawDebrisShards(cx: CanvasRenderingContext2D, width: number, height: number, uiScale: number): void {
    const centerX = width * 0.5;
    for (const s of this.shards) {
      const p = clamp(s.life / s.maxLife, 0, 1);
      const alpha = s.settled
        ? Math.max(0, 1 - Math.max(0, p - 0.45) * 2)
        : Math.max(0, 1 - Math.max(0, p - 0.72) * 3.5);
      if (alpha <= 0.01) continue;
      const tile = debrisTile(s.variant, s.gold);
      const unitScale = (s.size * 1.45 * uiScale) / Math.max(1, tile.h);
      drawDebris(cx, tile, centerX + s.xNorm * width, s.yNorm * height, unitScale, s.angle, alpha);
    }
  }

  private drawSparks(cx: CanvasRenderingContext2D, width: number, height: number, uiScale: number): void {
    const centerX = width * 0.5;
    cx.save();
    cx.lineCap = "round";
    for (const sp of this.sparks) {
      const p = clamp(sp.life / sp.maxLife, 0, 1);
      const alpha = 1 - p;
      const sx = centerX + sp.xNorm * width;
      const sy = sp.yNorm * height;
      const mag = Math.hypot(sp.vx, sp.vy) || 1;
      const ux = sp.vx / mag;
      const uy = sp.vy / mag;
      const len = sp.length * uiScale * (1 - p * 0.4);

      cx.strokeStyle = rgba(sp.color, alpha * 0.9);
      cx.lineWidth = 3.2 * uiScale;
      cx.beginPath();
      cx.moveTo(sx - ux * len, sy - uy * len);
      cx.lineTo(sx + ux * len * 0.35, sy + uy * len * 0.35);
      cx.stroke();

      cx.strokeStyle = rgba([255, 250, 238], alpha);
      cx.lineWidth = 1.3 * uiScale;
      cx.beginPath();
      cx.moveTo(sx - ux * len * 0.55, sy - uy * len * 0.55);
      cx.lineTo(sx + ux * len * 0.35, sy + uy * len * 0.35);
      cx.stroke();
    }
    cx.restore();
  }

  private drawConfetti(cx: CanvasRenderingContext2D, width: number, height: number, uiScale: number): void {
    const centerX = width * 0.5;
    for (const cf of this.confetti) {
      const p = clamp(cf.life / cf.maxLife, 0, 1);
      const alpha = Math.max(0, 1 - p * p);
      cx.save();
      cx.translate(centerX + cf.xNorm * width, cf.yNorm * height);
      cx.rotate(cf.angle);
      cx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(cf.angle * 1.3 + cf.life * 6)));
      cx.globalAlpha = alpha;
      cx.fillStyle = cf.color;
      cx.fillRect(-cf.w * 0.5 * uiScale, -cf.h * 0.5 * uiScale, cf.w * uiScale, cf.h * uiScale);
      cx.restore();
    }
  }

  private drawLightningBolts(cx: CanvasRenderingContext2D, width: number, height: number, uiScale: number): void {
    const centerX = width * 0.5;
    for (const b of this.bolts) {
      const p = clamp(b.life / b.maxLife, 0, 1);
      const alpha = Math.pow(1 - p, 1.4);
      const tx = centerX + b.toXNorm * width;
      const ty = b.toYNorm * height;
      const segs = 7;

      cx.save();
      cx.globalCompositeOperation = "lighter";
      cx.lineJoin = "round";
      cx.lineCap = "round";

      const buildPath = () => {
        cx.beginPath();
        cx.moveTo(tx + (hash(b.seed) - 0.5) * 40 * uiScale, 0);
        for (let i = 1; i < segs; i++) {
          const frac = i / segs;
          const jx = (hash(b.seed + i * 7.3) - 0.5) * 58 * uiScale;
          cx.lineTo(tx + jx * (1 - frac * 0.5), ty * frac);
        }
        cx.lineTo(tx, ty);
      };

      buildPath();
      cx.strokeStyle = rgba([92, 216, 255], alpha * 0.85);
      cx.lineWidth = 10 * uiScale;
      cx.stroke();

      buildPath();
      cx.strokeStyle = rgba([255, 252, 224], alpha);
      cx.lineWidth = 3.2 * uiScale;
      cx.stroke();
      cx.restore();
    }
  }

  private drawFloatingPops(cx: CanvasRenderingContext2D, width: number, height: number, uiScale: number): void {
    const centerX = width * 0.5;
    for (const pop of this.pops) {
      const p = clamp(pop.life / pop.maxLife, 0, 1);
      const alpha = Math.max(0, 1 - p * p);
      const scale = pop.scale * (p < 0.2 ? 0.72 + (p / 0.2) * 0.36 : 1.08 - (p - 0.2) * 0.1);
      const size = Math.round(32 * uiScale * scale);
      const x = centerX + pop.xNorm * width;
      const y = pop.yNorm * height;

      cx.save();
      cx.translate(x, y);
      cx.globalAlpha = alpha;
      cx.font = `900 ${size}px "SF Pro Display", "PingFang SC", "Hiragino Sans GB", "Segoe UI", "Microsoft YaHei", sans-serif`;
      cx.textAlign = "center";
      cx.textBaseline = "middle";
      cx.lineJoin = "round";
      cx.strokeStyle = "#1c0e0c";
      cx.lineWidth = Math.max(5, size * 0.18);
      cx.strokeText(pop.text, 0, 0);

      const g = cx.createLinearGradient(0, -size * 0.5, 0, size * 0.5);
      g.addColorStop(0, pop.colorTop);
      g.addColorStop(1, pop.colorBot);
      cx.fillStyle = g;
      cx.fillText(pop.text, 0, 0);
      cx.restore();
    }
  }

  private drawBannerCallout(cx: CanvasRenderingContext2D, width: number, height: number, uiScale: number): void {
    const c = this.callout;
    if (!c) return;
    const p = clamp(c.life / c.maxLife, 0, 1);
    const alpha = p > 0.72 ? clamp((1 - p) / 0.28, 0, 1) : 1;
    const z = p < 0.14 ? 2.1 - (p / 0.14) * 1.1 : 1.0 + Math.sin(p * Math.PI) * 0.04;
    const size = Math.round(Math.min(54 * uiScale, width * 0.052));

    cx.save();
    cx.translate(width * 0.24, height * 0.36);
    cx.rotate(c.tilt);
    cx.scale(z, z);
    cx.globalAlpha = alpha;

    // Ink-brush ribbon stroke behind the calligraphic callout
    const bw = size * Math.max(3.6, c.text.length * 0.95);
    const bh = size * 0.92;
    const bg = cx.createLinearGradient(-bw * 0.5, 0, bw * 0.5, 0);
    bg.addColorStop(0, "rgba(18, 14, 16, 0)");
    bg.addColorStop(0.2, "rgba(18, 14, 16, 0.78)");
    bg.addColorStop(0.8, "rgba(18, 14, 16, 0.78)");
    bg.addColorStop(1, "rgba(18, 14, 16, 0)");
    cx.fillStyle = bg;
    cx.beginPath();
    cx.ellipse(0, 0, bw * 0.54, bh * 0.54, 0, 0, TAU);
    cx.fill();

    cx.font = `900 ${size}px "SF Pro Display", "PingFang SC", "Hiragino Sans GB", "Segoe UI", "Microsoft YaHei", sans-serif`;
    cx.textAlign = "center";
    cx.textBaseline = "middle";
    cx.lineJoin = "round";

    cx.strokeStyle = "#161113";
    cx.lineWidth = Math.max(9, size * 0.22);
    cx.strokeText(c.text, 0, 0);

    cx.strokeStyle = "#faf3e8";
    cx.lineWidth = Math.max(3, size * 0.07);
    cx.strokeText(c.text, 0, 0);

    cx.fillStyle = c.accent;
    cx.fillText(c.text, 0, 0);
    cx.restore();
  }

  private drawScreenFlashes(cx: CanvasRenderingContext2D, width: number, height: number): void {
    const centerX = width * 0.5;
    const centerY = height * 0.5;
    const outerR = Math.hypot(width, height) * 0.62;

    if (this.redFlash > 0.01) {
      const g = cx.createRadialGradient(centerX, centerY, Math.min(width, height) * 0.22, centerX, centerY, outerR);
      g.addColorStop(0, "rgba(220, 38, 38, 0)");
      g.addColorStop(1, rgba([220, 38, 38], this.redFlash * 0.48));
      cx.fillStyle = g;
      cx.fillRect(0, 0, width, height);
    }
    if (this.iceFlash > 0.01) {
      const g = cx.createRadialGradient(centerX, centerY, Math.min(width, height) * 0.16, centerX, centerY, outerR);
      g.addColorStop(0, rgba([200, 248, 255], this.iceFlash * 0.22));
      g.addColorStop(1, rgba([56, 189, 248], this.iceFlash * 0.42));
      cx.fillStyle = g;
      cx.fillRect(0, 0, width, height);
    }
    if (this.infernoFlash > 0.01) {
      const g = cx.createRadialGradient(centerX, height * 0.45, 10, centerX, height * 0.45, outerR);
      g.addColorStop(0, rgba([255, 244, 180], this.infernoFlash * 0.42));
      g.addColorStop(0.55, rgba([255, 92, 24], this.infernoFlash * 0.28));
      g.addColorStop(1, "rgba(255, 92, 24, 0)");
      cx.fillStyle = g;
      cx.fillRect(0, 0, width, height);
    }
    if (this.feverFlash > 0.01) {
      cx.fillStyle = rgba([255, 198, 72], this.feverFlash * 0.24);
      cx.fillRect(0, 0, width, height);
    }
  }

  // -------------------------------------------------------------------------
  // VFX Spawners (capped cleanly for low-spec hardware)
  // -------------------------------------------------------------------------

  private spawnShards(xNorm: number, yNorm: number, count: number, power: number, gold: boolean): void {
    const cap = this.reducedEffects ? 34 : 82;
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      this.shards.push({
        xNorm: xNorm + (Math.random() - 0.5) * 0.04,
        yNorm: yNorm + (Math.random() - 0.5) * 0.04,
        vx: (side * (0.08 + Math.random() * 0.36) + (Math.random() - 0.5) * 0.12) * power,
        vy: -(0.18 + Math.random() * 0.52) * power,
        angle: Math.random() * TAU,
        vAngle: (Math.random() - 0.5) * 14,
        size: 11 + Math.random() * 18,
        variant: Math.floor(Math.random() * 12),
        gold,
        life: 0,
        maxLife: 0.9 + Math.random() * 0.5,
        settled: false,
      });
    }
    if (this.shards.length > cap) {
      this.shards.splice(0, this.shards.length - cap);
    }
  }

  private spawnSparks(xNorm: number, yNorm: number, count: number, color: [number, number, number]): void {
    const cap = this.reducedEffects ? 28 : 64;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const spd = 0.28 + Math.random() * 0.64;
      this.sparks.push({
        xNorm,
        yNorm,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 0.14,
        length: 12 + Math.random() * 16,
        color,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.22,
      });
    }
    if (this.sparks.length > cap) {
      this.sparks.splice(0, this.sparks.length - cap);
    }
  }

  private spawnConfetti(xNorm: number, yNorm: number, count: number): void {
    const cap = this.reducedEffects ? 24 : 56;
    const colors = ["#ff5722", "#facc15", "#38bdf8", "#34d399", "#f472b6", "#ffffff"];
    for (let i = 0; i < count; i++) {
      this.confetti.push({
        xNorm: xNorm + (Math.random() - 0.5) * 0.26,
        yNorm: yNorm + (Math.random() - 0.5) * 0.08,
        vx: (Math.random() - 0.5) * 0.55,
        vy: -(0.22 + Math.random() * 0.42),
        angle: Math.random() * TAU,
        vAngle: (Math.random() - 0.5) * 12,
        w: 7 + Math.random() * 6,
        h: 4 + Math.random() * 4,
        color: colors[i % colors.length],
        life: 0,
        maxLife: 0.9 + Math.random() * 0.45,
      });
    }
    if (this.confetti.length > cap) {
      this.confetti.splice(0, this.confetti.length - cap);
    }
  }

  private spawnInkSplatter(
    xNorm: number,
    yNorm: number,
    count: number,
    power: number,
    accentRim: [number, number, number]
  ): void {
    const cap = this.reducedEffects ? 18 : 42;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const spd = (0.14 + Math.random() * 0.42) * power;
      this.inkDrops.push({
        xNorm: xNorm + (Math.random() - 0.5) * 0.03,
        yNorm: yNorm + (Math.random() - 0.5) * 0.03,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 0.1 * power,
        radius: 3.5 + Math.random() * 6.5,
        stretch: 1.15 + Math.random() * 0.85,
        angle: a,
        accentRim,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
      });
    }
    if (this.inkDrops.length > cap) {
      this.inkDrops.splice(0, this.inkDrops.length - cap);
    }
  }

  private spawnInkSlash(
    xNorm: number,
    yNorm: number,
    radius: number,
    angle: number,
    accent: [number, number, number]
  ): void {
    this.inkSlashes.push({ xNorm, yNorm, radius, angle, accent, life: 0, maxLife: 0.34 });
    if (this.inkSlashes.length > 4) this.inkSlashes.shift();
  }

  private spawnBurst(xNorm: number, yNorm: number, radius: number, spikes: number, color: string, innerColor: string): void {
    this.bursts.push({ xNorm, yNorm, radius, spikes, color, innerColor, life: 0, maxLife: 0.46 });
    if (this.bursts.length > 10) this.bursts.shift();
  }

  private spawnRing(xNorm: number, yNorm: number, maxRx: number, color: [number, number, number]): void {
    this.rings.push({ xNorm, yNorm, maxRx, color, life: 0, maxLife: 0.52 });
    if (this.rings.length > 8) this.rings.shift();
  }

  private spawnPop(text: string, xNorm: number, yNorm: number, colorTop: string, colorBot: string, scale = 1): void {
    this.pops.push({ text, xNorm, yNorm, vy: -0.11, colorTop, colorBot, scale, life: 0, maxLife: 0.85 });
    if (this.pops.length > 8) this.pops.shift();
  }

  private triggerCallout(text: string, accent: string, duration = 0.95): void {
    this.callout = {
      text,
      accent,
      tilt: -0.14,
      life: 0,
      maxLife: duration,
    };
  }

  // -------------------------------------------------------------------------
  // Snapshots & Lifecycle
  // -------------------------------------------------------------------------

  private getCurrentWord(): VocabWord | null {
    return this.queue[this.wordIndex] ?? null;
  }

  getSnapshot(): BattleHudSnapshot {
    const word = this.getCurrentWord();
    const targetLetterCount = word ? extractLetters(word.en).length : 0;
    const frozenMs = Math.round(this.freezeRemainingSec * 1000);
    const active = this.phase === "fighting" && this.wrongLockSec <= 0;

    return {
      phase: this.phase,
      mode: this.mode,
      bookId: this.bookId,
      bookName: this.bookName,
      unitId: this.unitId,
      unitCode: this.unitCode,
      unitName: this.unitName,
      monsterId: this.monster.id,
      monsterName: this.monster.name,
      monsterTitle: this.monster.title,
      monsterState: this.monsterRender.state,
      monsterHp: this.monsterHp,
      monsterMaxHp: this.monsterMaxHp,
      monsterRage: this.monsterRender.rage,
      bossAttackCharge: this.bossAttackCharge,
      bossFrozen: this.freezeRemainingSec > 0,
      playerHearts: this.playerHearts,
      playerMaxHearts: this.playerMaxHearts,
      skill: {
        charge: this.energy,
        maxCharge: MAX_ENERGY,
        freezeRemainingSec: this.freezeRemainingSec,
      },
      currentWord: word,
      isRetryWord: this.wordIndex >= this.initialWordCount,
      typedLetters: this.typedLetters,
      copyMode: this.copyMode,
      wordIndex: this.wordIndex,
      queueLength: this.queue.length,
      initialWordCount: this.initialWordCount,
      cleanClears: this.cleanClears,
      score: this.score,
      combo: this.combo,
      maxCombo: this.maxCombo,
      statusMessage: this.statusMessage,
      feverActive: this.feverActive,
      feverBlend: this.feverBlend,
      // Extended HUD convenience fields
      energy: this.energy,
      maxEnergy: MAX_ENERGY,
      frozenMs,
      banner: this.callout?.text ?? "",
      wrongWords: Array.from(this.missedWordMap.values()),
      elapsedSec: Math.floor(this.elapsedSec),
      summary: this.summary,
      targetLetterCount,
      revealedCount: this.revealedIndices.size,
      canCastFreeze: (this.phase === "fighting" || this.phase === "word_clear") && this.energy >= COST_FREEZE,
      canCastThunder: active && this.energy >= COST_THUNDER,
      canCastInferno: active && this.energy >= COST_INFERNO,
    };
  }

  hasActiveMotion(): boolean {
    return (
      this.phase === "intro" ||
      this.phase === "fighting" ||
      this.phase === "word_clear" ||
      this.shards.length > 0 ||
      this.confetti.length > 0 ||
      this.missiles.length > 0 ||
      this.bursts.length > 0 ||
      this.inkDrops.length > 0 ||
      this.inkSlashes.length > 0
    );
  }

  getSummary(): BattleSummary | null {
    return this.summary;
  }

  private emitHud(): void {
    if (this.onHudChange) {
      this.onHudChange(this.getSnapshot());
    }
  }

  dispose(): void {
    this.stop();
    this.missiles = [];
    this.shards = [];
    this.sparks = [];
    this.confetti = [];
    this.bursts = [];
    this.rings = [];
    this.bolts = [];
    this.inkDrops = [];
    this.inkSlashes = [];
    this.pops = [];
    this.forgedVisuals = [];
  }
}
