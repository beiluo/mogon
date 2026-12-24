import { Canvas, computed, Scroll, Text, View } from "nsh";
import { Button, Dialog } from "nsh/base";
import { getMonsterSheetPack } from "../assets/monsters/sheets";
import { renderMonsterPreview } from "../game/monsterRenderer";
import type { Book, MonsterBestiaryEntry, MonsterDef, MonsterId } from "../types";
import { CN_FONT, COLORS, ELEMENT_META, EN_FONT, formatDuration } from "./theme";

export interface BestiaryModalProps {
  open: () => boolean;
  monsters: () => readonly MonsterDef[];
  bestiary: () => Partial<Record<MonsterId, MonsterBestiaryEntry>>;
  books: () => Book[];
  onClose: () => void;
}

export function BestiaryModal(props: BestiaryModalProps) {
  const unlockedCount = computed(() => {
    const b = props.bestiary();
    let count = 0;
    for (const m of props.monsters()) {
      if ((b[m.id]?.defeatedCount ?? 0) > 0) count++;
    }
    return count;
  });

  const guardedUnitsByMonster = computed(() => {
    const map: Partial<Record<MonsterId, string[]>> = {};
    for (const book of props.books()) {
      if (!book.builtin) continue;
      for (const u of book.units) {
        const list = map[u.bossId] ?? [];
        list.push(`${book.shortName} U${u.unitNumber}`);
        map[u.bossId] = list;
      }
    }
    return map;
  });

  return (
    <Dialog
      testID="bestiary-modal"
      open={props.open()}
      animation="fade"
      onOpenChange={({ open }) => {
        if (!open) props.onClose();
      }}
      backdropStyle={{ backgroundColor: "rgba(18, 15, 14, 0.72)", backdropFilter: "blur(5px)" }}
      style={{
        margin: "auto",
        width: 960,
        maxWidth: "94%",
        maxHeight: "90%",
        backgroundColor: COLORS.paperCard,
        borderRadius: 2,
        borderWidth: 1.5,
        borderColor: COLORS.paperDarkTrim,
        padding: 0,
        overflow: "hidden",
        boxShadow: "0 26px 76px rgba(0, 0, 0, 0.56)",
      }}
    >
      {/* Top Scroll Roller Bar */}
      <View
        style={{
          height: 8,
          backgroundColor: COLORS.paperDarkTrim,
          borderBottomWidth: 2,
          borderBottomColor: COLORS.gold,
        }}
      />

      <View style={{ padding: 22, gap: 14 }}>
        {/* Header */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View style={{ gap: 3 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 1.5,
                  borderRadius: 2,
                  backgroundColor: COLORS.sealRed,
                }}
              >
                <Text style={{ fontSize: 10, fontWeight: "900", letterSpacing: 1.4, color: "#FAF5EC", fontFamily: CN_FONT }}>
                  异兽图鉴
                </Text>
              </View>
              <Text style={{ fontSize: 11, fontWeight: "800", color: COLORS.gold, fontFamily: CN_FONT }}>
                已收录 {unlockedCount()} / {props.monsters().length}
              </Text>
            </View>
            <Text style={{ fontSize: 22, fontWeight: "900", color: COLORS.inkDark, fontFamily: CN_FONT, letterSpacing: 1 }}>
              十方元素异兽录
            </Text>
            <Text style={{ fontSize: 12, color: COLORS.inkSecondary, fontFamily: CN_FONT }}>
              在默写战中击败对应单元的守护异兽，即可点亮墨绘肖像与讨伐战绩
            </Text>
          </View>

          <Button
            testID="btn-close-bestiary"
            onPress={() => props.onClose()}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 5,
              backgroundColor: COLORS.paperWash,
              borderWidth: 1,
              borderColor: COLORS.inkLineStrong,
              borderBottomWidth: 2.5,
              borderBottomColor: "rgba(31, 27, 24, 0.34)",
            }}
            hoverStyle={{ backgroundColor: COLORS.paperCardHover }}
          >
            <Text style={{ fontSize: 12.5, fontWeight: "800", color: COLORS.inkDark, fontFamily: CN_FONT }}>合卷</Text>
          </Button>
        </View>

        {/* Boss Grid */}
        <Scroll style={{ maxHeight: 510 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingBottom: 6 }}>
            <Each of={props.monsters()}>
              {(monster) => {
                const entry = () => props.bestiary()[monster().id];
                const defeated = () => (entry()?.defeatedCount ?? 0) > 0;
                const encountered = () => Boolean(entry()?.encountered) || defeated();
                const el = () => ELEMENT_META[monster().element];
                const units = () => guardedUnitsByMonster()[monster().id] ?? [];

                return (
                  <View
                    testID={`bestiary-card-${monster().id}`}
                    style={{
                      width: "48.8%",
                      minWidth: 360,
                      flexGrow: 1,
                      borderRadius: 2,
                      padding: 14,
                      backgroundColor: defeated() ? COLORS.paperBase : COLORS.paperWash,
                      borderWidth: 1,
                      borderColor: defeated() ? COLORS.inkLineStrong : COLORS.inkLine,
                      borderLeftWidth: 3.5,
                      borderLeftColor: defeated() ? COLORS.sealRed : COLORS.inkMuted,
                      gap: 10,
                    }}
                  >
                    <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                      {/* Ink-Wash Medallion Portrait */}
                      <View
                        style={{
                          width: 76,
                          height: 76,
                          borderRadius: 38,
                          overflow: "hidden",
                          backgroundColor: "#161213",
                          borderWidth: 1.5,
                          borderColor: defeated() ? COLORS.inkDark : COLORS.inkMuted,
                          flexShrink: 0,
                        }}
                      >
                        <Canvas
                          style={{ width: 76, height: 76 }}
                          draw={(cx, { width, height }) => {
                            const m = monster();
                            renderMonsterPreview(
                              cx,
                              width,
                              height,
                              m,
                              getMonsterSheetPack(m.id),
                              0.35 + m.index * 0.4,
                              !defeated()
                            );
                          }}
                        />
                      </View>

                      <View style={{ flex: 1, gap: 3 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                          <Text
                            style={{
                              fontSize: 16.5,
                              fontWeight: "900",
                              color: defeated() ? COLORS.inkDark : COLORS.inkSecondary,
                              fontFamily: CN_FONT,
                            }}
                          >
                            {defeated() || encountered() ? monster().name : "？？？ 未知异兽"}
                          </Text>

                          <View
                            style={{
                              paddingHorizontal: 6,
                              paddingVertical: 1.5,
                              borderRadius: 2,
                              borderWidth: 1,
                              borderColor: defeated() ? COLORS.sealRedBorder : COLORS.inkLine,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 10.5,
                                fontWeight: "900",
                                color: defeated() ? COLORS.sealRed : COLORS.inkMuted,
                                fontFamily: CN_FONT,
                              }}
                            >
                              {el().rune} · {el().label}
                            </Text>
                          </View>
                        </View>

                        <Text style={{ fontSize: 11.5, fontWeight: "700", color: defeated() ? COLORS.gold : COLORS.inkMuted }}>
                          {defeated() ? `${monster().enName} · ${monster().title}` : `盘踞之地：${monster().arenaName}`}
                        </Text>

                        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 2 }}>
                          <Text style={{ fontSize: 11, fontWeight: "900", color: defeated() ? COLORS.sealRed : COLORS.inkMuted, fontFamily: CN_FONT }}>
                            {defeated() ? `已讨伐 ${entry()!.defeatedCount} 次` : encountered() ? "已交锋 · 尚未降伏" : "未曾遭遇"}
                          </Text>
                          <If when={Boolean(entry()?.fastestVictorySec)}>
                            <Text style={{ fontSize: 11, color: COLORS.inkSecondary, fontFamily: EN_FONT }}>
                              最快 {formatDuration(entry()!.fastestVictorySec!)}
                            </Text>
                          </If>
                        </View>
                      </View>
                    </View>

                    <Text
                      style={{
                        fontSize: 12,
                        lineHeight: 18,
                        color: defeated() ? COLORS.inkBody : COLORS.inkMuted,
                        fontFamily: CN_FONT,
                      }}
                    >
                      {defeated()
                        ? monster().lore
                        : "降伏该异兽后即可解锁完整山海考记。前往对应课本单元挥毫破敌吧！"}
                    </Text>

                    <If when={units().length > 0}>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, alignItems: "center" }}>
                        <Text style={{ fontSize: 10.5, fontWeight: "700", color: COLORS.inkMuted, fontFamily: CN_FONT }}>镇守卷目：</Text>
                        <Each of={units().slice(0, 6)}>
                          {(tag) => (
                            <View
                              style={{
                                paddingHorizontal: 6,
                                paddingVertical: 2,
                                borderRadius: 3,
                                backgroundColor: COLORS.paperCard,
                                borderWidth: 1,
                                borderColor: COLORS.inkLine,
                              }}
                            >
                              <Text style={{ fontSize: 10.5, fontWeight: "700", color: COLORS.inkSecondary }}>
                                {tag()}
                              </Text>
                            </View>
                          )}
                        </Each>
                      </View>
                    </If>
                  </View>
                );
              }}
            </Each>
          </View>
        </Scroll>
      </View>

      <View style={{ height: 6, backgroundColor: COLORS.paperDarkTrim }} />
    </Dialog>
  );
}
