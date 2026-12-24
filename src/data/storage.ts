import { Storage } from "nsh";
import {
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  MONSTER_IDS,
  type AppSettings,
  type BattleSummary,
  type Book,
  type MonsterBestiaryEntry,
  type MonsterId,
  type PlayerProfile,
  type UnitProgress,
  type VocabWord,
  type WrongWordRecord,
} from "../types";
import { BUILTIN_BOOKS, getUnitById, normalizeWordKey } from "./vocab/index";

const KEY_PROFILE = "mogong:profile";
const KEY_SETTINGS = "mogong:settings";
const KEY_CUSTOM_BOOKS = "mogong:customBooks";

const LEGACY_KEY_PROFILE = "wordforge:profile";
const LEGACY_KEY_SETTINGS = "wordforge:settings";
const LEGACY_KEY_CUSTOM_BOOKS = "wordforge:customBooks";

/** Number of clean clears required for a missed word to graduate from the wrong-word book. */
export const WRONG_WORD_DECAY_CLEARS = 2;

export interface PersistedAppData {
  profile: PlayerProfile;
  settings: AppSettings;
  customBooks: Book[];
}

export interface LevelProgressInfo {
  level: number;
  totalXp: number;
  currentLevelXp: number;
  nextLevelXp: number;
  /** 0..1 progress within current level. */
  progress: number;
  rankTitle: string;
}

/**
 * XP required to advance from `level` to `level + 1`.
 * Keeps early levels fast and rewarding for primary school students.
 */
export function xpRequiredForLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  return 80 + safeLevel * 40;
}

export function getRankTitle(level: number): string {
  if (level >= 25) return "墨攻天尊";
  if (level >= 20) return "丹青词圣";
  if (level >= 15) return "泼墨宗师";
  if (level >= 11) return "挥毫侠士";
  if (level >= 8) return "落笔剑客";
  if (level >= 5) return "研墨书生";
  if (level >= 3) return "研墨学徒";
  return "见习书童";
}

export function computeLevelInfo(totalXp: number): LevelProgressInfo {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  let remaining = safeXp;

  while (remaining >= xpRequiredForLevel(level)) {
    remaining -= xpRequiredForLevel(level);
    level++;
  }

  const nextLevelXp = xpRequiredForLevel(level);
  return {
    level,
    totalXp: safeXp,
    currentLevelXp: remaining,
    nextLevelXp,
    progress: nextLevelXp > 0 ? Math.min(1, remaining / nextLevelXp) : 0,
    rankTitle: getRankTitle(level),
  };
}

function getLocalDateKey(ts = Date.now()): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getYesterdayDateKey(ts = Date.now()): string {
  return getLocalDateKey(ts - 24 * 60 * 60 * 1000);
}

function sanitizeCustomBooks(raw: unknown): Book[] {
  if (!Array.isArray(raw)) return [];
  const valid: Book[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const b = item as Partial<Book>;
    if (typeof b.id !== "string" || typeof b.name !== "string" || !Array.isArray(b.units)) {
      continue;
    }

    const units = b.units
      .filter((u) => u && typeof u === "object" && Array.isArray(u.words) && u.words.length > 0)
      .map((u, idx) => {
        const bossIndex =
          typeof u.bossIndex === "number" && u.bossIndex >= 0 && u.bossIndex < MONSTER_IDS.length
            ? u.bossIndex
            : idx % MONSTER_IDS.length;
        return {
          ...u,
          code: u.code || String(idx + 1).padStart(2, "0"),
          unitNumber: typeof u.unitNumber === "number" ? u.unitNumber : idx + 1,
          zhName: u.zhName || u.name,
          bossIndex,
          bossId: MONSTER_IDS[bossIndex],
        };
      });

    if (units.length === 0) continue;

    valid.push({
      id: b.id,
      name: b.name,
      shortName: b.shortName || b.name.slice(0, 4),
      grade: 0,
      semester: "custom",
      edition: b.edition || "自定义导入词库",
      description: b.description,
      builtin: false,
      units,
    });
  }

  return valid;
}

function sanitizeProfile(raw: unknown): PlayerProfile {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ...DEFAULT_PROFILE,
      unitProgress: {},
      wrongWords: {},
      bestiary: {},
    };
  }

  const obj = raw as Partial<PlayerProfile>;
  const xp = typeof obj.xp === "number" && Number.isFinite(obj.xp) ? Math.max(0, obj.xp) : 0;
  const levelInfo = computeLevelInfo(xp);

  const unitProgress: Record<string, UnitProgress> =
    obj.unitProgress && typeof obj.unitProgress === "object" && !Array.isArray(obj.unitProgress)
      ? { ...obj.unitProgress }
      : {};

  const wrongWords: Record<string, WrongWordRecord> =
    obj.wrongWords && typeof obj.wrongWords === "object" && !Array.isArray(obj.wrongWords)
      ? { ...obj.wrongWords }
      : {};

  const bestiary: Partial<Record<MonsterId, MonsterBestiaryEntry>> =
    obj.bestiary && typeof obj.bestiary === "object" && !Array.isArray(obj.bestiary)
      ? { ...obj.bestiary }
      : {};

  const totalStars = Object.values(unitProgress).reduce((sum, p) => sum + (p?.stars ?? 0), 0);

  return {
    xp,
    level: levelInfo.level,
    coins: typeof obj.coins === "number" && Number.isFinite(obj.coins) ? Math.max(0, obj.coins) : 0,
    totalStars,
    totalWordsForged:
      typeof obj.totalWordsForged === "number" ? Math.max(0, obj.totalWordsForged) : 0,
    totalBossesDefeated:
      typeof obj.totalBossesDefeated === "number" ? Math.max(0, obj.totalBossesDefeated) : 0,
    bestComboEver: typeof obj.bestComboEver === "number" ? Math.max(0, obj.bestComboEver) : 0,
    dailyStreak: typeof obj.dailyStreak === "number" ? Math.max(0, obj.dailyStreak) : 0,
    lastPlayDate: typeof obj.lastPlayDate === "string" ? obj.lastPlayDate : undefined,
    unitProgress,
    wrongWords,
    bestiary,
  };
}

function sanitizeSettings(raw: unknown, allBooks: readonly Book[]): AppSettings {
  const merged: AppSettings =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? { ...DEFAULT_SETTINGS, ...(raw as Partial<AppSettings>) }
      : { ...DEFAULT_SETTINGS };

  // Ensure activeBookId & activeUnitId always point to an existing book/unit.
  const unitFound = getUnitById(allBooks, merged.activeUnitId);
  if (unitFound) {
    merged.activeBookId = unitFound.book.id;
  } else {
    const bookFound = allBooks.find((b) => b.id === merged.activeBookId) ?? BUILTIN_BOOKS[2];
    merged.activeBookId = bookFound.id;
    merged.activeUnitId = bookFound.units[0]?.id ?? DEFAULT_SETTINGS.activeUnitId;
  }

  return merged;
}

export async function loadPersistedData(): Promise<PersistedAppData> {
  let rawBooks: unknown = null;
  let rawProfile: unknown = null;
  let rawSettings: unknown = null;

  try {
    const text =
      (await Storage.getItem(KEY_CUSTOM_BOOKS)) ?? (await Storage.getItem(LEGACY_KEY_CUSTOM_BOOKS));
    if (text) rawBooks = JSON.parse(text);
  } catch {
    // Fallback to empty custom books on corrupt JSON
  }

  try {
    const text =
      (await Storage.getItem(KEY_PROFILE)) ?? (await Storage.getItem(LEGACY_KEY_PROFILE));
    if (text) rawProfile = JSON.parse(text);
  } catch {
    // Fallback to default profile on corrupt JSON
  }

  try {
    const text =
      (await Storage.getItem(KEY_SETTINGS)) ?? (await Storage.getItem(LEGACY_KEY_SETTINGS));
    if (text) rawSettings = JSON.parse(text);
  } catch {
    // Fallback to default settings on corrupt JSON
  }

  const customBooks = sanitizeCustomBooks(rawBooks);
  const allBooks = [...BUILTIN_BOOKS, ...customBooks];
  const profile = sanitizeProfile(rawProfile);
  const settings = sanitizeSettings(rawSettings, allBooks);

  return { profile, settings, customBooks };
}

export async function saveProfile(profile: PlayerProfile): Promise<void> {
  try {
    await Storage.setItem(KEY_PROFILE, JSON.stringify(profile));
  } catch (err) {
    console.warn("[墨攻] Failed to save player profile:", err);
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  try {
    await Storage.setItem(KEY_SETTINGS, JSON.stringify(settings));
  } catch (err) {
    console.warn("[墨攻] Failed to save settings:", err);
  }
}

export async function saveCustomBooks(books: Book[]): Promise<void> {
  try {
    await Storage.setItem(KEY_CUSTOM_BOOKS, JSON.stringify(books));
  } catch (err) {
    console.warn("[墨攻] Failed to save custom books:", err);
  }
}

/**
 * Applies a finished battle's summary to the player profile:
 * - Grants XP, levels up, adds coins, updates daily streak & lifetime stats
 * - Updates stage unit stars / best score / accuracy / combo / mastered words
 * - Unlocks & increments Monster Bestiary entries
 * - Updates the Wrong-Word Book with mastery decay (missed -> remainingClears=2, clean -> -1, 0 -> graduated)
 */
export function applyBattleSummary(
  profile: PlayerProfile,
  summary: BattleSummary,
  nowMs = Date.now()
): PlayerProfile {
  const newXp = Math.max(0, profile.xp + Math.max(0, Math.round(summary.xpEarned)));
  const levelInfo = computeLevelInfo(newXp);

  // Daily streak tracking
  const today = getLocalDateKey(nowMs);
  const yesterday = getYesterdayDateKey(nowMs);
  let dailyStreak = profile.dailyStreak;
  if (profile.lastPlayDate !== today) {
    dailyStreak = profile.lastPlayDate === yesterday ? profile.dailyStreak + 1 : 1;
  }

  // Monster bestiary update
  const prevBestiary = profile.bestiary[summary.monsterId];
  const nextBestiaryEntry: MonsterBestiaryEntry = {
    monsterId: summary.monsterId,
    encountered: true,
    defeatedCount: (prevBestiary?.defeatedCount ?? 0) + (summary.victory ? 1 : 0),
    fastestVictorySec: summary.victory
      ? prevBestiary?.fastestVictorySec !== undefined
        ? Math.min(prevBestiary.fastestVictorySec, summary.durationSec)
        : summary.durationSec
      : prevBestiary?.fastestVictorySec,
    firstDefeatedAt:
      prevBestiary?.firstDefeatedAt ?? (summary.victory ? nowMs : undefined),
  };

  const nextBestiary: Partial<Record<MonsterId, MonsterBestiaryEntry>> = {
    ...profile.bestiary,
    [summary.monsterId]: nextBestiaryEntry,
  };

  // Unit progress update (skip virtual mistakes-review stage)
  const nextUnitProgress: Record<string, UnitProgress> = { ...profile.unitProgress };
  if (summary.mode !== "mistakes" && summary.unitId !== "mistakes-review") {
    const prevUnit = profile.unitProgress[summary.unitId];
    const masteredSet = new Set<string>(prevUnit?.masteredWords ?? []);
    for (const w of summary.masteredWords) {
      const key = normalizeWordKey(w);
      if (key) masteredSet.add(key);
    }

    const bestStars = Math.max(prevUnit?.stars ?? 0, summary.stars) as 0 | 1 | 2 | 3;

    nextUnitProgress[summary.unitId] = {
      unitId: summary.unitId,
      bookId: summary.bookId,
      stars: bestStars,
      bestScore: Math.max(prevUnit?.bestScore ?? 0, summary.score),
      bestAccuracy: Math.max(prevUnit?.bestAccuracy ?? 0, summary.accuracy),
      bestCombo: Math.max(prevUnit?.bestCombo ?? 0, summary.maxCombo),
      clears: (prevUnit?.clears ?? 0) + (summary.victory ? 1 : 0),
      masteredWords: Array.from(masteredSet),
      lastPlayedAt: nowMs,
    };
  }

  // Wrong-word book with mastery decay
  const nextWrongWords: Record<string, WrongWordRecord> = { ...profile.wrongWords };
  const missedKeys = new Set<string>();

  for (const word of summary.missedWords) {
    const key = normalizeWordKey(word.en);
    if (!key) continue;
    missedKeys.add(key);
    const existing = nextWrongWords[key];
    nextWrongWords[key] = {
      en: word.en,
      zh: word.zh,
      phonetic: word.phonetic,
      hint: word.hint ?? existing?.hint,
      bookId: existing?.bookId ?? summary.bookId,
      unitId: existing?.unitId ?? summary.unitId,
      wrongCount: (existing?.wrongCount ?? 0) + 1,
      remainingClears: WRONG_WORD_DECAY_CLEARS,
      lastMissedAt: nowMs,
    };
  }

  for (const rawKey of summary.masteredWords) {
    const key = normalizeWordKey(rawKey);
    if (!key || missedKeys.has(key)) continue;
    const existing = nextWrongWords[key];
    if (!existing) continue;

    const remaining = existing.remainingClears - 1;
    if (remaining <= 0) {
      delete nextWrongWords[key];
    } else {
      nextWrongWords[key] = {
        ...existing,
        remainingClears: remaining,
      };
    }
  }

  const totalStars = Object.values(nextUnitProgress).reduce((sum, p) => sum + p.stars, 0);

  return {
    xp: newXp,
    level: levelInfo.level,
    coins: profile.coins + Math.max(0, Math.round(summary.coinsEarned)),
    totalStars,
    totalWordsForged: profile.totalWordsForged + Math.max(0, summary.cleanCount),
    totalBossesDefeated: profile.totalBossesDefeated + (summary.victory ? 1 : 0),
    bestComboEver: Math.max(profile.bestComboEver, summary.maxCombo),
    dailyStreak,
    lastPlayDate: today,
    unitProgress: nextUnitProgress,
    wrongWords: nextWrongWords,
    bestiary: nextBestiary,
  };
}

export function recordWordMissed(
  profile: PlayerProfile,
  word: VocabWord,
  bookId: string,
  unitId: string,
  nowMs = Date.now()
): PlayerProfile {
  const key = normalizeWordKey(word.en);
  if (!key) return profile;

  const existing = profile.wrongWords[key];
  return {
    ...profile,
    wrongWords: {
      ...profile.wrongWords,
      [key]: {
        en: word.en,
        zh: word.zh,
        phonetic: word.phonetic,
        hint: word.hint ?? existing?.hint,
        bookId: existing?.bookId ?? bookId,
        unitId: existing?.unitId ?? unitId,
        wrongCount: (existing?.wrongCount ?? 0) + 1,
        remainingClears: WRONG_WORD_DECAY_CLEARS,
        lastMissedAt: nowMs,
      },
    },
  };
}

export function removeWrongWord(profile: PlayerProfile, wordEn: string): PlayerProfile {
  const key = normalizeWordKey(wordEn);
  if (!profile.wrongWords[key]) return profile;
  const next = { ...profile.wrongWords };
  delete next[key];
  return {
    ...profile,
    wrongWords: next,
  };
}

export function clearAllWrongWords(profile: PlayerProfile): PlayerProfile {
  if (Object.keys(profile.wrongWords).length === 0) return profile;
  return {
    ...profile,
    wrongWords: {},
  };
}

export function getSortedWrongWords(profile: PlayerProfile): WrongWordRecord[] {
  return Object.values(profile.wrongWords).sort((a, b) => {
    if (b.remainingClears !== a.remainingClears) return b.remainingClears - a.remainingClears;
    if (b.wrongCount !== a.wrongCount) return b.wrongCount - a.wrongCount;
    return b.lastMissedAt - a.lastMissedAt;
  });
}

export async function resetAllProgress(): Promise<PersistedAppData> {
  const freshProfile: PlayerProfile = {
    ...DEFAULT_PROFILE,
    unitProgress: {},
    wrongWords: {},
    bestiary: {},
  };
  const freshSettings: AppSettings = { ...DEFAULT_SETTINGS };
  try {
    await Storage.removeItem(KEY_PROFILE);
    await Storage.removeItem(KEY_SETTINGS);
    await Storage.removeItem(KEY_CUSTOM_BOOKS);
    await Storage.removeItem(LEGACY_KEY_PROFILE);
    await Storage.removeItem(LEGACY_KEY_SETTINGS);
    await Storage.removeItem(LEGACY_KEY_CUSTOM_BOOKS);
  } catch (err) {
    console.warn("[墨攻] Failed to reset storage:", err);
  }
  return {
    profile: freshProfile,
    settings: freshSettings,
    customBooks: [],
  };
}
