import type { MonsterElement } from "../types";

export const UI_BASE_WIDTH = 1220;
export const UI_BASE_HEIGHT = 760;
export const UI_MIN_SCALE = 0.78;
export const UI_MAX_SCALE = 1.75;
export const TITLE_BAR_HEIGHT = 38;

export const CN_FONT = '"PingFang SC", "Hiragino Sans GB", "Segoe UI", "Microsoft YaHei UI", sans-serif';
export const EN_FONT = '"SF Pro Display", "Segoe UI", "Helvetica Neue", "PingFang SC", sans-serif';
export const MONO_FONT = '"SF Mono", "Cascadia Mono", "Consolas", "PingFang SC", "Microsoft YaHei UI", monospace';

/**
 * 「墨攻」Strict 4-Pigment Chinese Woodblock & Martial HUD System:
 *   1. 宣纸 Xuan Paper:  #F5EFE3 / #FBF7F0 / #EBE2D2
 *   2. 松烟墨 Sumi Ink:  #1E1A17 / #4A423A / #85796D
 *   3. 朱砂 Vermilion:   #B8261E / #8E1712
 *   4. 泥金 Antique Gold:#A67C2E / #C89432
 * Zero rainbow pastel pills, zero cold SaaS boxes, zero emojis.
 */
export const COLORS = {
  // 宣纸 Xuan Paper
  paperBase: "#F5EFE3",
  paperCard: "#FBF7F0",
  paperCardHover: "#FFFDF8",
  paperCardActive: "#FFFBF2",
  paperWash: "#EBE2D2",
  paperInset: "#E6DBC8",
  paperDarkTrim: "#1E1A17",

  // 松烟墨 Sumi Ink
  inkDark: "#1E1A17",
  inkBody: "#463F37",
  inkSecondary: "#61584E",
  inkMuted: "#8B7F72",
  inkLine: "rgba(30, 26, 23, 0.14)",
  inkLineStrong: "rgba(30, 26, 23, 0.24)",

  // 朱砂 Vermilion Seal
  sealRed: "#B8261E",
  sealRedHover: "#CC2E25",
  sealRedBevel: "#821610",
  sealRedTop: "#DF5B53",
  sealRedSoft: "rgba(184, 38, 30, 0.08)",
  sealRedBorder: "rgba(184, 38, 30, 0.36)",

  // 泥金 Antique Gold
  gold: "#A67C2E",
  goldBright: "#C89432",
  goldBevel: "#745418",
  goldSoft: "rgba(166, 124, 46, 0.11)",
  goldBorder: "rgba(166, 124, 46, 0.38)",

  // Deep Sumi-Ink Martial HUD (Battle Stage)
  battleBg: "#110E0E",
  battleDock: "rgba(15, 12, 11, 0.88)",
  battlePlaque: "#1A1614",
  battlePlaqueHover: "#241E1B",
  battlePlaqueBorder: "#3A322B",
  battleBorder: "rgba(235, 220, 196, 0.16)",
  battleBorderSubtle: "rgba(235, 220, 196, 0.1)",
  battleIvory: "#F6EFE2",
  battleParchment: "#C4B8A8",
  battleMuted: "#8A7E72",

  // Restrained Martial Seal Accents (used ONLY on tiny keycap seals / 2px top brush accents)
  martialFrost: "#2D7D9A",
  martialFrostLight: "#65BBD6",
  martialGold: "#C89432",
  martialCrimson: "#C82822",
} as const;

export interface ElementBadgeMeta {
  label: string;
  enLabel: string;
  rune: string;
  /** Subtle accent on dark battle arena (e.g. blade underline). */
  color: string;
}

export const ELEMENT_META: Record<MonsterElement, ElementBadgeMeta> = {
  fire: { label: "烈焰", enLabel: "FIRE", rune: "焰", color: "#D44824" },
  ice: { label: "霜冻", enLabel: "ICE", rune: "霜", color: "#4BAAC8" },
  lightning: { label: "雷霆", enLabel: "VOLT", rune: "雷", color: "#C89432" },
  nature: { label: "森灵", enLabel: "NATURE", rune: "森", color: "#48A870" },
  astral: { label: "星穹", enLabel: "ASTRAL", rune: "星", color: "#9C7AD6" },
  sand: { label: "沙暴", enLabel: "SAND", rune: "沙", color: "#C89432" },
  abyss: { label: "深渊", enLabel: "ABYSS", rune: "渊", color: "#4B8EC8" },
  shadow: { label: "暗影", enLabel: "SHADOW", rune: "影", color: "#C84B6E" },
  magma: { label: "熔核", enLabel: "MAGMA", rune: "熔", color: "#D45C2A" },
  prism: { label: "幻光", enLabel: "PRISM", rune: "幻", color: "#C870B8" },
};

export const STAGE_NUMERALS = ["壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖", "拾"] as const;

export function getStageNumeral(unitNumber: number): string {
  return STAGE_NUMERALS[unitNumber - 1] ?? String(unitNumber).padStart(2, "0");
}

export function computeUiScale(width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 1;
  }
  const fit = Math.min(width / UI_BASE_WIDTH, height / UI_BASE_HEIGHT);
  return Math.max(UI_MIN_SCALE, Math.min(UI_MAX_SCALE, fit));
}

export function titleBarContentScale(uiScale: number): number {
  return Math.max(0.94, Math.min(1.28, uiScale));
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function normalizeWordKey(en: string): string {
  return en.trim().toLowerCase();
}
