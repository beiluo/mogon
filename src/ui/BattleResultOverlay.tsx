import { Image, Scroll, Text, View } from "nsh";
import { Button } from "nsh/base";
import { getMonsterSheetPack } from "../assets/monsters/sheets";
import { computeLevelInfo } from "../data/storage";
import type { BattleSummary, MonsterDef, PlayerProfile } from "../types";
import { CN_FONT, COLORS, ELEMENT_META, EN_FONT, formatDuration, TITLE_BAR_HEIGHT } from "./theme";

export interface BattleResultOverlayProps {
  summary: () => BattleSummary | null;
  monster: () => MonsterDef | undefined;
  profile: () => PlayerProfile;
  unitLabel: () => string;
  uiScale: () => number;
  leveledUp: () => boolean;
  prevLevel: () => number;
  newLevel: () => number;
  newlyUnlockedBoss: () => boolean;
  hasNextUnit: () => boolean;
  onPracticeMistakes: () => void;
  onRetry: () => void;
  onNextUnit: () => void;
  onReturnHome: () => void;
}

const STAR_SLOTS = [1, 2, 3] as const;

export function BattleResultOverlay(props: BattleResultOverlayProps) {
  const us = () => props.uiScale();
  const s = () => props.summary();
  const el = () => ELEMENT_META[props.monster()?.element ?? "fire"];
  const portrait = () => {
    const m = props.monster();
    return m ? getMonsterSheetPack(m.id)?.portrait : undefined;
  };
  const levelInfo = () => computeLevelInfo(props.profile().xp);

  return (
    <If when={Boolean(s())}>
      <View
        testID="battle-result-overlay"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "rgba(14, 11, 10, 0.78)",
          backdropFilter: "blur(5px)",
          paddingTop: TITLE_BAR_HEIGHT + 16 * us(),
          paddingHorizontal: 24 * us(),
          paddingBottom: 20 * us(),
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {/* Xuan-Paper Woodblock Scroll Plaque (Sharp 2px Corners, Strict 4-Pigment Palette) */}
        <View
          style={{
            width: "100%",
            maxWidth: 790 * us(),
            maxHeight: "94%",
            borderRadius: 2 * us(),
            backgroundColor: COLORS.paperCard,
            borderWidth: 1.5,
            borderColor: COLORS.paperDarkTrim,
            boxShadow: "0 28px 80px rgba(0, 0, 0, 0.72)",
            overflow: "hidden",
          }}
        >
          {/* Top Sumi-Ink Scroll Roller */}
          <View
            style={{
              height: 9 * us(),
              backgroundColor: COLORS.paperDarkTrim,
              borderBottomWidth: 2,
              borderBottomColor: s()!.victory ? COLORS.gold : COLORS.sealRed,
            }}
          />

          <View style={{ padding: 22 * us(), gap: 15 * us() }}>
            {/* ===================== TOP BAND: INK MEDALLION + VERMILION SEAL + HEADLINE + STARS ===================== */}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 18 * us() }}>
              {/* Dark Sumi-Ink Boss Medallion with Vermilion Square Stamp */}
              <View
                style={{
                  width: 94 * us(),
                  height: 94 * us(),
                  borderRadius: 47 * us(),
                  backgroundColor: "#151212",
                  borderWidth: 2,
                  borderColor: COLORS.inkDark,
                  alignItems: "center",
                  justifyContent: "center",
                  position: "relative",
                  overflow: "hidden",
                  flexShrink: 0,
                }}
              >
                <If
                  when={Boolean(portrait())}
                  else={
                    <Text style={{ fontSize: 32 * us(), fontWeight: "900", color: el().color, fontFamily: CN_FONT }}>
                      {el().rune}
                    </Text>
                  }
                >
                  <Image
                    src={portrait()}
                    style={{
                      width: 86 * us(),
                      height: 86 * us(),
                      objectFit: "contain",
                    }}
                  />
                </If>

                {/* Traditional Tilted Vermilion Seal */}
                <View
                  style={{
                    position: "absolute",
                    bottom: 7 * us(),
                    right: 4 * us(),
                    paddingHorizontal: 6 * us(),
                    paddingVertical: 1.5 * us(),
                    borderRadius: 2 * us(),
                    backgroundColor: s()!.victory ? COLORS.sealRed : "#3B332E",
                    borderWidth: 1,
                    borderColor: s()!.victory ? "#F4B4B0" : COLORS.inkMuted,
                    transform: "rotate(-9deg)",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 9.5 * us(),
                      fontWeight: "900",
                      color: COLORS.paperCard,
                      letterSpacing: 1.2,
                      fontFamily: CN_FONT,
                    }}
                  >
                    {s()!.victory ? "已降伏" : "待再战"}
                  </Text>
                </View>
              </View>

              {/* Monumental Sumi-Ink Headline & Lore */}
              <View style={{ flex: 1, gap: 4 * us() }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 * us() }}>
                  <Text
                    style={{
                      fontSize: 11 * us(),
                      fontWeight: "900",
                      letterSpacing: 1.8 * us(),
                      color: s()!.victory ? COLORS.sealRed : COLORS.inkSecondary,
                      fontFamily: CN_FONT,
                    }}
                  >
                    {s()!.victory ? "墨战告捷" : "暂避锋芒"}
                  </Text>
                  <Text style={{ fontSize: 11 * us(), color: COLORS.inkLineStrong }}>|</Text>
                  <Text style={{ fontSize: 11.5 * us(), fontWeight: "700", color: COLORS.inkSecondary, fontFamily: CN_FONT }}>
                    {props.unitLabel()}
                  </Text>
                </View>

                <Text
                  testID="result-headline"
                  style={{
                    fontSize: 26 * us(),
                    lineHeight: 32 * us(),
                    fontWeight: "900",
                    color: COLORS.inkDark,
                    fontFamily: CN_FONT,
                    letterSpacing: 0.8,
                  }}
                >
                  {s()!.victory
                    ? `${props.monster()?.name ?? "守护异兽"} · 讨伐告捷`
                    : `${props.monster()?.name ?? "守护异兽"} · 待再战`}
                </Text>

                <Text style={{ fontSize: 12 * us(), lineHeight: 17 * us(), color: COLORS.inkSecondary, fontFamily: CN_FONT }}>
                  {s()!.victory
                    ? `“${props.monster()?.defeatLine ?? "笔落惊风雨，你的英文墨攻无懈可击！"}”`
                    : "“先温习错词墨卷，整装再战必能降伏此兽！”"}
                </Text>
              </View>

              {/* Sculpted Antique Gold Stars */}
              <View style={{ alignItems: "flex-end", gap: 3 * us(), flexShrink: 0 }}>
                <View style={{ flexDirection: "row", gap: 3 * us() }}>
                  {STAR_SLOTS.map((slot) => (
                    <Text
                      style={{
                        fontSize: 34 * us(),
                        fontWeight: "900",
                        color: slot <= s()!.stars ? COLORS.goldBright : "rgba(30, 26, 23, 0.13)",
                        lineHeight: 36 * us(),
                      }}
                    >
                      ★
                    </Text>
                  ))}
                </View>
                <Text style={{ fontSize: 11 * us(), fontWeight: "700", color: COLORS.inkMuted, fontFamily: CN_FONT }}>
                  首次默对 {s()!.cleanCount} / {s()!.totalWords} 词
                </Text>
              </View>
            </View>

            {/* ===================== INLINE XP & INK-JADE REWARD LINE (NO PILL BOXES) ===================== */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingVertical: 8 * us(),
                borderTopWidth: 1,
                borderColor: COLORS.inkLine,
                gap: 16 * us(),
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 * us(), flex: 1 }}>
                <Text
                  style={{
                    fontSize: 13 * us(),
                    fontWeight: "900",
                    color: COLORS.inkDark,
                    fontFamily: EN_FONT,
                  }}
                >
                  {props.leveledUp()
                    ? `LV.${props.prevLevel()} → LV.${props.newLevel()}`
                    : `LV.${levelInfo().level}`}
                </Text>
                <If when={props.leveledUp()}>
                  <View
                    testID="badge-level-up"
                    style={{
                      paddingHorizontal: 5 * us(),
                      paddingVertical: 1 * us(),
                      borderRadius: 2 * us(),
                      backgroundColor: COLORS.sealRed,
                    }}
                  >
                    <Text style={{ fontSize: 9.5 * us(), fontWeight: "900", color: COLORS.paperCard, fontFamily: CN_FONT }}>
                      晋升
                    </Text>
                  </View>
                </If>

                <View
                  style={{
                    flex: 1,
                    height: 6 * us(),
                    borderRadius: 1 * us(),
                    backgroundColor: COLORS.paperWash,
                    overflow: "hidden",
                  }}
                >
                  <View
                    style={{
                      width: `${Math.max(5, Math.round(levelInfo().progress * 100))}%`,
                      height: "100%",
                      backgroundColor: COLORS.gold,
                    }}
                  />
                </View>

                <Text
                  style={{
                    fontSize: 10.5 * us(),
                    fontWeight: "800",
                    color: COLORS.inkMuted,
                    fontFamily: EN_FONT,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {levelInfo().currentLevelXp}/{levelInfo().nextLevelXp}
                </Text>
              </View>

              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 * us(), flexShrink: 0 }}>
                <Text style={{ fontSize: 12.5 * us(), fontWeight: "900", color: COLORS.gold, fontFamily: CN_FONT }}>
                  +{s()!.xpEarned} 阅历
                </Text>
                <Text style={{ fontSize: 11 * us(), color: COLORS.inkLineStrong }}>·</Text>
                <Text style={{ fontSize: 12 * us(), fontWeight: "800", color: COLORS.inkBody, fontFamily: CN_FONT }}>
                  +{s()!.coinsEarned} 墨玉
                </Text>
                <If when={s()!.victory}>
                  <Text style={{ fontSize: 11 * us(), color: COLORS.inkLineStrong }}>·</Text>
                  <Text
                    testID="badge-boss-captured"
                    style={{ fontSize: 11.5 * us(), fontWeight: "900", color: COLORS.sealRed, fontFamily: CN_FONT }}
                  >
                    {props.newlyUnlockedBoss() ? "图鉴新收录" : "图鉴已收录"}
                  </Text>
                </If>
              </View>
            </View>

            {/* ===================== CARVED HORIZONTAL PAPER TELEMETRY LEDGER ===================== */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                borderTopWidth: 1,
                borderBottomWidth: 1,
                borderColor: COLORS.inkLineStrong,
                paddingVertical: 12 * us(),
              }}
            >
              <View style={{ flex: 1, alignItems: "center", gap: 3 * us() }}>
                <Text
                  testID="result-accuracy"
                  style={{
                    fontSize: 27 * us(),
                    lineHeight: 29 * us(),
                    fontWeight: "900",
                    color: COLORS.inkDark,
                    fontFamily: EN_FONT,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {s()!.accuracy}%
                </Text>
                <Text style={{ fontSize: 10.5 * us(), fontWeight: "700", color: COLORS.inkSecondary, fontFamily: CN_FONT }}>
                  正确率
                </Text>
              </View>

              <View style={{ width: 1, height: 30 * us(), backgroundColor: COLORS.inkLine }} />

              <View style={{ flex: 1, alignItems: "center", gap: 3 * us() }}>
                <Text
                  testID="result-combo"
                  style={{
                    fontSize: 27 * us(),
                    lineHeight: 29 * us(),
                    fontWeight: "900",
                    color: COLORS.gold,
                    fontFamily: EN_FONT,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  ×{s()!.maxCombo}
                </Text>
                <Text style={{ fontSize: 10.5 * us(), fontWeight: "700", color: COLORS.inkSecondary, fontFamily: CN_FONT }}>
                  最高连击
                </Text>
              </View>

              <View style={{ width: 1, height: 30 * us(), backgroundColor: COLORS.inkLine }} />

              <View style={{ flex: 1, alignItems: "center", gap: 3 * us() }}>
                <Text
                  testID="result-time"
                  style={{
                    fontSize: 27 * us(),
                    lineHeight: 29 * us(),
                    fontWeight: "900",
                    color: COLORS.inkDark,
                    fontFamily: EN_FONT,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {formatDuration(s()!.durationSec)}
                </Text>
                <Text style={{ fontSize: 10.5 * us(), fontWeight: "700", color: COLORS.inkSecondary, fontFamily: CN_FONT }}>
                  用时
                </Text>
              </View>

              <View style={{ width: 1, height: 30 * us(), backgroundColor: COLORS.inkLine }} />

              <View style={{ flex: 1, alignItems: "center", gap: 3 * us() }}>
                <Text
                  testID="result-score"
                  style={{
                    fontSize: 27 * us(),
                    lineHeight: 29 * us(),
                    fontWeight: "900",
                    color: COLORS.sealRed,
                    fontFamily: EN_FONT,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {s()!.score}
                </Text>
                <Text style={{ fontSize: 10.5 * us(), fontWeight: "700", color: COLORS.inkSecondary, fontFamily: CN_FONT }}>
                  得分
                </Text>
              </View>
            </View>

            {/* ===================== LINED XUAN-PAPER MISTAKE COPY LEDGER ===================== */}
            <View style={{ gap: 8 * us() }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 12 * us(), fontWeight: "900", color: COLORS.inkDark, fontFamily: CN_FONT }}>
                  本卷错词复盘 ({s()!.missedWords.length})
                </Text>
                <If when={s()!.missedWords.length > 0}>
                  <Text style={{ fontSize: 10.5 * us(), color: COLORS.sealRed, fontWeight: "800", fontFamily: CN_FONT }}>
                    已自动记入错词墨卷
                  </Text>
                </If>
              </View>

              <If
                when={s()!.missedWords.length > 0}
                else={
                  <View
                    style={{
                      paddingVertical: 10 * us(),
                      alignItems: "center",
                      borderTopWidth: 1,
                      borderBottomWidth: 1,
                      borderColor: COLORS.inkLine,
                    }}
                  >
                    <Text style={{ fontSize: 13 * us(), fontWeight: "900", color: COLORS.gold, fontFamily: CN_FONT, letterSpacing: 1.4 }}>
                      全卷零失误 · 落笔无瑕
                    </Text>
                  </View>
                }
              >
                <Scroll style={{ maxHeight: 132 * us() }}>
                  <View style={{ borderTopWidth: 1, borderColor: COLORS.inkLine }}>
                    <Each of={s()!.missedWords}>
                      {(w) => (
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "space-between",
                            paddingHorizontal: 10 * us(),
                            paddingVertical: 7 * us(),
                            borderLeftWidth: 2.5,
                            borderLeftColor: COLORS.sealRed,
                            borderBottomWidth: 1,
                            borderBottomColor: COLORS.inkLine,
                          }}
                        >
                          <Text style={{ fontSize: 13 * us(), fontWeight: "700", color: COLORS.inkBody, fontFamily: CN_FONT }}>
                            {w().zh}
                          </Text>
                          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 * us() }}>
                            <Text style={{ fontSize: 14 * us(), fontWeight: "900", color: COLORS.inkDark }}>
                              {w().en}
                            </Text>
                            <If when={Boolean(w().phonetic)}>
                              <Text style={{ fontSize: 11.5 * us(), color: COLORS.inkMuted }}>{w().phonetic}</Text>
                            </If>
                          </View>
                        </View>
                      )}
                    </Each>
                  </View>
                </Scroll>
              </If>
            </View>

            {/* ===================== WOODBLOCK ACTION ROW ===================== */}
            <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 10 * us() }}>
              <Button
                testID="btn-result-home"
                onPress={() => props.onReturnHome()}
                style={{
                  paddingHorizontal: 14 * us(),
                  paddingVertical: 9 * us(),
                  borderRadius: 2 * us(),
                  backgroundColor: "transparent",
                  borderWidth: 1,
                  borderColor: COLORS.inkLineStrong,
                }}
                hoverStyle={{ backgroundColor: COLORS.paperWash }}
              >
                <Text style={{ fontSize: 12.5 * us(), fontWeight: "800", color: COLORS.inkDark, fontFamily: CN_FONT }}>
                  返回墨卷地图
                </Text>
              </Button>

              <Button
                testID="btn-retry-battle"
                onPress={() => props.onRetry()}
                style={{
                  paddingHorizontal: 15 * us(),
                  paddingVertical: 9 * us(),
                  borderRadius: 2 * us(),
                  backgroundColor: COLORS.inkDark,
                  borderBottomWidth: 3,
                  borderBottomColor: "#080606",
                }}
                hoverStyle={{ backgroundColor: "#332C28" }}
              >
                <Text style={{ fontSize: 12.5 * us(), fontWeight: "800", color: COLORS.paperCard, fontFamily: CN_FONT }}>
                  再来一轮 (R)
                </Text>
              </Button>

              <If when={s()!.missedWords.length > 0}>
                <Button
                  testID="btn-practice-mistakes"
                  onPress={() => props.onPracticeMistakes()}
                  style={{
                    paddingHorizontal: 16 * us(),
                    paddingVertical: 9 * us(),
                    borderRadius: 2 * us(),
                    backgroundColor: COLORS.paperWash,
                    borderWidth: 1,
                    borderColor: COLORS.sealRed,
                    borderBottomWidth: 3,
                    borderBottomColor: COLORS.sealRedBevel,
                  }}
                  hoverStyle={{ backgroundColor: COLORS.sealRedSoft }}
                >
                  <Text style={{ fontSize: 12.5 * us(), fontWeight: "900", color: COLORS.sealRed, fontFamily: CN_FONT }}>
                    再战错词 ({s()!.missedWords.length})
                  </Text>
                </Button>
              </If>

              <If when={s()!.victory && props.hasNextUnit()}>
                <Button
                  testID="btn-next-stage"
                  onPress={() => props.onNextUnit()}
                  style={{
                    paddingHorizontal: 22 * us(),
                    paddingVertical: 9.5 * us(),
                    borderRadius: 2 * us(),
                    backgroundColor: COLORS.sealRed,
                    borderTopWidth: 1,
                    borderTopColor: COLORS.sealRedTop,
                    borderBottomWidth: 4,
                    borderBottomColor: COLORS.sealRedBevel,
                  }}
                  hoverStyle={{ backgroundColor: COLORS.sealRedHover }}
                >
                  <Text style={{ fontSize: 13.5 * us(), fontWeight: "900", color: COLORS.paperCard, fontFamily: CN_FONT, letterSpacing: 1 }}>
                    下一关 (Enter)
                  </Text>
                </Button>
              </If>
            </View>
          </View>

          {/* Bottom Sumi-Ink Scroll Roller */}
          <View style={{ height: 7 * us(), backgroundColor: COLORS.paperDarkTrim }} />
        </View>
      </View>
    </If>
  );
}
