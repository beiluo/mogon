import { computed, effect, Picker, Scroll, signal, Text, View } from "nsh";
import { Button, Dialog, Input } from "nsh/base";
import type { ImportParseResult } from "../types";
import { CN_FONT, COLORS, MONO_FONT } from "./theme";

export interface ImportDraft {
  seq: number;
  bookName: string;
  unitName: string;
  text: string;
}

export interface ImportModalProps {
  open: () => boolean;
  draft: () => ImportDraft;
  sampleText: string;
  parseText: (raw: string, bookName: string, defaultUnitName: string) => ImportParseResult;
  onClose: () => void;
  onConfirmImport: (result: ImportParseResult, bookName: string) => void;
}

export function ImportModal(props: ImportModalProps) {
  const bookName = signal("我的自定义词库");
  const unitName = signal("Unit 1");
  const rawText = signal("");
  const statusMsg = signal("");
  const picking = signal(false);

  let lastAppliedSeq = -1;
  effect(() => {
    const d = props.draft();
    if (d.seq !== lastAppliedSeq) {
      lastAppliedSeq = d.seq;
      if (d.bookName) bookName.set(d.bookName);
      if (d.unitName) unitName.set(d.unitName);
      if (d.text) rawText.set(d.text);
      statusMsg.set("");
    }
  });

  const parsed = computed(() =>
    props.parseText(
      rawText(),
      bookName().trim() || "自定义词库",
      unitName().trim() || "Unit 1"
    )
  );

  const previewWords = computed(() =>
    parsed()
      .units.flatMap((u) => u.words.map((w) => ({ unit: u.name || u.zhName, entry: w })))
      .slice(0, 12)
  );

  const handlePickFiles = async () => {
    if (picking()) return;
    picking.set(true);
    statusMsg.set("");
    try {
      const picked = await Picker.pickFiles({
        multiple: true,
        filters: [
          {
            name: "词库文件 (TXT / CSV / TSV / JSON)",
            extensions: ["txt", "csv", "tsv", "json"],
          },
        ],
      });
      if (picked.length === 0) {
        picking.set(false);
        return;
      }

      if (picked.length === 1) {
        const item = picked[0];
        if (!item.file) {
          statusMsg.set(`文件过大或无法读取：${item.name}`);
          picking.set(false);
          return;
        }
        const content = await item.file.text();
        const baseName = item.name.replace(/\.[^.]+$/, "");
        bookName.set(baseName || "导入词库");
        rawText.set(content);
        statusMsg.set(`已读取文件：${item.name}`);
      } else {
        const blocks: string[] = [];
        for (const item of picked) {
          if (!item.file) continue;
          const content = await item.file.text();
          const baseName = item.name.replace(/\.[^.]+$/, "");
          const trimmed = content.replace(/^\uFEFF/, "").trim();
          if (!trimmed) continue;
          if (
            /^#{1,3}\s+/m.test(trimmed) ||
            /^(?:Unit|Lesson|第[一二三四五六七八九十\d]+单元)/im.test(trimmed)
          ) {
            blocks.push(trimmed);
          } else {
            blocks.push(`# ${baseName}\n${trimmed}`);
          }
        }
        if (blocks.length > 0) {
          bookName.set("批量导入词库");
          rawText.set(blocks.join("\n\n"));
          statusMsg.set(`已合并读取 ${blocks.length} 个词库文件`);
        }
      }
    } catch (err) {
      statusMsg.set(`读取文件失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      picking.set(false);
    }
  };

  const handleConfirm = () => {
    const res = parsed();
    if (res.totalWords === 0) {
      statusMsg.set("未识别到有效英文单词，请检查格式或点击“填入示例模板”。");
      return;
    }
    props.onConfirmImport(res, bookName().trim() || res.bookName || "自定义词库");
    statusMsg.set("");
    props.onClose();
  };

  return (
    <Dialog
      testID="import-modal"
      open={props.open()}
      animation="fade"
      onOpenChange={({ open }) => {
        if (!open) props.onClose();
      }}
      backdropStyle={{ backgroundColor: "rgba(18, 15, 14, 0.72)", backdropFilter: "blur(5px)" }}
      style={{
        margin: "auto",
        width: 840,
        maxWidth: "93%",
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
          borderBottomColor: COLORS.gold,
        }}
      />

      <View style={{ padding: 22, gap: 12 }}>
        {/* Header */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View style={{ gap: 3 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 1.5,
                  borderRadius: 2,
                  backgroundColor: COLORS.inkDark,
                }}
              >
                <Text style={{ fontSize: 10, fontWeight: "900", letterSpacing: 1.4, color: "#FAF5EC", fontFamily: CN_FONT }}>
                  自撰词卷
                </Text>
              </View>
            </View>
            <Text style={{ fontSize: 22, fontWeight: "900", color: COLORS.inkDark, fontFamily: CN_FONT }}>
              导入自定义单词单元
            </Text>
            <Text style={{ fontSize: 12, color: COLORS.inkSecondary, fontFamily: CN_FONT }}>
              支持 .txt / .csv / .tsv / .json，也可直接将词表文件拖拽至窗口导入
            </Text>
          </View>

          <Button
            testID="btn-close-import"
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

        {/* Quick Actions */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Button
            testID="btn-pick-files"
            onPress={handlePickFiles}
            disabled={picking()}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 5,
              backgroundColor: COLORS.inkDark,
              borderBottomWidth: 3,
              borderBottomColor: "#080606",
            }}
            hoverStyle={{ backgroundColor: "#332C28" }}
          >
            <Text style={{ fontSize: 12.5, fontWeight: "800", color: "#FAF5EC", fontFamily: CN_FONT }}>
              {picking() ? "正在读取..." : "选择文件 (.txt / .csv / .tsv / .json)"}
            </Text>
          </Button>

          <Button
            testID="btn-fill-sample"
            onPress={() => {
              bookName.set("我的期末拓展词库");
              unitName.set("Unit 1");
              rawText.set(props.sampleText);
              statusMsg.set("已填入示例格式，可直接点击导入体验");
            }}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 5,
              backgroundColor: COLORS.paperWash,
              borderWidth: 1,
              borderColor: COLORS.inkLineStrong,
            }}
            hoverStyle={{ backgroundColor: COLORS.paperCardHover }}
          >
            <Text style={{ fontSize: 12, fontWeight: "700", color: COLORS.inkDark, fontFamily: CN_FONT }}>
              填入示例模板
            </Text>
          </Button>

          <Button
            testID="btn-clear-import"
            onPress={() => {
              rawText.set("");
              statusMsg.set("");
            }}
            style={{
              paddingHorizontal: 11,
              paddingVertical: 8,
              borderRadius: 5,
              backgroundColor: "transparent",
            }}
            hoverStyle={{ backgroundColor: COLORS.paperWash }}
          >
            <Text style={{ fontSize: 12, fontWeight: "700", color: COLORS.inkMuted, fontFamily: CN_FONT }}>清空</Text>
          </Button>
        </View>

        {/* Book & Unit Inputs */}
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 2, gap: 4 }}>
            <Text style={{ fontSize: 11.5, fontWeight: "700", color: COLORS.inkBody, fontFamily: CN_FONT }}>
              词卷名称
            </Text>
            <Input
              testID="input-book-name"
              value={bookName()}
              onChange={({ value }) => bookName.set(value)}
              placeholder="例如：五年级期末冲刺单元"
              style={{
                fontSize: 14,
                paddingHorizontal: 11,
                paddingVertical: 8,
                borderRadius: 5,
                backgroundColor: "#FFFDF8",
                borderWidth: 1,
                borderColor: COLORS.inkLineStrong,
                color: COLORS.inkDark,
              }}
            />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontSize: 11.5, fontWeight: "700", color: COLORS.inkBody, fontFamily: CN_FONT }}>
              默认单元名
            </Text>
            <Input
              testID="input-unit-name"
              value={unitName()}
              onChange={({ value }) => unitName.set(value)}
              placeholder="Unit 1"
              style={{
                fontSize: 14,
                paddingHorizontal: 11,
                paddingVertical: 8,
                borderRadius: 5,
                backgroundColor: "#FFFDF8",
                borderWidth: 1,
                borderColor: COLORS.inkLineStrong,
                color: COLORS.inkDark,
              }}
            />
          </View>
        </View>

        {/* Multiline Text Editor */}
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 11.5, fontWeight: "700", color: COLORS.inkBody, fontFamily: CN_FONT }}>
            单词内容（支持 # Unit 1 分单元；每行支持 apple | /ˈæpl/ | 苹果 或 apple 苹果 或 CSV/TSV）
          </Text>
          <Input
            testID="input-import-text"
            multiline
            value={rawText()}
            onChange={({ value }) => rawText.set(value)}
            placeholder={"# Unit 1 My school\nclassroom | /ˈklɑːsruːm/ | 教室\nlibrary | /ˈlaɪbrəri/ | 图书馆"}
            style={{
              height: 158,
              fontSize: 13,
              padding: 11,
              borderRadius: 5,
              backgroundColor: "#FFFDF8",
              borderWidth: 1,
              borderColor: COLORS.inkLineStrong,
              color: COLORS.inkDark,
              lineHeight: 20,
              fontFamily: MONO_FONT,
            }}
          />
        </View>

        {/* Live Preview */}
        <View
          style={{
            borderRadius: 5,
            backgroundColor: COLORS.paperDarkTrim,
            paddingHorizontal: 13,
            paddingVertical: 10,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text testID="import-preview-summary" style={{ fontSize: 12.5, fontWeight: "800", color: "#FAF5EC", fontFamily: CN_FONT }}>
              实时解析：{parsed().units.length} 个单元 · {parsed().totalWords} 个单词
            </Text>
            <If when={parsed().skippedLines > 0}>
              <Text style={{ fontSize: 11, color: COLORS.goldBright, fontWeight: "700" }}>
                跳过 {parsed().skippedLines} 行无效内容
              </Text>
            </If>
          </View>

          <Scroll style={{ maxHeight: 88 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <If
                when={previewWords().length > 0}
                else={
                  <Text style={{ fontSize: 12, color: COLORS.battleMuted, fontFamily: CN_FONT }}>
                    等待输入或选择文件…（可直接把 .txt / .csv / .tsv / .json 拖拽到窗口）
                  </Text>
                }
              >
                <Each of={previewWords()}>
                  {(item) => (
                    <View
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 3,
                        backgroundColor: "rgba(250, 245, 236, 0.08)",
                        borderWidth: 1,
                        borderColor: "rgba(250, 245, 236, 0.14)",
                      }}
                    >
                      <Text style={{ fontSize: 11.5, color: "#FAF5EC", fontFamily: CN_FONT }}>
                        <Text style={{ fontSize: 11.5, color: COLORS.goldBright, fontWeight: "800" }}>
                          [{item().unit}]{" "}
                        </Text>
                        {item().entry.en}
                        {item().entry.phonetic ? ` ${item().entry.phonetic}` : ""}
                        {item().entry.zh ? ` · ${item().entry.zh}` : ""}
                      </Text>
                    </View>
                  )}
                </Each>
              </If>
            </View>
          </Scroll>
        </View>

        {/* Footer Status & Confirm */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ fontSize: 12, fontWeight: "700", color: COLORS.sealRed, flex: 1, fontFamily: CN_FONT }}>
            {statusMsg()}
          </Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button
              onPress={() => props.onClose()}
              style={{
                paddingHorizontal: 15,
                paddingVertical: 9,
                borderRadius: 5,
                backgroundColor: COLORS.paperWash,
                borderWidth: 1,
                borderColor: COLORS.inkLineStrong,
                borderBottomWidth: 2.5,
                borderBottomColor: "rgba(31, 27, 24, 0.34)",
              }}
              hoverStyle={{ backgroundColor: COLORS.paperCardHover }}
            >
              <Text style={{ fontSize: 13, fontWeight: "700", color: COLORS.inkDark, fontFamily: CN_FONT }}>取消</Text>
            </Button>
            <Button
              testID="btn-confirm-import"
              onPress={handleConfirm}
              style={{
                paddingHorizontal: 20,
                paddingVertical: 9,
                borderRadius: 5,
                backgroundColor: parsed().totalWords > 0 ? COLORS.sealRed : COLORS.paperWash,
                borderTopWidth: parsed().totalWords > 0 ? 1 : 0,
                borderTopColor: COLORS.sealRedTop,
                borderBottomWidth: parsed().totalWords > 0 ? 3.5 : 1,
                borderBottomColor: parsed().totalWords > 0 ? COLORS.sealRedBevel : COLORS.inkLine,
              }}
              hoverStyle={{
                backgroundColor: parsed().totalWords > 0 ? COLORS.sealRedHover : COLORS.paperWash,
              }}
            >
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: "900",
                  color: parsed().totalWords > 0 ? "#FAF5EC" : COLORS.inkMuted,
                  fontFamily: CN_FONT,
                }}
              >
                导入并切换单元
              </Text>
            </Button>
          </View>
        </View>
      </View>

      <View style={{ height: 6, backgroundColor: COLORS.paperDarkTrim }} />
    </Dialog>
  );
}
