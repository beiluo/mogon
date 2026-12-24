import { Text, View } from "nsh";
import { Button } from "nsh/base";
import type { BattleHudSnapshot as BaseBattleHudSnapshot, MonsterDef } from "../types";
import { CN_FONT, COLORS, ELEMENT_META, EN_FONT, TITLE_BAR_HEIGHT } from "./theme";

export interface ExtendedBattleHudSnapshot extends BaseBattleHudSnapshot {
  energy?: number;
  maxEnergy?: number;
  frozenMs?: number;
  banner?: string;
  canCastFreeze?: boolean;
  canCastThunder?: boolean;
  canCastInferno?: boolean;
}

export interface BattleHudProps {
  hud: () => ExtendedBattleHudSnapshot;
  monster: () => MonsterDef | undefined;
  uiScale: () => number;
  showPhonetic: () => boolean;
  muted: () => boolean;
  onQuitToHome: () => void;
  onSpeakWord: () => void;
  onTogglePhonetic: () => void;
  onToggleMute: () => void;
  onSkillFreeze: () => void;
  onSkillThunder: () => void;
  onSkillInferno: () => void;
  onRevealAnswer: () => void;
}

const ENERGY_SLOTS = [1, 2, 3] as const;

export function BattleHud(props: BattleHudProps) {
  const us = () => props.uiScale();

  const isFighting = () => {
    const p = props.hud().phase;
    return p === "intro" || p === "fighting" || p === "word_clear";
  };

  const elMeta = () => ELEMENT_META[props.monster()?.element ?? "fire"];

  const hpPct = () => {
    const h = props.hud();
    if (h.monsterMaxHp <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round((h.monsterHp / h.monsterMaxHp) * 100)));
  };

  const chargePct = () => {
    const c = props.hud().bossAttackCharge;
    return Math.max(0, Math.min(100, Math.round(c * 100)));
  };

  const energy = () => props.hud().energy ?? props.hud().skill.charge ?? 0;
  const maxEnergy = () => props.hud().maxEnergy ?? props.hud().skill.maxCharge ?? 3;
  const canFreeze = () => props.hud().canCastFreeze ?? energy() >= 2;
  const canThunder = () => props.hud().canCastThunder ?? energy() >= 1;
  const canInferno = () => props.hud().canCastInferno ?? energy() >= 3;

  const freezeSec = () => {
    const h = props.hud();
    if (typeof h.frozenMs === "number" && h.frozenMs > 0) {
      return Math.ceil(h.frozenMs / 1000);
    }
    return Math.ceil(h.skill.freezeRemainingSec ?? 0);
  };

  const heartIndices = () => {
    const max = Math.max(1, props.hud().playerMaxHearts || 4);
    const arr: number[] = [];
    for (let i = 1; i <= max; i++) arr.push(i);
    return arr;
  };

  const paddedScore = () => String(props.hud().score).padStart(5, "0");

  // Strictly locked single-row geometry: 0.000px height shift from 0/3 to 3/3 energy
  const dockHeight = () => Math.round(64 * us());
  const plaqueHeight = () => Math.round(38 * us());

  return (
    <If when={isFighting()}>
      <View
        testID="battle-hud"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          pointerEvents: "box-none",
        }}
      >
        {/* ===================== DE-BOXED MINIMAL MARTIAL TOP BAR ===================== */}
        <View
          style={{
            paddingTop: TITLE_BAR_HEIGHT + 10 * us(),
            paddingHorizontal: 22 * us(),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16 * us(),
            pointerEvents: "box-none",
          }}
        >
          {/* Left: Clean Borderless Return + Hairline + Vermilion Seal + Floating Boss Name */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 * us(), minWidth: 230 * us(), flexShrink: 0 }}>
            <Button
              testID="btn-back-home"
              onPress={() => props.onQuitToHome()}
              style={{
                paddingHorizontal: 4 * us(),
                paddingVertical: 4 * us(),
                backgroundColor: "transparent",
              }}
              hoverStyle={{ opacity: 0.72 }}
            >
              <Text style={{ fontSize: 12.5 * us(), fontWeight: "800", color: COLORS.battleParchment, fontFamily: CN_FONT }}>
                ← 返卷
              </Text>
            </Button>

            <View style={{ width: 1, height: 18 * us(), backgroundColor: COLORS.battleBorder }} />

            <View style={{ flexDirection: "row", alignItems: "center", gap: 9 * us() }}>
              {/* Crisp Square Vermilion Seal */}
              <View
                style={{
                  width: 24 * us(),
                  height: 24 * us(),
                  borderRadius: 2 * us(),
                  backgroundColor: COLORS.sealRed,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: 12 * us(), fontWeight: "900", color: COLORS.battleIvory, fontFamily: CN_FONT }}>
                  {elMeta().rune}
                </Text>
              </View>
              <View style={{ gap: 1 * us() }}>
                <Text
                  testID="battle-boss-name"
                  style={{
                    fontSize: 14.5 * us(),
                    fontWeight: "900",
                    color: COLORS.battleIvory,
                    fontFamily: CN_FONT,
                    letterSpacing: 0.8,
                  }}
                >
                  {props.hud().monsterName}
                </Text>
                <Text style={{ fontSize: 10.5 * us(), fontWeight: "700", color: COLORS.battleMuted, fontFamily: CN_FONT }}>
                  {props.hud().unitCode} · {props.hud().unitName}
                </Text>
              </View>
            </View>
          </View>

          {/* Center: Clean Razor-Sharp Boss HP Gauge (No Boxy Tags) */}
          <View style={{ flex: 1, maxWidth: 440 * us(), gap: 5 * us(), pointerEvents: "none" }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 10 * us() }}>
                <Text
                  style={{
                    fontSize: 10.5 * us(),
                    fontWeight: "900",
                    letterSpacing: 2 * us(),
                    color: COLORS.battleParchment,
                    fontFamily: EN_FONT,
                  }}
                >
                  BOSS HP
                </Text>
                <If when={props.hud().monsterRage}>
                  <Text style={{ fontSize: 10.5 * us(), fontWeight: "900", color: COLORS.sealRedTop, fontFamily: CN_FONT, letterSpacing: 1 }}>
                    · 狂暴
                  </Text>
                </If>
                <If when={props.hud().bossFrozen}>
                  <Text
                    testID="badge-boss-frozen"
                    style={{ fontSize: 10.5 * us(), fontWeight: "900", color: COLORS.martialFrostLight, fontFamily: CN_FONT, letterSpacing: 0.8 }}
                  >
                    · 冰封 {freezeSec()}s
                  </Text>
                </If>
              </View>

              <Text
                testID="battle-boss-hp"
                style={{
                  fontSize: 12.5 * us(),
                  fontWeight: "900",
                  color: COLORS.battleIvory,
                  fontFamily: EN_FONT,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {props.hud().monsterHp} / {props.hud().monsterMaxHp}
              </Text>
            </View>

            {/* Razor-Sharp Forged Ink HP Line */}
            <View
              style={{
                height: 8 * us(),
                borderRadius: 1 * us(),
                backgroundColor: "rgba(235, 220, 196, 0.1)",
                borderBottomWidth: 1,
                borderBottomColor: "rgba(235, 220, 196, 0.22)",
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  width: `${hpPct()}%`,
                  height: "100%",
                  backgroundImage: props.hud().bossFrozen
                    ? "linear-gradient(90deg, #246E8A 0%, #65BBD6 100%)"
                    : "linear-gradient(90deg, #9C1E18 0%, #C82822 72%, #D49A3A 100%)",
                }}
              />
            </View>
          </View>

          {/* Right: Pure Sculptural Score + Combo + Borderless Audio Toggle */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 * us(), minWidth: 230 * us(), justifyContent: "flex-end", flexShrink: 0 }}>
            <If when={props.hud().feverActive}>
              <Text
                testID="badge-fever"
                style={{
                  fontSize: 11.5 * us(),
                  fontWeight: "900",
                  color: COLORS.goldBright,
                  fontFamily: CN_FONT,
                  letterSpacing: 1.2,
                }}
              >
                泼墨 ×2
              </Text>
            </If>

            <View style={{ alignItems: "flex-end", gap: 1 * us() }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 * us() }}>
                <Text
                  testID="battle-combo"
                  style={{
                    fontSize: 14.5 * us(),
                    fontWeight: "900",
                    color: props.hud().combo >= 3 ? COLORS.sealRedTop : COLORS.battleMuted,
                    fontFamily: EN_FONT,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  ×{props.hud().combo}
                </Text>
                <Text
                  testID="battle-score"
                  style={{
                    fontSize: 20 * us(),
                    lineHeight: 22 * us(),
                    fontWeight: "900",
                    color: COLORS.battleIvory,
                    fontFamily: EN_FONT,
                    fontVariant: ["tabular-nums"],
                    letterSpacing: 0.6,
                  }}
                >
                  {paddedScore()}
                </Text>
              </View>
              <Text style={{ fontSize: 10 * us(), fontWeight: "700", color: COLORS.battleMuted, fontFamily: EN_FONT }}>
                {Math.min(props.hud().wordIndex + 1, Math.max(1, props.hud().queueLength))} / {Math.max(1, props.hud().queueLength)}
              </Text>
            </View>

            <View style={{ width: 1, height: 18 * us(), backgroundColor: COLORS.battleBorder }} />

            <Button
              testID="btn-battle-mute"
              onPress={() => props.onToggleMute()}
              style={{
                paddingHorizontal: 4 * us(),
                paddingVertical: 4 * us(),
                backgroundColor: "transparent",
              }}
              hoverStyle={{ opacity: 0.72 }}
            >
              <Text style={{ fontSize: 11.5 * us(), fontWeight: "800", color: props.muted() ? COLORS.battleMuted : COLORS.battleParchment, fontFamily: CN_FONT }}>
                {props.muted() ? "静音" : "音效"}
              </Text>
            </Button>
          </View>
        </View>

        {/* ===================== FLOATING CALLIGRAPHIC PROMPT (ZERO PILL BOXES!) ===================== */}
        <View
          style={{
            marginTop: 8 * us(),
            alignItems: "center",
            pointerEvents: "box-none",
          }}
        >
          <If when={Boolean(props.hud().currentWord)}>
            <View
              testID="battle-prompt-card"
              style={{
                paddingHorizontal: 26 * us(),
                paddingTop: 2 * us(),
                paddingBottom: 6 * us(),
                alignItems: "center",
                gap: 5 * us(),
              }}
            >
              {/* Row 1: Retry Stamp + Monumental Ivory Chinese Meaning + Plain Muted POS */}
              <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 10 * us() }}>
                <If when={props.hud().isRetryWord}>
                  <View
                    testID="badge-retry-word"
                    style={{
                      paddingHorizontal: 5 * us(),
                      paddingVertical: 1 * us(),
                      borderRadius: 2 * us(),
                      backgroundColor: COLORS.sealRed,
                    }}
                  >
                    <Text style={{ fontSize: 9.5 * us(), fontWeight: "900", color: COLORS.battleIvory, fontFamily: CN_FONT }}>
                      重考
                    </Text>
                  </View>
                </If>

                <Text
                  testID="battle-zh-prompt"
                  style={{
                    fontSize: 32 * us(),
                    lineHeight: 40 * us(),
                    fontWeight: "900",
                    color: COLORS.battleIvory,
                    fontFamily: CN_FONT,
                    letterSpacing: 1.4 * us(),
                  }}
                >
                  {props.hud().currentWord?.zh ?? ""}
                </Text>

                <If when={Boolean(props.hud().currentWord?.hint)}>
                  <Text
                    style={{
                      fontSize: 12 * us(),
                      lineHeight: 18 * us(),
                      fontWeight: "700",
                      color: COLORS.battleMuted,
                      fontFamily: CN_FONT,
                    }}
                  >
                    {props.hud().currentWord?.hint}
                  </Text>
                </If>
              </View>

              {/* Vermilion Brush-Stroke Underline */}
              <View
                style={{
                  width: 148 * us(),
                  height: 2.5 * us(),
                  borderRadius: 2,
                  backgroundImage: props.hud().copyMode
                    ? "linear-gradient(90deg, rgba(200,148,50,0) 0%, #C89432 22%, #C89432 78%, rgba(200,148,50,0) 100%)"
                    : `linear-gradient(90deg, rgba(184,38,30,0) 0%, ${COLORS.sealRed} 20%, ${elMeta().color} 80%, rgba(184,38,30,0) 100%)`,
                }}
              />

              {/* Row 2: Clean Borderless Inline Phonetic · 朗读 · 音标 + Copy-Mode Answer */}
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 * us(), minHeight: 22 * us() }}>
                <If when={props.showPhonetic() && Boolean(props.hud().currentWord?.phonetic)}>
                  <Text
                    testID="battle-phonetic"
                    style={{
                      fontSize: 13.5 * us(),
                      lineHeight: 22 * us(),
                      fontWeight: "700",
                      color: COLORS.battleParchment,
                    }}
                  >
                    {props.hud().currentWord?.phonetic}
                  </Text>
                  <Text style={{ fontSize: 11 * us(), color: "rgba(235, 220, 196, 0.25)" }}>·</Text>
                </If>

                <Button
                  testID="btn-speak-word"
                  onPress={() => props.onSpeakWord()}
                  style={{ paddingHorizontal: 3 * us(), paddingVertical: 1 * us(), backgroundColor: "transparent" }}
                  hoverStyle={{ opacity: 0.7 }}
                >
                  <Text style={{ fontSize: 11.5 * us(), lineHeight: 18 * us(), fontWeight: "800", color: COLORS.battleParchment, fontFamily: CN_FONT }}>
                    朗读
                  </Text>
                </Button>

                <Text style={{ fontSize: 11 * us(), color: "rgba(235, 220, 196, 0.25)" }}>·</Text>

                <Button
                  testID="btn-toggle-phonetic"
                  onPress={() => props.onTogglePhonetic()}
                  style={{ paddingHorizontal: 3 * us(), paddingVertical: 1 * us(), backgroundColor: "transparent" }}
                  hoverStyle={{ opacity: 0.7 }}
                >
                  <Text style={{ fontSize: 11 * us(), lineHeight: 18 * us(), fontWeight: "700", color: COLORS.battleMuted, fontFamily: CN_FONT }}>
                    {props.showPhonetic() ? "藏音标" : "显音标"}
                  </Text>
                </Button>

                <If when={props.hud().copyMode}>
                  <Text style={{ fontSize: 11 * us(), color: "rgba(235, 220, 196, 0.25)" }}>·</Text>
                  <View
                    testID="copy-mode-answer"
                    style={{ flexDirection: "row", alignItems: "baseline", gap: 6 * us() }}
                  >
                    <Text style={{ fontSize: 11 * us(), lineHeight: 18 * us(), fontWeight: "800", color: COLORS.goldBright, fontFamily: CN_FONT }}>
                      跟打强化
                    </Text>
                    <Text style={{ fontSize: 14.5 * us(), lineHeight: 19 * us(), fontWeight: "900", color: COLORS.battleIvory, letterSpacing: 1.2 }}>
                      {props.hud().currentWord?.en ?? ""}
                    </Text>
                  </View>
                </If>
              </View>
            </View>
          </If>

          {/* Quiet floating status line (borderless, suppressed in copyMode) */}
          <If when={Boolean(props.hud().statusMessage) && !props.hud().copyMode}>
            <Text
              testID="battle-status-msg"
              style={{
                marginTop: 2 * us(),
                fontSize: 11 * us(),
                lineHeight: 16 * us(),
                fontWeight: "800",
                color: COLORS.goldBright,
                fontFamily: CN_FONT,
                pointerEvents: "none",
              }}
            >
              {props.hud().statusMessage}
            </Text>
          </If>
        </View>

        {/* ===================== STRICT FIXED-HEIGHT EDGE-TO-EDGE INK WASH HOTBAR ===================== */}
        {/* Height strictly locked at Math.round(64 * us()); flexWrap: "nowrap"; overflow: "hidden" */}
        <View
          testID="battle-bottom-dock"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: dockHeight(),
            flexDirection: "row",
            flexWrap: "nowrap",
            overflow: "hidden",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 22 * us(),
            backgroundColor: COLORS.battleDock,
            borderTopWidth: 1,
            borderTopColor: props.hud().bossFrozen ? COLORS.martialFrost : "rgba(235, 220, 196, 0.13)",
            gap: 12 * us(),
          }}
        >
          {/* Left: Hearts + Boss Threat Charge (Fixed Widths, Borderless) */}
          <View style={{ flexDirection: "row", flexWrap: "nowrap", alignItems: "center", gap: 16 * us(), flexShrink: 0 }}>
            <View style={{ width: 92 * us(), gap: 2 * us(), flexShrink: 0 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 10 * us(), fontWeight: "800", color: COLORS.battleMuted, fontFamily: CN_FONT }}>
                  心血
                </Text>
                <Text
                  testID="battle-hearts-text"
                  style={{ fontSize: 10.5 * us(), fontWeight: "900", color: COLORS.battleParchment, fontFamily: EN_FONT, fontVariant: ["tabular-nums"] }}
                >
                  {props.hud().playerHearts}/{props.hud().playerMaxHearts}
                </Text>
              </View>
              <View style={{ flexDirection: "row", gap: 3 * us() }}>
                {heartIndices().map((idx) => (
                  <Text
                    style={{
                      fontSize: 15.5 * us(),
                      lineHeight: 17 * us(),
                      color: idx <= props.hud().playerHearts ? COLORS.sealRed : "rgba(246, 239, 226, 0.14)",
                    }}
                  >
                    ♥
                  </Text>
                ))}
              </View>
            </View>

            <View style={{ width: 1, height: 26 * us(), backgroundColor: COLORS.battleBorderSubtle, flexShrink: 0 }} />

            <View style={{ width: 146 * us(), gap: 5 * us(), flexShrink: 0 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text
                  style={{
                    fontSize: 10 * us(),
                    fontWeight: "800",
                    color: props.hud().bossFrozen
                      ? COLORS.martialFrostLight
                      : chargePct() >= 75
                        ? COLORS.sealRedTop
                        : COLORS.battleMuted,
                    fontFamily: CN_FONT,
                  }}
                >
                  {props.hud().bossFrozen ? `冰封 ${freezeSec()}s` : "妖气蓄力"}
                </Text>
                <Text
                  style={{
                    width: 34 * us(),
                    textAlign: "right",
                    fontSize: 10.5 * us(),
                    fontWeight: "900",
                    color: props.hud().bossFrozen ? COLORS.martialFrostLight : COLORS.battleParchment,
                    fontFamily: EN_FONT,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {chargePct()}%
                </Text>
              </View>
              <View
                style={{
                  height: 5 * us(),
                  borderRadius: 1 * us(),
                  backgroundColor: "rgba(246, 239, 226, 0.1)",
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    width: `${chargePct()}%`,
                    height: "100%",
                    backgroundColor: props.hud().bossFrozen
                      ? COLORS.martialFrostLight
                      : chargePct() >= 75
                        ? COLORS.sealRed
                        : COLORS.goldBright,
                  }}
                />
              </View>
            </View>
          </View>

          {/* Right: Inline Borderless 墨气 Pips + 4 Cohesive Lacquered-Ink Martial Plaques */}
          <View
            style={{
              flexDirection: "row",
              flexWrap: "nowrap",
              alignItems: "center",
              gap: 8 * us(),
              flexShrink: 0,
            }}
          >
            {/* Inline 墨气 (NO bordered pill wrapper!) */}
            <View
              style={{
                flexDirection: "row",
                flexWrap: "nowrap",
                alignItems: "center",
                gap: 6 * us(),
                marginRight: 6 * us(),
                flexShrink: 0,
              }}
            >
              <Text style={{ fontSize: 10.5 * us(), fontWeight: "800", color: COLORS.battleMuted, fontFamily: CN_FONT }}>
                墨气
              </Text>
              {ENERGY_SLOTS.map((slot) => {
                const filled = () => slot <= energy();
                return (
                  <View
                    style={{
                      width: 9.5 * us(),
                      height: 9.5 * us(),
                      borderRadius: 1.5 * us(),
                      transform: "rotate(45deg)",
                      backgroundColor: filled() ? COLORS.goldBright : "rgba(246, 239, 226, 0.1)",
                      borderWidth: 1,
                      borderColor: filled() ? "#F5D996" : "rgba(246, 239, 226, 0.22)",
                    }}
                  />
                );
              })}
              <Text
                testID="battle-energy-text"
                style={{
                  width: 24 * us(),
                  textAlign: "right",
                  fontSize: 11 * us(),
                  fontWeight: "900",
                  color: energy() > 0 ? COLORS.goldBright : COLORS.battleMuted,
                  fontFamily: EN_FONT,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {energy()}/{maxEnergy()}
              </Text>
            </View>

            {/* Skill 1: Lacquered-Ink Plaque — 冰封 */}
            <Button
              testID="btn-skill-freeze"
              disabled={!canFreeze()}
              onPress={() => props.onSkillFreeze()}
              style={{
                height: plaqueHeight(),
                flexDirection: "row",
                flexWrap: "nowrap",
                alignItems: "center",
                gap: 7 * us(),
                paddingHorizontal: 10 * us(),
                borderRadius: 2 * us(),
                backgroundColor: COLORS.battlePlaque,
                borderWidth: 1,
                borderColor: canFreeze() ? COLORS.battlePlaqueBorder : "rgba(235, 220, 196, 0.08)",
                borderTopWidth: 2,
                borderTopColor: canFreeze() ? COLORS.martialFrost : "rgba(235, 220, 196, 0.08)",
                opacity: canFreeze() ? 1 : 0.48,
                flexShrink: 0,
              }}
              hoverStyle={{ backgroundColor: canFreeze() ? COLORS.battlePlaqueHover : COLORS.battlePlaque }}
            >
              <View
                style={{
                  width: 18 * us(),
                  height: 18 * us(),
                  borderRadius: 2 * us(),
                  backgroundColor: canFreeze() ? COLORS.martialFrost : "rgba(246, 239, 226, 0.1)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: 10.5 * us(), fontWeight: "900", color: COLORS.battleIvory, fontFamily: EN_FONT }}>
                  1
                </Text>
              </View>
              <Text style={{ fontSize: 12 * us(), fontWeight: "800", color: COLORS.battleIvory, fontFamily: CN_FONT }}>
                冰封
              </Text>
              <Text style={{ width: 20 * us(), textAlign: "right", fontSize: 9.5 * us(), fontWeight: "700", color: COLORS.battleMuted }}>
                2气
              </Text>
            </Button>

            {/* Skill 2: Lacquered-Ink Plaque — 雷启 */}
            <Button
              testID="btn-skill-hint"
              onPress={() => props.onSkillThunder()}
              style={{
                height: plaqueHeight(),
                flexDirection: "row",
                flexWrap: "nowrap",
                alignItems: "center",
                gap: 7 * us(),
                paddingHorizontal: 10 * us(),
                borderRadius: 2 * us(),
                backgroundColor: COLORS.battlePlaque,
                borderWidth: 1,
                borderColor: COLORS.battlePlaqueBorder,
                borderTopWidth: 2,
                borderTopColor: canThunder() ? COLORS.martialGold : COLORS.battlePlaqueBorder,
                flexShrink: 0,
              }}
              hoverStyle={{ backgroundColor: COLORS.battlePlaqueHover }}
            >
              <View
                style={{
                  width: 18 * us(),
                  height: 18 * us(),
                  borderRadius: 2 * us(),
                  backgroundColor: canThunder() ? COLORS.martialGold : "rgba(246, 239, 226, 0.12)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: 10.5 * us(), fontWeight: "900", color: canThunder() ? "#171108" : COLORS.battleParchment, fontFamily: EN_FONT }}>
                  2
                </Text>
              </View>
              <Text style={{ fontSize: 12 * us(), fontWeight: "800", color: COLORS.battleIvory, fontFamily: CN_FONT }}>
                雷启
              </Text>
              <Text style={{ width: 22 * us(), textAlign: "right", fontSize: 9.5 * us(), fontWeight: "700", color: canThunder() ? COLORS.goldBright : COLORS.battleMuted }}>
                {canThunder() ? "1气" : "提示"}
              </Text>
            </Button>

            {/* Skill 3: Lacquered-Ink Plaque — 炎斩 */}
            <Button
              testID="btn-skill-fire"
              disabled={!canInferno()}
              onPress={() => props.onSkillInferno()}
              style={{
                height: plaqueHeight(),
                flexDirection: "row",
                flexWrap: "nowrap",
                alignItems: "center",
                gap: 7 * us(),
                paddingHorizontal: 10 * us(),
                borderRadius: 2 * us(),
                backgroundColor: COLORS.battlePlaque,
                borderWidth: 1,
                borderColor: canInferno() ? COLORS.battlePlaqueBorder : "rgba(235, 220, 196, 0.08)",
                borderTopWidth: 2,
                borderTopColor: canInferno() ? COLORS.martialCrimson : "rgba(235, 220, 196, 0.08)",
                opacity: canInferno() ? 1 : 0.48,
                flexShrink: 0,
              }}
              hoverStyle={{ backgroundColor: canInferno() ? COLORS.battlePlaqueHover : COLORS.battlePlaque }}
            >
              <View
                style={{
                  width: 18 * us(),
                  height: 18 * us(),
                  borderRadius: 2 * us(),
                  backgroundColor: canInferno() ? COLORS.martialCrimson : "rgba(246, 239, 226, 0.1)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: 10.5 * us(), fontWeight: "900", color: COLORS.battleIvory, fontFamily: EN_FONT }}>
                  3
                </Text>
              </View>
              <Text style={{ fontSize: 12 * us(), fontWeight: "800", color: COLORS.battleIvory, fontFamily: CN_FONT }}>
                炎斩
              </Text>
              <Text style={{ width: 20 * us(), textAlign: "right", fontSize: 9.5 * us(), fontWeight: "700", color: COLORS.battleMuted }}>
                3气
              </Text>
            </Button>

            {/* TAB: Lacquered-Ink Plaque — 答案 */}
            <Button
              testID="btn-reveal-answer"
              onPress={() => props.onRevealAnswer()}
              style={{
                height: plaqueHeight(),
                flexDirection: "row",
                flexWrap: "nowrap",
                alignItems: "center",
                gap: 7 * us(),
                paddingHorizontal: 10 * us(),
                borderRadius: 2 * us(),
                backgroundColor: COLORS.battlePlaque,
                borderWidth: 1,
                borderColor: COLORS.battlePlaqueBorder,
                flexShrink: 0,
              }}
              hoverStyle={{ backgroundColor: COLORS.battlePlaqueHover }}
            >
              <View
                style={{
                  paddingHorizontal: 5 * us(),
                  height: 18 * us(),
                  borderRadius: 2 * us(),
                  backgroundColor: "rgba(246, 239, 226, 0.1)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: 9 * us(), fontWeight: "900", color: COLORS.battleParchment, fontFamily: EN_FONT }}>
                  TAB
                </Text>
              </View>
              <Text style={{ fontSize: 11.5 * us(), fontWeight: "800", color: COLORS.battleParchment, fontFamily: CN_FONT }}>
                答案
              </Text>
            </Button>
          </View>
        </View>
      </View>
    </If>
  );
}
