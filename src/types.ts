import type { ImageAsset } from "nsh";

// ============================================================================
// Curriculum & Vocabulary Types (Tianjin Primary School · 人教精通版 G3–G6)
// ============================================================================

export type Grade = 3 | 4 | 5 | 6;
export type Semester = "up" | "down";

export interface VocabWord {
  /** Exact English word or phrase (e.g. "basketball", "be good at", "the USA"). */
  en: string;
  /** Concise, kid-friendly Chinese meaning shown as the dictation prompt. */
  zh: string;
  /** IPA phonetic transcription (e.g. "/ˈbɑːskɪtbɔːl/"). */
  phonetic: string;
  /** Optional part-of-speech tag or short memory cue (never reveals spelling). */
  hint?: string;
}

export interface Unit {
  /** Stable unique ID (e.g. "jt-g4-up-u1"). */
  id: string;
  /** Two-digit display code ("01".."06"). */
  code: string;
  /** 1-based unit number within the book. */
  unitNumber: number;
  /** English textbook unit title (e.g. "Sports"). */
  name: string;
  /** Chinese textbook unit theme (e.g. "运动"). */
  zhName: string;
  /** Combined display subtitle (e.g. "Unit 1 · 运动"). */
  subtitle?: string;
  /** Boss index 0..9 mapping into MONSTERS catalog. */
  bossIndex: number;
  /** Boss ID matching MONSTERS[bossIndex].id. */
  bossId: MonsterId;
  /** Ordered vocabulary list for this unit. */
  words: VocabWord[];
}

export interface Book {
  /** Stable unique ID (e.g. "jt-g3-up".."jt-g6-down", or custom ID). */
  id: string;
  /** Full textbook name (e.g. "人教精通版 四年级上册"). */
  name: string;
  /** Compact tab/pill label (e.g. "四上"). */
  shortName: string;
  /** Primary grade 3..6, or 0 for user-imported custom wordbooks. */
  grade: Grade | 0;
  /** Upper/Lower semester, or "custom" for user-imported wordbooks. */
  semester: Semester | "custom";
  /** Optional edition/region label (e.g. "天津小学 · 人教精通版"). */
  edition?: string;
  /** Brief description shown in selector. */
  description?: string;
  /** True for the 8 built-in Tianjin primary textbooks. */
  builtin: boolean;
  /** Units 1–6 (or custom imported units). */
  units: Unit[];
}

export interface ImportParseResult {
  format: "text" | "csv" | "tsv" | "json";
  bookName: string;
  units: Unit[];
  totalWords: number;
  skippedLines: number;
  warnings: string[];
}

// ============================================================================
// Monster Catalog & Pre-Baked RGBA Sprite Sheet Specification
// ============================================================================

export type MonsterId =
  | "inferno-drake"
  | "frostfang-wolf"
  | "volt-lion"
  | "bramble-phantom"
  | "astral-golem"
  | "dune-scarab"
  | "abyssal-leviathan"
  | "umbra-batlord"
  | "magma-colossus"
  | "prism-kitsune";

export const MONSTER_IDS: readonly MonsterId[] = [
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
] as const;

export type MonsterAnimState = "idle" | "attack" | "hit" | "death";

export const MONSTER_ANIM_STATES: readonly MonsterAnimState[] = [
  "idle",
  "attack",
  "hit",
  "death",
] as const;

export type MonsterElement =
  | "fire"
  | "ice"
  | "lightning"
  | "nature"
  | "astral"
  | "sand"
  | "abyss"
  | "shadow"
  | "magma"
  | "prism";

export type ArenaParticleStyle =
  | "embers"
  | "snow"
  | "sparks"
  | "spores"
  | "stars"
  | "sand"
  | "bubbles"
  | "bats"
  | "ash"
  | "petals";

export interface ArenaPalette {
  /** Top of sky gradient (deep tinted darkness for seamless monster fusion). */
  skyTop: string;
  /** Horizon of sky gradient. */
  skyBottom: string;
  /** Horizon edge of arena floor. */
  floorTop: string;
  /** Foreground edge of arena floor. */
  floorBottom: string;
  /** Radial rim-light glow behind the monster (hex/rgba). */
  rimGlow: string;
  /** Primary UI & slash accent color matching monster's element. */
  accent: string;
  /** Main ambient particle color. */
  particleColor: string;
  /** Secondary ambient particle / spark color. */
  particleSecondary: string;
  /** Ambient particle behavior style. */
  particleStyle: ArenaParticleStyle;
  /** Ground contact shadow tint under monster. */
  shadowTint: string;
  /** Subtle horizon mist / ground fog tint. */
  groundFog: string;
}

export interface MonsterPrompts {
  /** ToAPIs muse-image-2 prompt (pure #000000 black bg, 1:1 centered full creature). */
  imagePrompt: string;
  /** ToAPIs muse-video-2 prompts for the 4 animation states. */
  videoPrompts: Record<MonsterAnimState, string>;
}

export interface MonsterDef {
  /** 0..9 index matching Unit.bossIndex. */
  index: number;
  id: MonsterId;
  /** Chinese boss name (e.g. "赤焰炎龙"). */
  name: string;
  /** English boss name (e.g. "Inferno Drake"). */
  enName: string;
  /** Cool boss title (e.g. "熔岩锻炉守护者"). */
  title: string;
  /** Arena stage name (e.g. "熔岩锻炉 · Volcanic Forge"). */
  arenaName: string;
  element: MonsterElement;
  /** Kid-friendly bestiary lore. */
  lore: string;
  /** Battle intro / attack taunt line. */
  taunt: string;
  /** Line shown when the boss is defeated. */
  defeatLine: string;
  /** Visual fusion palette for seamless stage integration. */
  arena: ArenaPalette;
  /** Generation prompts for muse-image-2 & muse-video-2. */
  prompts: MonsterPrompts;
}

/**
 * Single source of truth for pre-baked monster RGBA sprite sheets.
 * Every atlas stays <= 2048x2048 px for guaranteed 60fps on low-spec GPUs
 * and ~40 MB total decoded RAM for the single active battle monster.
 */
export interface SpriteStateSpec {
  frameWidth: number;
  frameHeight: number;
  cols: number;
  rows: number;
  frameCount: number;
  fps: number;
  loop: boolean;
}

export const MONSTER_SPRITE_SPEC: Record<MonsterAnimState, SpriteStateSpec> = {
  idle: {
    frameWidth: 320,
    frameHeight: 320,
    cols: 6,
    rows: 6,
    frameCount: 36,
    fps: 12,
    loop: true,
  },
  attack: {
    frameWidth: 320,
    frameHeight: 320,
    cols: 6,
    rows: 4,
    frameCount: 24,
    fps: 16,
    loop: false,
  },
  hit: {
    frameWidth: 320,
    frameHeight: 320,
    cols: 4,
    rows: 4,
    frameCount: 16,
    fps: 18,
    loop: false,
  },
  death: {
    frameWidth: 320,
    frameHeight: 320,
    cols: 6,
    rows: 4,
    frameCount: 24,
    fps: 12,
    loop: false,
  },
};

export interface MonsterSpriteStateMeta extends SpriteStateSpec {
  state: MonsterAnimState;
  /** Relative path under src/assets/monsters/ (e.g. "inferno-drake/idle.png"). */
  file: string;
  /** Atlas total width in pixels (cols * frameWidth). */
  atlasWidth: number;
  /** Atlas total height in pixels (rows * frameHeight). */
  atlasHeight: number;
}

export interface MonsterSheetAsset {
  meta: MonsterSpriteStateMeta;
  image: ImageAsset;
}

export type MonsterSheetPack = Partial<Record<MonsterAnimState, MonsterSheetAsset>> & {
  /** Lightweight 160x160 RGBA portrait for Bestiary/Stage cards (~100 KB RAM vs 14.7 MB idle sheet). */
  portrait?: ImageAsset;
};

export interface MonsterVideoTaskRecord {
  taskId?: string;
  url?: string;
  localFile?: string;
  status?: "pending" | "completed" | "failed";
}

export interface MonsterManifestEntry {
  id: MonsterId;
  baseImageTaskId?: string;
  baseImageUrl?: string;
  baseImageLocal?: string;
  /** Relative path to baked 160x160 portrait PNG (e.g. "inferno-drake/portrait.png"). */
  portraitFile?: string;
  videoTasks?: Partial<Record<MonsterAnimState, MonsterVideoTaskRecord>>;
  states: Partial<Record<MonsterAnimState, MonsterSpriteStateMeta>>;
  updatedAt?: string;
}

export interface MonsterSpriteManifest {
  version: number;
  frameWidth: number;
  frameHeight: number;
  monsters: Partial<Record<MonsterId, MonsterManifestEntry>>;
}

// ============================================================================
// Battle State, Skills & Results (Physical Keyboard Dictation Boss Battle)
// ============================================================================

export type GameScreen = "home" | "battle" | "bestiary" | "mistakes";
export type BattleMode = "standard" | "mistakes" | "challenge";
export type WordCountOption = 10 | 20 | 999;
export type BattlePhase = "intro" | "fighting" | "word_clear" | "victory" | "defeat";

export interface BattleSkillState {
  /** Current charge pips (0..maxCharge). Clean word clears add +1. */
  charge: number;
  /** Charges required to unleash Frost Nova (freeze boss + heal 1 heart). */
  maxCharge: number;
  /** Remaining freeze duration in seconds (0 when not frozen). */
  freezeRemainingSec: number;
}

export interface WordAttemptResult {
  word: VocabWord;
  clean: boolean;
  usedHint: boolean;
  usedReveal: boolean;
  mistakes: number;
}

export interface BattleHudSnapshot {
  phase: BattlePhase;
  mode: BattleMode;
  bookId: string;
  bookName: string;
  unitId: string;
  unitCode: string;
  unitName: string;
  monsterId: MonsterId;
  monsterName: string;
  monsterTitle: string;
  monsterState: MonsterAnimState;
  monsterHp: number;
  monsterMaxHp: number;
  monsterRage: boolean;
  /** 0..1 boss attack charge meter. At 1.0, boss lunges & deals 1 heart damage. */
  bossAttackCharge: number;
  bossFrozen: boolean;
  playerHearts: number;
  playerMaxHearts: number;
  skill: BattleSkillState;
  currentWord: VocabWord | null;
  isRetryWord: boolean;
  /** Letters typed so far for the current word (letters only, normalized). */
  typedLetters: string;
  /** True when the kid pressed "Show Answer" and is now typing-to-copy. */
  copyMode: boolean;
  wordIndex: number;
  queueLength: number;
  initialWordCount: number;
  cleanClears: number;
  score: number;
  combo: number;
  maxCombo: number;
  statusMessage: string;
  feverActive: boolean;
  feverBlend: number;
}

export interface BattleSummary {
  victory: boolean;
  mode: BattleMode;
  bookId: string;
  unitId: string;
  monsterId: MonsterId;
  stars: 0 | 1 | 2 | 3;
  score: number;
  xpEarned: number;
  coinsEarned: number;
  /** 0..100 integer percentage of words cleared cleanly on first attempt. */
  accuracy: number;
  durationSec: number;
  maxCombo: number;
  cleanCount: number;
  totalWords: number;
  missedWords: VocabWord[];
  /** Normalized lowercase English words cleared cleanly in this battle. */
  masteredWords: string[];
}

// ============================================================================
// Player Profile, Progression, Mistakes & Settings (NSH Storage)
// ============================================================================

export interface WrongWordRecord {
  en: string;
  zh: string;
  phonetic: string;
  hint?: string;
  bookId: string;
  unitId: string;
  /** Lifetime miss count for analytics/sorting. */
  wrongCount: number;
  /** Mastery decay counter: set to 2 on miss, decremented on clean clear, removed at 0. */
  remainingClears: number;
  lastMissedAt: number;
}

export interface UnitProgress {
  unitId: string;
  bookId: string;
  stars: 0 | 1 | 2 | 3;
  bestScore: number;
  bestAccuracy: number;
  bestCombo: number;
  clears: number;
  masteredWords: string[];
  lastPlayedAt: number;
}

export interface MonsterBestiaryEntry {
  monsterId: MonsterId;
  encountered: boolean;
  defeatedCount: number;
  fastestVictorySec?: number;
  firstDefeatedAt?: number;
}

export interface PlayerProfile {
  xp: number;
  level: number;
  coins: number;
  totalStars: number;
  totalWordsForged: number;
  totalBossesDefeated: number;
  bestComboEver: number;
  dailyStreak: number;
  lastPlayDate?: string;
  unitProgress: Record<string, UnitProgress>;
  /** Keyed by normalized lowercase English word (`word.en.trim().toLowerCase()`). */
  wrongWords: Record<string, WrongWordRecord>;
  bestiary: Partial<Record<MonsterId, MonsterBestiaryEntry>>;
}

export interface AppSettings {
  activeBookId: string;
  activeUnitId: string;
  wordCount: WordCountOption;
  showLetterSlots: boolean;
  showPhonetic: boolean;
  autoPronounce: boolean;
  muted: boolean;
  reducedEffects: boolean;
}

export const DEFAULT_PROFILE: PlayerProfile = {
  xp: 0,
  level: 1,
  coins: 0,
  totalStars: 0,
  totalWordsForged: 0,
  totalBossesDefeated: 0,
  bestComboEver: 0,
  dailyStreak: 0,
  unitProgress: {},
  wrongWords: {},
  bestiary: {},
};

export const DEFAULT_SETTINGS: AppSettings = {
  activeBookId: "jt-g4-up",
  activeUnitId: "jt-g4-up-u1",
  wordCount: 10,
  showLetterSlots: true,
  showPhonetic: true,
  autoPronounce: true,
  muted: false,
  reducedEffects: false,
};
