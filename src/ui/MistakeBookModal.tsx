import { computed, Scroll, signal, Text, View } from "nsh";
import { Button, Dialog } from "nsh/base";
import type { Book, Grade, WrongWordRecord } from "../types";
import { CN_FONT, COLORS } from "./theme";

export interface MistakeBookModalProps {
  open: () => boolean;
  wrongWords: () => Record<string, WrongWordRecord>;
  books: () => Book[];
  onClose: () => void;
  onStartRevengeBattle: (words: WrongWordRecord[]) => void;
  onSpeakWord?: (en: string) => void;
  onRemoveWord?: (en: string) => void;
}

type GradeFilter = "all" | Grade | "custom";

const FILTERS: { value: GradeFilter; label: string }[] = [
  { value: "all", label: "全部错词" },
  { value: 3, label: "三年级" },
  { value: 4, label: "四年级" },
  { value: 5, label: "五年级" },
  { value: 6, label: "六年级" },
  { value: "custom", label: "自定义" },
];

export function MistakeBookModal(props: MistakeBookModalProps) {
  const filter = signal<GradeFilter>("all");

  const bookMap = computed(() => {
    const map: Record<string, Book> = {};
    for (const b of props.books()) {
      map[b.id] = b;
    }
    return map;
  });

  const unitLabelMap = computed(() => {
    const map: Record<string, string> = {};
    for (const b of props.books()) {
      for (const u of b.units) {
        map[u.id] = `${b.shortName} · U${u.unitNumber}`;
      }
    }
    return map;
  });

  const allList = computed(() =>
    Object.values(props.wrongWords()).sort((a, b) => b.lastMissedAt - a.lastMissedAt)
  );

  const filteredList = computed(() => {
    const f = filter();
    if (f === "all") return allList();
    const bMap = bookMap();
    return allList().filter((rec) => {
      const book = bMap[rec.bookId];
      if (f === "custom") return !book || !book.builtin;
      return book?.grade === f;
    });
  });

  return (
    <Dialog
      testID="mistakes-modal"
      open={props.open()}
      animation="fade"
      onOpenChange={({ open }) => {
        if (!open) props.onClose();
      }}
      backdropStyle={{ backgroundColor: "rgba(18, 15, 14, 0.72)", backdropFilter: "blur(5px)" }}
      style={{
        margin: "auto",
        width: 880,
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
      <View
        style={{
          height: 8,
          backgroundColor: COLORS.paperDarkTrim,
          borderBottomWidth: 2,
          borderBottomColor: COLORS.sealRed,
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
                  朱批错卷
                </Text>
              </View>
              <Text style={{ fontSize: 11, fontWeight: "800", color: COLORS.sealRed, fontFamily: CN_FONT }}>
                待攻克 {allList().length} 词
              </Text>
            </View>
            <Text style={{ fontSize: 22, fontWeight: "900", color: COLORS.inkDark, fontFamily: CN_FONT, letterSpacing: 1 }}>
              错词墨卷
            </Text>
            <Text style={{ fontSize: 12, color: COLORS.inkSecondary, fontFamily: CN_FONT }}>
              默写出错的单词自动记入墨卷；连续无错默写 2 次即可彻底攻克消录
            </Text>
          </View>

          <Button
            testID="btn-close-mistakes"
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

        {/* Filter Bar + Revenge CTA */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {FILTERS.map((f) => {
              const active = () => filter() === f.value;
              return (
                <Button
                  testID={`mistake-filter-${f.value}`}
                  onPress={() => filter.set(f.value)}
                  style={{
                    paddingHorizontal: 11,
                    paddingVertical: 6,
                    borderRadius: 4,
                    backgroundColor: active() ? COLORS.inkDark : COLORS.paperWash,
                    borderWidth: 1,
                    borderColor: active() ? COLORS.inkDark : COLORS.inkLine,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "800",
                      color: active() ? "#FAF5EC" : COLORS.inkBody,
                      fontFamily: CN_FONT,
                    }}
                  >
                    {f.label}
                  </Text>
                </Button>
              );
            })}
          </View>

          <Button
            testID="btn-start-mistake-revenge"
            disabled={filteredList().length === 0}
            onPress={() => {
              const list = filteredList();
              if (list.length === 0) return;
              props.onClose();
              props.onStartRevengeBattle(list);
            }}
            style={{
              paddingHorizontal: 18,
              paddingVertical: 9,
              borderRadius: 5,
              backgroundColor: filteredList().length > 0 ? COLORS.sealRed : COLORS.paperWash,
              borderTopWidth: filteredList().length > 0 ? 1 : 0,
              borderTopColor: COLORS.sealRedTop,
              borderBottomWidth: filteredList().length > 0 ? 3.5 : 1,
              borderBottomColor: filteredList().length > 0 ? COLORS.sealRedBevel : COLORS.inkLine,
            }}
            hoverStyle={{
              backgroundColor: filteredList().length > 0 ? COLORS.sealRedHover : COLORS.paperWash,
            }}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: "900",
                color: filteredList().length > 0 ? "#FAF5EC" : COLORS.inkMuted,
                fontFamily: CN_FONT,
              }}
            >
              错词复仇战 ({filteredList().length})
            </Text>
          </Button>
        </View>

        {/* Lined Word Scroll */}
        <Scroll style={{ maxHeight: 410 }}>
          <If
            when={filteredList().length > 0}
            else={
              <View
                style={{
                  paddingVertical: 56,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  borderRadius: 6,
                  backgroundColor: COLORS.paperBase,
                  borderWidth: 1,
                  borderColor: COLORS.inkLine,
                }}
              >
                <Text style={{ fontSize: 16, fontWeight: "900", color: COLORS.gold, fontFamily: CN_FONT }}>
                  此分类下无待攻克错词
                </Text>
                <Text style={{ fontSize: 12.5, color: COLORS.inkMuted, fontFamily: CN_FONT }}>
                  去挑战新单元异兽，收集更多星印与图鉴吧
                </Text>
              </View>
            }
          >
            <View style={{ gap: 7, paddingBottom: 4 }}>
              <Each of={filteredList()}>
                {(rec) => (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                      borderRadius: 4,
                      backgroundColor: COLORS.paperBase,
                      borderWidth: 1,
                      borderColor: COLORS.inkLine,
                      borderLeftWidth: 3.5,
                      borderLeftColor: COLORS.sealRed,
                      gap: 12,
                    }}
                  >
                    <View style={{ flex: 1, gap: 3 }}>
                      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
                        <Text style={{ fontSize: 16, fontWeight: "900", color: COLORS.inkDark }}>
                          {rec().en}
                        </Text>
                        <If when={Boolean(rec().phonetic)}>
                          <Text style={{ fontSize: 12, color: COLORS.inkMuted }}>{rec().phonetic}</Text>
                        </If>
                        <Text style={{ fontSize: 13.5, fontWeight: "700", color: COLORS.inkBody, fontFamily: CN_FONT }}>
                          {rec().zh}
                        </Text>
                      </View>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                        <Text style={{ fontSize: 11, color: COLORS.inkMuted, fontFamily: CN_FONT }}>
                          出自：{unitLabelMap()[rec().unitId] ?? rec().unitId}
                        </Text>
                        <Text style={{ fontSize: 11, color: COLORS.sealRed, fontWeight: "700" }}>
                          累计出错 {rec().wrongCount} 次
                        </Text>
                      </View>
                    </View>

                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <View
                        style={{
                          paddingHorizontal: 8,
                          paddingVertical: 4,
                          borderRadius: 3,
                          backgroundColor: COLORS.goldSoft,
                          borderWidth: 1,
                          borderColor: COLORS.goldBorder,
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: "800", color: COLORS.gold, fontFamily: CN_FONT }}>
                          还需答对 {rec().remainingClears} 次攻克
                        </Text>
                      </View>

                      <If when={Boolean(props.onSpeakWord)}>
                        <Button
                          onPress={() => props.onSpeakWord?.(rec().en)}
                          style={{
                            paddingHorizontal: 9,
                            paddingVertical: 6,
                            borderRadius: 4,
                            backgroundColor: COLORS.paperCard,
                            borderWidth: 1,
                            borderColor: COLORS.inkLineStrong,
                          }}
                          hoverStyle={{ backgroundColor: COLORS.paperCardHover }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: "800", color: COLORS.inkDark, fontFamily: CN_FONT }}>朗读</Text>
                        </Button>
                      </If>

                      <If when={Boolean(props.onRemoveWord)}>
                        <Button
                          onPress={() => props.onRemoveWord?.(rec().en)}
                          style={{
                            paddingHorizontal: 9,
                            paddingVertical: 6,
                            borderRadius: 2,
                            backgroundColor: COLORS.paperWash,
                            borderWidth: 1,
                            borderColor: COLORS.inkLine,
                          }}
                          hoverStyle={{ backgroundColor: COLORS.goldSoft }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: "700", color: COLORS.inkSecondary, fontFamily: CN_FONT }}>
                            已掌握
                          </Text>
                        </Button>
                      </If>
                    </View>
                  </View>
                )}
              </Each>
            </View>
          </If>
        </Scroll>
      </View>

      <View style={{ height: 6, backgroundColor: COLORS.paperDarkTrim }} />
    </Dialog>
  );
}
