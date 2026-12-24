import { Canvas, computed, Image, Scroll, Text, View } from "nsh";
import { Button } from "nsh/base";
import { getMonsterSheetPack } from "../assets/monsters/sheets";
import { computeLevelInfo } from "../data/storage";
import { renderHomeInkBackdrop } from "../game/monsterRenderer";
import type {
  AppSettings,
  BattleMode,
  Book,
  Grade,
  MonsterDef,
  MonsterId,
  PlayerProfile,
  Semester,
  Unit,
  WordCountOption,
} from "../types";
import {
  CN_FONT,
  COLORS,
  ELEMENT_META,
  EN_FONT,
  getStageNumeral,
  TITLE_BAR_HEIGHT,
} from "./theme";

export interface HomeScreenProps {
  uiScale: () => number;
  books: () => Book[];
  monsters: () => readonly MonsterDef[];
  profile: () => PlayerProfile;
  settings: () => AppSettings;
  selectedGrade: () => Grade | "custom";
  selectedSemester: () => Semester;
  selectedBookId: () => string;
  selectedUnitId: () => string;
  selectedChallengeMode: () => BattleMode;
  onSelectGrade: (grade: Grade | "custom") => void;
  onSelectSemester: (sem: Semester) => void;
  onSelectBook: (bookId: string) => void;
  onSelectUnit: (bookId: string, unitId: string) => void;
  onSelectWordCount: (count: WordCountOption) => void;
  onSelectChallengeMode: (mode: BattleMode) => void;
  onToggleLetterSlots: () => void;
  onToggleAutoPronounce: () => void;
  onToggleMute: () => void;
  onStartBattle: (bookId: string, unitId: string, mode?: BattleMode, wordCount?: WordCountOption) => void;
  onOpenBestiary: () => void;
  onOpenMistakes: () => void;
  onOpenImport: () => void;
  onDeleteCustomBook: (bookId: string) => void;
}

const GRADES: { value: Grade | "custom"; label: string }[] = [
  { value: 3, label: "三年级" },
  { value: 4, label: "四年级" },
  { value: 5, label: "五年级" },
  { value: 6, label: "六年级" },
  { value: "custom", label: "自定义单元" },
];

const SEMESTERS: { value: Semester; label: string }[] = [
  { value: "up", label: "上册" },
  { value: "down", label: "下册" },
];

const STAR_SLOTS = [1, 2, 3] as const;

export function HomeScreen(props: HomeScreenProps) {
  const us = () => props.uiScale();

  const monsterMap = computed(() => {
    const map: Partial<Record<MonsterId, MonsterDef>> = {};
    for (const m of props.monsters()) {
      map[m.id] = m;
    }
    return map;
  });

  const getMonsterForUnit = (u: Unit): MonsterDef | undefined => {
    const byId = monsterMap()[u.bossId];
    if (byId) return byId;
    const list = props.monsters();
    return list[u.bossIndex % Math.max(1, list.length)];
  };

  const customBooks = computed(() => props.books().filter((b) => !b.builtin));

  const activeBook = computed<Book | null>(() => {
    const all = props.books();
    if (props.selectedGrade() === "custom") {
      const customs = customBooks();
      if (customs.length === 0) return null;
      return customs.find((b) => b.id === props.selectedBookId()) ?? customs[0];
    }
    const grade = props.selectedGrade();
    const sem = props.selectedSemester();
    return (
      all.find((b) => b.builtin && b.grade === grade && b.semester === sem) ??
      all.find((b) => b.id === props.selectedBookId()) ??
      all[0] ??
      null
    );
  });

  const activeUnit = computed<Unit | null>(() => {
    const b = activeBook();
    if (!b || b.units.length === 0) return null;
    return b.units.find((u) => u.id === props.selectedUnitId()) ?? b.units[0];
  });

  const activeMonster = computed<MonsterDef | undefined>(() => {
    const u = activeUnit();
    return u ? getMonsterForUnit(u) : props.monsters()[0];
  });

  const totalWrongCount = computed(() => Object.keys(props.profile().wrongWords).length);

  const unitWrongCounts = computed(() => {
    const counts: Record<string, number> = {};
    for (const rec of Object.values(props.profile().wrongWords)) {
      counts[rec.unitId] = (counts[rec.unitId] ?? 0) + 1;
    }
    return counts;
  });

  const activeUnitWrongCount = computed(() => {
    const u = activeUnit();
    return u ? (unitWrongCounts()[u.id] ?? 0) : 0;
  });

  const defeatedBossUniqueCount = computed(() => {
    const b = props.profile().bestiary;
    let count = 0;
    for (const entry of Object.values(b)) {
      if (entry && entry.defeatedCount > 0) count++;
    }
    return count;
  });

  const levelInfo = computed(() => computeLevelInfo(props.profile().xp));

  const launchCurrent = () => {
    const b = activeBook();
    const u = activeUnit();
    if (!b || !u) return;
    props.onStartBattle(b.id, u.id, props.selectedChallengeMode(), props.settings().wordCount);
  };

  return (
    <View
      testID="home-screen"
      style={{
        flex: 1,
        position: "relative",
        backgroundColor: COLORS.paperBase,
      }}
    >
      {/* Static Painterly Xuan-Paper & Distant Sumi-Ink Mountain Wash Backdrop */}
      <Canvas
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          pointerEvents: "none",
        }}
        draw={(cx, { width, height }) => {
          renderHomeInkBackdrop(cx, width, height);
        }}
      />

      <View
        style={{
          flex: 1,
          paddingTop: TITLE_BAR_HEIGHT + 8 * us(),
          paddingHorizontal: 26 * us(),
          paddingBottom: 14 * us(),
          gap: 12 * us(),
        }}
      >
        {/* ===================== EDITORIAL HERO HEADER STRIP (DE-BOXED, DIRECTLY ON XUAN PAPER) ===================== */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingBottom: 10 * us(),
            borderBottomWidth: 1,
            borderBottomColor: COLORS.inkLineStrong,
            gap: 16 * us(),
          }}
        >
          {/* Left: Vermilion LV Seal + Rank + Thin Gold XP Rule + Inline Ink Counters */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 * us(), flex: 1 }}>
            <View
              style={{
                width: 38 * us(),
                height: 38 * us(),
                borderRadius: 2 * us(),
                backgroundColor: COLORS.sealRed,
                borderBottomWidth: 2.5,
                borderBottomColor: COLORS.sealRedBevel,
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Text style={{ fontSize: 8.5 * us(), fontWeight: "900", color: "rgba(251, 247, 240, 0.85)", lineHeight: 9 * us(), fontFamily: EN_FONT }}>
                LV
              </Text>
              <Text
                testID="hero-level"
                style={{
                  fontSize: 17 * us(),
                  fontWeight: "900",
                  color: COLORS.paperCard,
                  fontFamily: EN_FONT,
                  lineHeight: 19 * us(),
                }}
              >
                {props.profile().level}
              </Text>
            </View>

            <View style={{ gap: 4 * us(), minWidth: 175 * us(), maxWidth: 235 * us(), flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 * us() }}>
                <Text
                  testID="hero-title"
                  style={{
                    fontSize: 16 * us(),
                    fontWeight: "900",
                    color: COLORS.inkDark,
                    fontFamily: CN_FONT,
                    letterSpacing: 1,
                  }}
                >
                  {levelInfo().rankTitle}
                </Text>
                <Text style={{ fontSize: 10.5 * us(), fontWeight: "700", color: COLORS.inkMuted, fontFamily: CN_FONT }}>
                  已录 {props.profile().totalWordsForged} 词
                </Text>
              </View>

              <View style={{ flexDirection: "row", alignItems: "center", gap: 7 * us() }}>
                <View
                  style={{
                    flex: 1,
                    height: 4 * us(),
                    borderRadius: 1 * us(),
                    backgroundColor: "rgba(30, 26, 23, 0.12)",
                    overflow: "hidden",
                  }}
                >
                  <View
                    style={{
                      width: `${Math.max(4, Math.round(levelInfo().progress * 100))}%`,
                      height: "100%",
                      backgroundColor: COLORS.gold,
                    }}
                  />
                </View>
                <Text
                  style={{
                    fontSize: 10 * us(),
                    fontWeight: "800",
                    color: COLORS.inkMuted,
                    fontFamily: EN_FONT,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {levelInfo().currentLevelXp}/{levelInfo().nextLevelXp}
                </Text>
              </View>
            </View>

            <View style={{ width: 1, height: 22 * us(), backgroundColor: COLORS.inkLineStrong }} />

            {/* Clean Editorial Ink Telemetry (Zero Rounded Pill Wrapper!) */}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 * us() }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 * us() }}>
                <Text style={{ fontSize: 13.5 * us(), color: COLORS.goldBright }}>★</Text>
                <Text
                  testID="hero-total-stars"
                  style={{
                    fontSize: 14.5 * us(),
                    fontWeight: "900",
                    color: COLORS.inkDark,
                    fontFamily: EN_FONT,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {props.profile().totalStars}
                </Text>
              </View>

              <View style={{ width: 1, height: 13 * us(), backgroundColor: COLORS.inkLine }} />

              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 * us() }}>
                <Text style={{ fontSize: 11 * us(), fontWeight: "700", color: COLORS.inkMuted, fontFamily: CN_FONT }}>
                  异兽
                </Text>
                <Text
                  testID="hero-boss-count"
                  style={{
                    fontSize: 13.5 * us(),
                    fontWeight: "900",
                    color: COLORS.inkDark,
                    fontFamily: EN_FONT,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {defeatedBossUniqueCount()}/10
                </Text>
              </View>

              <View style={{ width: 1, height: 13 * us(), backgroundColor: COLORS.inkLine }} />

              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 * us() }}>
                <Text style={{ fontSize: 11 * us(), fontWeight: "700", color: COLORS.inkMuted, fontFamily: CN_FONT }}>
                  墨玉
                </Text>
                <Text
                  style={{
                    fontSize: 13.5 * us(),
                    fontWeight: "900",
                    color: COLORS.gold,
                    fontFamily: EN_FONT,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {props.profile().coins}
                </Text>
              </View>
            </View>
          </View>

          {/* Right: Clean Editorial Ink Navigation Links (Zero Button Farm!) */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 * us() }}>
            <Button
              testID="btn-open-bestiary"
              onPress={() => props.onOpenBestiary()}
              style={{
                paddingHorizontal: 4 * us(),
                paddingVertical: 5 * us(),
                backgroundColor: "transparent",
                borderBottomWidth: 1.5,
                borderBottomColor: "transparent",
              }}
              hoverStyle={{ borderBottomColor: COLORS.inkDark }}
            >
              <Text style={{ fontSize: 13 * us(), fontWeight: "800", color: COLORS.inkDark, fontFamily: CN_FONT }}>
                怪兽图鉴
              </Text>
            </Button>

            <View style={{ width: 1, height: 13 * us(), backgroundColor: COLORS.inkLine }} />

            <Button
              testID="btn-open-mistakes"
              onPress={() => props.onOpenMistakes()}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5 * us(),
                paddingHorizontal: 4 * us(),
                paddingVertical: 5 * us(),
                backgroundColor: "transparent",
                borderBottomWidth: 1.5,
                borderBottomColor: "transparent",
              }}
              hoverStyle={{ borderBottomColor: COLORS.sealRed }}
            >
              <Text
                style={{
                  fontSize: 13 * us(),
                  fontWeight: "800",
                  color: totalWrongCount() > 0 ? COLORS.sealRed : COLORS.inkDark,
                  fontFamily: CN_FONT,
                }}
              >
                错词墨卷
              </Text>
              <If when={totalWrongCount() > 0}>
                <View
                  style={{
                    minWidth: 16 * us(),
                    height: 16 * us(),
                    paddingHorizontal: 4 * us(),
                    borderRadius: 2 * us(),
                    backgroundColor: COLORS.sealRed,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    testID="mistake-badge-count"
                    style={{ fontSize: 9.5 * us(), fontWeight: "900", color: COLORS.paperCard, fontFamily: EN_FONT }}
                  >
                    {totalWrongCount()}
                  </Text>
                </View>
              </If>
            </Button>

            <View style={{ width: 1, height: 13 * us(), backgroundColor: COLORS.inkLine }} />

            <Button
              testID="btn-open-import"
              onPress={() => props.onOpenImport()}
              style={{
                paddingHorizontal: 4 * us(),
                paddingVertical: 5 * us(),
                backgroundColor: "transparent",
                borderBottomWidth: 1.5,
                borderBottomColor: "transparent",
              }}
              hoverStyle={{ borderBottomColor: COLORS.gold }}
            >
              <Text style={{ fontSize: 13 * us(), fontWeight: "800", color: COLORS.inkDark, fontFamily: CN_FONT }}>
                导入词卷
              </Text>
            </Button>

            <View style={{ width: 1, height: 13 * us(), backgroundColor: COLORS.inkLine }} />

            <Button
              testID="btn-toggle-mute"
              onPress={() => props.onToggleMute()}
              style={{
                paddingHorizontal: 4 * us(),
                paddingVertical: 5 * us(),
                backgroundColor: "transparent",
              }}
              hoverStyle={{ opacity: 0.7 }}
            >
              <Text
                style={{
                  fontSize: 12 * us(),
                  fontWeight: "800",
                  color: props.settings().muted ? COLORS.inkMuted : COLORS.inkSecondary,
                  fontFamily: CN_FONT,
                }}
              >
                {props.settings().muted ? "静音" : "音效"}
              </Text>
            </Button>
          </View>
        </View>

        {/* ===================== EDITORIAL GRADE & SEMESTER RULE ===================== */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottomWidth: 1,
            borderBottomColor: COLORS.inkLine,
            paddingBottom: 2 * us(),
          }}
        >
          {/* Grade Underline Tabs (Zero Rounded Pill Boxes) */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 20 * us() }}>
            {GRADES.map((g) => {
              const active = () => props.selectedGrade() === g.value;
              return (
                <Button
                  testID={`tab-grade-${g.value}`}
                  onPress={() => props.onSelectGrade(g.value)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6 * us(),
                    paddingHorizontal: 2 * us(),
                    paddingTop: 3 * us(),
                    paddingBottom: 7 * us(),
                    backgroundColor: "transparent",
                    borderBottomWidth: 2.5,
                    borderBottomColor: active() ? COLORS.sealRed : "transparent",
                  }}
                  hoverStyle={{ opacity: 0.8 }}
                >
                  <If when={active()}>
                    <View
                      style={{
                        width: 6 * us(),
                        height: 6 * us(),
                        borderRadius: 1,
                        backgroundColor: COLORS.sealRed,
                        transform: "rotate(45deg)",
                      }}
                    />
                  </If>
                  <Text
                    style={{
                      fontSize: 14.5 * us(),
                      fontWeight: active() ? "900" : "700",
                      color: active() ? COLORS.inkDark : COLORS.inkSecondary,
                      fontFamily: CN_FONT,
                      letterSpacing: 0.8,
                    }}
                  >
                    {g.label}
                  </Text>
                  <If when={g.value === "custom" && customBooks().length > 0}>
                    <Text style={{ fontSize: 11 * us(), fontWeight: "900", color: COLORS.sealRed, fontFamily: EN_FONT }}>
                      ({customBooks().length})
                    </Text>
                  </If>
                </Button>
              );
            })}
          </View>

          {/* Semester Minimal Ink Switcher OR Custom Book Switcher */}
          <If when={props.selectedGrade() !== "custom"}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 * us(), paddingBottom: 5 * us() }}>
              <Text style={{ fontSize: 11 * us(), fontWeight: "700", color: COLORS.inkMuted, fontFamily: CN_FONT }}>
                {activeBook()?.edition ?? "天津小学 · 人教精通版"}
              </Text>

              <View style={{ width: 1, height: 12 * us(), backgroundColor: COLORS.inkLineStrong }} />

              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 * us() }}>
                {SEMESTERS.map((s) => {
                  const active = () => props.selectedSemester() === s.value;
                  return (
                    <Button
                      testID={`tab-sem-${s.value}`}
                      onPress={() => props.onSelectSemester(s.value)}
                      style={{
                        paddingHorizontal: 4 * us(),
                        paddingVertical: 2 * us(),
                        backgroundColor: "transparent",
                        borderBottomWidth: 2,
                        borderBottomColor: active() ? COLORS.sealRed : "transparent",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 13 * us(),
                          fontWeight: active() ? "900" : "700",
                          color: active() ? COLORS.sealRed : COLORS.inkSecondary,
                          fontFamily: CN_FONT,
                        }}
                      >
                        {s.label}
                      </Text>
                    </Button>
                  );
                })}
              </View>
            </View>
          </If>

          <If when={props.selectedGrade() === "custom" && customBooks().length > 0}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 * us(), paddingBottom: 5 * us() }}>
              <Each of={customBooks()}>
                {(book) => {
                  const isSel = () => activeBook()?.id === book().id;
                  return (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 * us() }}>
                      <Button
                        testID={`custom-book-${book().id}`}
                        onPress={() => props.onSelectBook(book().id)}
                        style={{
                          paddingHorizontal: 8 * us(),
                          paddingVertical: 3 * us(),
                          borderRadius: 2 * us(),
                          backgroundColor: isSel() ? COLORS.inkDark : "transparent",
                          borderWidth: 1,
                          borderColor: isSel() ? COLORS.inkDark : COLORS.inkLineStrong,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 12 * us(),
                            fontWeight: "800",
                            color: isSel() ? COLORS.paperCard : COLORS.inkDark,
                            fontFamily: CN_FONT,
                          }}
                        >
                          {book().name}
                        </Text>
                      </Button>
                      <Button
                        testID={`btn-delete-book-${book().id}`}
                        onPress={() => props.onDeleteCustomBook(book().id)}
                        style={{
                          paddingHorizontal: 5 * us(),
                          paddingVertical: 3 * us(),
                          backgroundColor: "transparent",
                        }}
                        hoverStyle={{ opacity: 0.7 }}
                      >
                        <Text style={{ fontSize: 11 * us(), fontWeight: "800", color: COLORS.sealRed }}>✕</Text>
                      </Button>
                    </View>
                  );
                }}
              </Each>
            </View>
          </If>
        </View>

        {/* ===================== CHINESE WOODBLOCK / 线装古籍 STAGE PLAQUES ===================== */}
        {/* Strict 4-Pigment Discipline: ZERO 6-color rainbow borders, ZERO pastel element pills! */}
        <Scroll style={{ flex: 1 }}>
          <If
            when={Boolean(activeBook() && (activeBook()?.units.length ?? 0) > 0)}
            else={
              <View
                style={{
                  flex: 1,
                  minHeight: 300 * us(),
                  borderRadius: 2 * us(),
                  backgroundColor: "rgba(251, 247, 240, 0.86)",
                  borderWidth: 1,
                  borderColor: COLORS.inkLineStrong,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 12 * us(),
                  padding: 32 * us(),
                }}
              >
                <Text style={{ fontSize: 18 * us(), fontWeight: "900", color: COLORS.inkDark, fontFamily: CN_FONT }}>
                  尚未导入自定义词卷
                </Text>
                <Text style={{ fontSize: 13 * us(), color: COLORS.inkSecondary, fontFamily: CN_FONT }}>
                  可直接将 .txt / .csv / .tsv / .json 词表拖拽至窗口，或点击下方按钮导入
                </Text>
                <Button
                  testID="btn-empty-import"
                  onPress={() => props.onOpenImport()}
                  style={{
                    marginTop: 6 * us(),
                    paddingHorizontal: 22 * us(),
                    paddingVertical: 10 * us(),
                    borderRadius: 2 * us(),
                    backgroundColor: COLORS.sealRed,
                    borderTopWidth: 1,
                    borderTopColor: COLORS.sealRedTop,
                    borderBottomWidth: 3.5,
                    borderBottomColor: COLORS.sealRedBevel,
                  }}
                  hoverStyle={{ backgroundColor: COLORS.sealRedHover }}
                >
                  <Text style={{ fontSize: 13.5 * us(), fontWeight: "900", color: COLORS.paperCard, fontFamily: CN_FONT }}>
                    导入自定义词卷
                  </Text>
                </Button>
              </View>
            }
          >
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 13 * us(),
                paddingBottom: 6 * us(),
              }}
            >
              <Each of={activeBook()?.units ?? []}>
                {(unit) => {
                  const isSelected = () => activeUnit()?.id === unit().id;
                  const boss = () => getMonsterForUnit(unit());
                  const elMeta = () => ELEMENT_META[boss()?.element ?? "fire"];
                  const portrait = () => {
                    const b = boss();
                    return b ? getMonsterSheetPack(b.id)?.portrait : undefined;
                  };
                  const prog = () => props.profile().unitProgress[unit().id];
                  const stars = () => prog()?.stars ?? 0;
                  const masteredCount = () => Math.min(unit().words.length, prog()?.masteredWords?.length ?? 0);
                  const masteryPct = () =>
                    unit().words.length > 0 ? Math.round((masteredCount() / unit().words.length) * 100) : 0;
                  const wrongCnt = () => unitWrongCounts()[unit().id] ?? 0;
                  const bossDefeated = () =>
                    Boolean(boss() && (props.profile().bestiary[boss()!.id]?.defeatedCount ?? 0) > 0);

                  return (
                    <View
                      testID={`unit-card-${unit().id}`}
                      onPress={() => {
                        const b = activeBook();
                        if (b) props.onSelectUnit(b.id, unit().id);
                      }}
                      style={{
                        width: "32%",
                        minWidth: 280 * us(),
                        flexGrow: 1,
                        borderRadius: 2 * us(),
                        backgroundColor: isSelected() ? COLORS.paperCardActive : "rgba(251, 247, 240, 0.92)",
                        borderWidth: 1,
                        borderColor: isSelected() ? COLORS.inkDark : "rgba(30, 26, 23, 0.2)",
                        borderLeftWidth: isSelected() ? 4 : 1,
                        borderLeftColor: isSelected() ? COLORS.sealRed : "rgba(30, 26, 23, 0.2)",
                        boxShadow: isSelected()
                          ? "0 6px 20px rgba(30, 26, 23, 0.13)"
                          : "0 2px 8px rgba(30, 26, 23, 0.05)",
                        padding: 4 * us(),
                      }}
                      hoverStyle={{
                        backgroundColor: COLORS.paperCardHover,
                        borderColor: COLORS.inkDark,
                      }}
                    >
                      {/* Traditional Woodblock Inner Hairline Frame */}
                      <View
                        style={{
                          flex: 1,
                          borderWidth: 1,
                          borderColor: "rgba(30, 26, 23, 0.09)",
                          padding: 12 * us(),
                          gap: 10 * us(),
                        }}
                      >
                        {/* Upper Row: Editorial Stage Meta + Dark Sumi-Ink Boss Medallion */}
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 * us() }}>
                          <View style={{ flex: 1, gap: 6 * us() }}>
                            {/* Carved Stage Numeral Seal + Antique Gold Stars */}
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 * us() }}>
                              <View
                                style={{
                                  width: 24 * us(),
                                  height: 22 * us(),
                                  borderRadius: 2 * us(),
                                  backgroundColor: isSelected() ? COLORS.sealRed : COLORS.inkDark,
                                  alignItems: "center",
                                  justifyContent: "center",
                                }}
                              >
                                <Text
                                  style={{
                                    fontSize: 11.5 * us(),
                                    fontWeight: "900",
                                    color: COLORS.paperCard,
                                    fontFamily: CN_FONT,
                                  }}
                                >
                                  {getStageNumeral(unit().unitNumber)}
                                </Text>
                              </View>

                              <View style={{ flexDirection: "row", gap: 2 * us() }}>
                                {STAR_SLOTS.map((s) => (
                                  <Text
                                    style={{
                                      fontSize: 14.5 * us(),
                                      fontWeight: "900",
                                      color: s <= stars() ? COLORS.goldBright : "rgba(30, 26, 23, 0.14)",
                                    }}
                                  >
                                    ★
                                  </Text>
                                ))}
                              </View>
                            </View>

                            {/* Unit Title */}
                            <View style={{ gap: 2 * us() }}>
                              <Text
                                style={{
                                  fontSize: 17 * us(),
                                  fontWeight: "900",
                                  color: COLORS.inkDark,
                                  fontFamily: CN_FONT,
                                  letterSpacing: 0.4,
                                }}
                              >
                                {unit().zhName || unit().name}
                              </Text>
                              <Text style={{ fontSize: 11 * us(), fontWeight: "700", color: COLORS.inkMuted }}>
                                Unit {unit().unitNumber} · {unit().name}
                              </Text>
                            </View>

                            {/* Tiny Square Carved Outline Stamp + Plain Ink Text (ZERO Pastel Pill!) */}
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 * us() }}>
                              <View
                                style={{
                                  width: 18 * us(),
                                  height: 18 * us(),
                                  borderRadius: 2 * us(),
                                  borderWidth: 1,
                                  borderColor: isSelected() ? COLORS.sealRed : COLORS.inkLineStrong,
                                  alignItems: "center",
                                  justifyContent: "center",
                                }}
                              >
                                <Text
                                  style={{
                                    fontSize: 10 * us(),
                                    fontWeight: "900",
                                    color: isSelected() ? COLORS.sealRed : COLORS.inkBody,
                                    fontFamily: CN_FONT,
                                  }}
                                >
                                  {elMeta().rune}
                                </Text>
                              </View>
                              <Text style={{ fontSize: 11.5 * us(), fontWeight: "800", color: COLORS.inkBody, fontFamily: CN_FONT }}>
                                {boss()?.name ?? "领主"} · {unit().words.length} 词
                              </Text>
                              <If when={wrongCnt() > 0}>
                                <Text style={{ fontSize: 10.5 * us(), fontWeight: "900", color: COLORS.sealRed, fontFamily: CN_FONT }}>
                                  (错{wrongCnt()})
                                </Text>
                              </If>
                            </View>
                          </View>

                          {/* Dark Sumi-Ink Circular Boss Medallion with Antique Gold/Ink Outer Ring */}
                          <View
                            style={{
                              width: 76 * us(),
                              height: 76 * us(),
                              borderRadius: 38 * us(),
                              backgroundColor: "#151212",
                              borderWidth: 1.5,
                              borderColor: isSelected() ? COLORS.gold : "rgba(30, 26, 23, 0.72)",
                              alignItems: "center",
                              justifyContent: "center",
                              overflow: "hidden",
                              position: "relative",
                              flexShrink: 0,
                              boxShadow: "0 4px 12px rgba(30, 26, 23, 0.2)",
                            }}
                          >
                            <If
                              when={Boolean(portrait())}
                              else={
                                <Text style={{ fontSize: 22 * us(), fontWeight: "900", color: elMeta().color, fontFamily: CN_FONT }}>
                                  {elMeta().rune}
                                </Text>
                              }
                            >
                              <Image
                                src={portrait()}
                                style={{
                                  width: 70 * us(),
                                  height: 70 * us(),
                                  objectFit: "contain",
                                }}
                              />
                            </If>
                            <If when={bossDefeated()}>
                              <View
                                style={{
                                  position: "absolute",
                                  bottom: 3 * us(),
                                  paddingHorizontal: 5 * us(),
                                  paddingVertical: 1 * us(),
                                  borderRadius: 1.5 * us(),
                                  backgroundColor: COLORS.sealRed,
                                }}
                              >
                                <Text style={{ fontSize: 8.5 * us(), fontWeight: "900", color: COLORS.paperCard, fontFamily: CN_FONT }}>
                                  已伏
                                </Text>
                              </View>
                            </If>
                          </View>
                        </View>

                        {/* Footer: Thin Gold Mastery Brush Line + Crisp Sharp-Cornered 出战 Seal */}
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 * us(), paddingTop: 2 * us() }}>
                          <View style={{ flex: 1, gap: 4 * us() }}>
                            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                              <Text style={{ fontSize: 10 * us(), fontWeight: "700", color: COLORS.inkMuted, fontFamily: CN_FONT }}>
                                熟记 {masteredCount()}/{unit().words.length}
                              </Text>
                              <Text
                                style={{
                                  fontSize: 10 * us(),
                                  fontWeight: "900",
                                  color: masteryPct() >= 80 ? COLORS.gold : COLORS.inkMuted,
                                  fontFamily: EN_FONT,
                                  fontVariant: ["tabular-nums"],
                                }}
                              >
                                {masteryPct()}%
                              </Text>
                            </View>
                            <View
                              style={{
                                height: 3.5 * us(),
                                backgroundColor: "rgba(30, 26, 23, 0.1)",
                                overflow: "hidden",
                              }}
                            >
                              <View
                                style={{
                                  width: `${masteryPct()}%`,
                                  height: "100%",
                                  backgroundColor: COLORS.gold,
                                }}
                              />
                            </View>
                          </View>

                          <Button
                            testID={`btn-quick-fight-${unit().id}`}
                            onPress={() => {
                              const b = activeBook();
                              if (!b) return;
                              props.onSelectUnit(b.id, unit().id);
                              props.onStartBattle(
                                b.id,
                                unit().id,
                                props.selectedChallengeMode(),
                                props.settings().wordCount
                              );
                            }}
                            style={{
                              paddingHorizontal: 13 * us(),
                              paddingVertical: 5 * us(),
                              borderRadius: 2 * us(),
                              backgroundColor: isSelected() ? COLORS.sealRed : COLORS.inkDark,
                              borderBottomWidth: 2,
                              borderBottomColor: isSelected() ? COLORS.sealRedBevel : "#080606",
                            }}
                            hoverStyle={{ backgroundColor: COLORS.sealRed }}
                          >
                            <Text
                              style={{
                                fontSize: 11.5 * us(),
                                fontWeight: "900",
                                color: COLORS.paperCard,
                                fontFamily: CN_FONT,
                                letterSpacing: 1,
                              }}
                            >
                              出战
                            </Text>
                          </Button>
                        </View>
                      </View>
                    </View>
                  );
                }}
              </Each>
            </View>
          </If>
        </Scroll>

        {/* ===================== EDITORIAL BOTTOM CHALLENGE STRIP (DE-BOXED, SINGULAR VERMILION CTA) ===================== */}
        <View
          testID="challenge-launch-bar"
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: 11 * us(),
            borderTopWidth: 1,
            borderTopColor: COLORS.inkLineStrong,
            gap: 16 * us(),
          }}
        >
          {/* Selected Stage Summary */}
          <View style={{ minWidth: 175 * us(), maxWidth: 240 * us(), gap: 2 * us() }}>
            <Text
              testID="selected-unit-summary"
              style={{ fontSize: 14.5 * us(), fontWeight: "900", color: COLORS.inkDark, fontFamily: CN_FONT }}
            >
              {activeUnit()
                ? `${activeBook()?.shortName ?? ""} · U${activeUnit()!.unitNumber} ${activeUnit()!.zhName}`
                : "请选择单元"}
            </Text>
            <Text style={{ fontSize: 11 * us(), fontWeight: "700", color: COLORS.inkSecondary, fontFamily: CN_FONT }}>
              镇守异兽：{activeMonster()?.name ?? "赤焰炎龙"}
            </Text>
          </View>

          {/* Clean Segmented Mode Strip + Minimal Ink Square Checkboxes (ZERO Pastel Pills!) */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 * us(), flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 * us() }}>
              {(
                [
                  { id: "mode-10", label: "10 词快战", mode: "standard" as BattleMode, count: 10 as WordCountOption },
                  { id: "mode-20", label: "20 词标准", mode: "standard" as BattleMode, count: 20 as WordCountOption },
                  { id: "mode-all", label: "全单元 Boss 战", mode: "challenge" as BattleMode, count: 999 as WordCountOption },
                ] as const
              ).map((item) => {
                const active = () =>
                  props.selectedChallengeMode() === item.mode && props.settings().wordCount === item.count;
                return (
                  <Button
                    testID={item.id}
                    onPress={() => {
                      props.onSelectChallengeMode(item.mode);
                      props.onSelectWordCount(item.count);
                    }}
                    style={{
                      paddingHorizontal: 3 * us(),
                      paddingVertical: 4 * us(),
                      backgroundColor: "transparent",
                      borderBottomWidth: 2,
                      borderBottomColor: active() ? COLORS.inkDark : "transparent",
                    }}
                    hoverStyle={{ opacity: 0.78 }}
                  >
                    <Text
                      style={{
                        fontSize: 12.5 * us(),
                        fontWeight: active() ? "900" : "700",
                        color: active() ? COLORS.inkDark : COLORS.inkMuted,
                        fontFamily: CN_FONT,
                      }}
                    >
                      {item.label}
                    </Text>
                  </Button>
                );
              })}

              <Button
                testID="mode-mistakes"
                onPress={() => props.onSelectChallengeMode("mistakes")}
                style={{
                  paddingHorizontal: 3 * us(),
                  paddingVertical: 4 * us(),
                  backgroundColor: "transparent",
                  borderBottomWidth: 2,
                  borderBottomColor:
                    props.selectedChallengeMode() === "mistakes" ? COLORS.sealRed : "transparent",
                }}
                hoverStyle={{ opacity: 0.78 }}
              >
                <Text
                  style={{
                    fontSize: 12.5 * us(),
                    fontWeight: props.selectedChallengeMode() === "mistakes" ? "900" : "700",
                    color: props.selectedChallengeMode() === "mistakes" ? COLORS.sealRed : COLORS.inkMuted,
                    fontFamily: CN_FONT,
                  }}
                >
                  只考错词{activeUnitWrongCount() > 0 ? ` (${activeUnitWrongCount()})` : ""}
                </Text>
              </Button>
            </View>

            <View style={{ width: 1, height: 18 * us(), backgroundColor: COLORS.inkLineStrong }} />

            {/* Minimal Ink Checkboxes (■ 格数 / ■ 朗读) */}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 * us() }}>
              <Button
                testID="toggle-letter-slots"
                onPress={() => props.onToggleLetterSlots()}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5 * us(),
                  paddingVertical: 4 * us(),
                  backgroundColor: "transparent",
                }}
                hoverStyle={{ opacity: 0.78 }}
              >
                <View
                  style={{
                    width: 12 * us(),
                    height: 12 * us(),
                    borderRadius: 1.5 * us(),
                    borderWidth: 1.5,
                    borderColor: props.settings().showLetterSlots ? COLORS.inkDark : COLORS.inkMuted,
                    backgroundColor: props.settings().showLetterSlots ? COLORS.inkDark : "transparent",
                  }}
                />
                <Text
                  style={{
                    fontSize: 12 * us(),
                    fontWeight: "800",
                    color: props.settings().showLetterSlots ? COLORS.inkDark : COLORS.inkMuted,
                    fontFamily: CN_FONT,
                  }}
                >
                  字母格数
                </Text>
              </Button>

              <Button
                testID="toggle-pronounce"
                onPress={() => props.onToggleAutoPronounce()}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5 * us(),
                  paddingVertical: 4 * us(),
                  backgroundColor: "transparent",
                }}
                hoverStyle={{ opacity: 0.78 }}
              >
                <View
                  style={{
                    width: 12 * us(),
                    height: 12 * us(),
                    borderRadius: 1.5 * us(),
                    borderWidth: 1.5,
                    borderColor: props.settings().autoPronounce ? COLORS.inkDark : COLORS.inkMuted,
                    backgroundColor: props.settings().autoPronounce ? COLORS.inkDark : "transparent",
                  }}
                />
                <Text
                  style={{
                    fontSize: 12 * us(),
                    fontWeight: "800",
                    color: props.settings().autoPronounce ? COLORS.inkDark : COLORS.inkMuted,
                    fontFamily: CN_FONT,
                  }}
                >
                  单词朗读
                </Text>
              </Button>
            </View>
          </View>

          {/* Singular Bold Vermilion Carved Seal CTA */}
          <Button
            testID="btn-start-battle"
            disabled={!activeUnit()}
            onPress={launchCurrent}
            style={{
              paddingHorizontal: 28 * us(),
              paddingVertical: 10.5 * us(),
              borderRadius: 3 * us(),
              backgroundColor: COLORS.sealRed,
              borderTopWidth: 1,
              borderTopColor: COLORS.sealRedTop,
              borderBottomWidth: 4,
              borderBottomColor: COLORS.sealRedBevel,
              boxShadow: "0 4px 14px rgba(184, 38, 30, 0.28)",
              flexShrink: 0,
            }}
            hoverStyle={{ backgroundColor: COLORS.sealRedHover }}
          >
            <Text
              style={{
                fontSize: 15.5 * us(),
                fontWeight: "900",
                color: COLORS.paperCard,
                letterSpacing: 2.4,
                fontFamily: CN_FONT,
              }}
            >
              开始挑战
            </Text>
          </Button>
        </View>
      </View>
    </View>
  );
}
