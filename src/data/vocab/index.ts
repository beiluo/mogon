import {
  MONSTER_IDS,
  type Book,
  type Grade,
  type Unit,
  type VocabWord,
  type WordCountOption,
  type WrongWordRecord,
} from "../../types";
import { JT_G3_UP } from "./grade3Up";
import { JT_G3_DOWN } from "./grade3Down";
import { JT_G4_UP } from "./grade4Up";
import { JT_G4_DOWN } from "./grade4Down";
import { JT_G5_UP } from "./grade5Up";
import { JT_G5_DOWN } from "./grade5Down";
import { JT_G6_UP } from "./grade6Up";
import { JT_G6_DOWN } from "./grade6Down";

export {
  JT_G3_UP,
  JT_G3_DOWN,
  JT_G4_UP,
  JT_G4_DOWN,
  JT_G5_UP,
  JT_G5_DOWN,
  JT_G6_UP,
  JT_G6_DOWN,
};

/**
 * All 8 built-in Tianjin Primary School English (人教精通版) books,
 * ordered from Grade 3 Upper through Grade 6 Lower.
 */
export const BUILTIN_BOOKS: Book[] = [
  JT_G3_UP,
  JT_G3_DOWN,
  JT_G4_UP,
  JT_G4_DOWN,
  JT_G5_UP,
  JT_G5_DOWN,
  JT_G6_UP,
  JT_G6_DOWN,
];

export const PRIMARY_GRADES: readonly Grade[] = [3, 4, 5, 6] as const;

export function normalizeWordKey(en: string): string {
  return en
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/\u00A0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function getBookById(books: readonly Book[], bookId: string): Book | undefined {
  return books.find((b) => b.id === bookId);
}

export function getUnitById(
  books: readonly Book[],
  unitId: string
): { book: Book; unit: Unit } | undefined {
  for (const book of books) {
    const unit = book.units.find((u) => u.id === unitId);
    if (unit) return { book, unit };
  }
  return undefined;
}

export function getBooksByGrade(
  grade: Grade,
  books: readonly Book[] = BUILTIN_BOOKS
): Book[] {
  return books.filter((b) => b.grade === grade);
}

export function pickBattleWords(
  words: readonly VocabWord[],
  count: WordCountOption,
  shuffle = true
): VocabWord[] {
  const pool = [...words];
  if (shuffle) {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
  }
  if (count >= pool.length || count >= 999) {
    return pool;
  }
  return pool.slice(0, count);
}

/**
 * Builds a playable Boss Battle unit from the player's current wrong-word book.
 * Prioritizes words with higher remainingClears, higher wrongCount, and more recent misses.
 */
export function buildMistakesUnit(
  wrongWords: Record<string, WrongWordRecord>,
  bossIndex = 7
): Unit {
  const safeBossIndex = ((bossIndex % MONSTER_IDS.length) + MONSTER_IDS.length) % MONSTER_IDS.length;
  const sorted = Object.values(wrongWords).sort((a, b) => {
    if (b.remainingClears !== a.remainingClears) return b.remainingClears - a.remainingClears;
    if (b.wrongCount !== a.wrongCount) return b.wrongCount - a.wrongCount;
    return b.lastMissedAt - a.lastMissedAt;
  });

  const words: VocabWord[] = sorted.map((item) => ({
    en: item.en,
    zh: item.zh,
    phonetic: item.phonetic,
    hint: item.hint,
  }));

  return {
    id: "mistakes-review",
    code: "错",
    unitNumber: 0,
    name: "Mistake Purge",
    zhName: "错词墨卷战",
    subtitle: `错词卷 · 共 ${words.length} 词`,
    bossIndex: safeBossIndex,
    bossId: MONSTER_IDS[safeBossIndex],
    words,
  };
}

export interface BookStatItem {
  id: string;
  shortName: string;
  name: string;
  unitCount: number;
  wordCount: number;
}

export function getBuiltinStats(): {
  bookCount: number;
  unitCount: number;
  wordCount: number;
  perBook: BookStatItem[];
} {
  const perBook: BookStatItem[] = BUILTIN_BOOKS.map((book) => ({
    id: book.id,
    shortName: book.shortName,
    name: book.name,
    unitCount: book.units.length,
    wordCount: book.units.reduce((sum, u) => sum + u.words.length, 0),
  }));
  return {
    bookCount: perBook.length,
    unitCount: perBook.reduce((sum, b) => sum + b.unitCount, 0),
    wordCount: perBook.reduce((sum, b) => sum + b.wordCount, 0),
    perBook,
  };
}
