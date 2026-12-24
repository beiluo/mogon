import { readFile } from "fs/promises";
import { Canvas, cleanup, computed, mount, platform, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { fileURLToPath } from "url";
import { getMonsterSheetPack } from "./src/assets/monsters/sheets";
import { sfx } from "./src/audio/sfx";
import { tts } from "./src/audio/tts";
import { getMonsterById, getMonsterByIndex, MONSTERS } from "./src/data/monsters";
import {
  buildCustomBookFromParse,
  parseWordbookText,
  SAMPLE_IMPORT_TEXT,
} from "./src/data/parser";
import {
  applyBattleSummary,
  loadPersistedData,
  removeWrongWord,
  saveCustomBooks,
  saveProfile,
  saveSettings,
} from "./src/data/storage";
import {
  buildMistakesUnit,
  BUILTIN_BOOKS,
  getBookById,
  getUnitById,
  normalizeWordKey,
} from "./src/data/vocab/index";
import {
  BattleEngine,
  type BattleHudSnapshot,
  type BattleStartConfig,
} from "./src/game/battleEngine";
import {
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  type AppSettings,
  type BattleMode,
  type BattleSummary,
  type Book,
  type Grade,
  type ImportParseResult,
  type MonsterDef,
  type PlayerProfile,
  type Semester,
  type Unit,
  type VocabWord,
  type WordCountOption,
  type WrongWordRecord,
} from "./src/types";
import { AppTitleBar } from "./src/ui/AppTitleBar";
import { BattleHud } from "./src/ui/BattleHud";
import { BattleKeyBinder } from "./src/ui/BattleKeyBinder";
import { BattleResultOverlay } from "./src/ui/BattleResultOverlay";
import { BestiaryModal } from "./src/ui/BestiaryModal";
import { HomeScreen } from "./src/ui/HomeScreen";
import { ImportModal, type ImportDraft } from "./src/ui/ImportModal";
import { MistakeBookModal } from "./src/ui/MistakeBookModal";
import { CN_FONT, COLORS, computeUiScale } from "./src/ui/theme";

// Physical Space can arrive via both keymap and View.onKeyDown; dedup near-simultaneous pair.
let lastSpaceInputAt = 0;

function resolveMonsterForUnit(unit: Unit): MonsterDef {
  return getMonsterById(unit.bossId) ?? getMonsterByIndex(unit.bossIndex);
}

interface ActiveBattleContext {
  bookId: string;
  bookName: string;
  unit: Unit;
  mode: BattleMode;
  wordCount: WordCountOption;
  wordsOverride?: VocabWord[];
  shuffle?: boolean;
}

function MoGongApp() {
  const customBooks = signal<Book[]>([]);
  const profile = signal<PlayerProfile>({
    ...DEFAULT_PROFILE,
    unitProgress: {},
    wrongWords: {},
    bestiary: {},
  });
  const settings = signal<AppSettings>({ ...DEFAULT_SETTINGS });

  const screen = signal<"home" | "battle">("home");
  const activeModal = signal<"bestiary" | "mistakes" | "import" | null>(null);
  const selectedGrade = signal<Grade | "custom">(4);
  const selectedSemester = signal<Semester>("up");
  const selectedChallengeMode = signal<BattleMode>("standard");
  const draggingFiles = signal(false);
  const windowSize = signal({ width: 1220, height: 760 });
  const importDraft = signal<ImportDraft>({
    seq: 0,
    bookName: "我的自定义词库",
    unitName: "Unit 1",
    text: "",
  });

  const allBooks = computed<Book[]>(() => [...BUILTIN_BOOKS, ...customBooks()]);
  const uiScale = computed(() => computeUiScale(windowSize().width, windowSize().height));

  const engine = new BattleEngine();
  const hud = signal<BattleHudSnapshot>(engine.getSnapshot());
  const frameTick = signal(0);
  const lowPower = signal(false);

  const battleContext = signal<ActiveBattleContext | null>(null);
  const lastSummary = signal<BattleSummary | null>(null);
  const lastLeveledUp = signal(false);
  const lastPrevLevel = signal(1);
  const lastNewLevel = signal(1);
  const lastNewlyUnlockedBoss = signal(false);

  let rafId: number | null = null;
  let lastFrameMs = 0;
  let lastPaintMs = 0;
  let slowScore = 0;

  const stopLoop = () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastFrameMs = 0;
    lastPaintMs = 0;
  };

  const syncHud = () => {
    hud.set(engine.getSnapshot());
  };

  const tickLoop = (nowMs: number) => {
    rafId = null;
    if (screen() !== "battle") {
      lastFrameMs = 0;
      return;
    }

    const dt = lastFrameMs > 0 ? Math.min(0.1, (nowMs - lastFrameMs) / 1000) : 1 / 60;
    lastFrameMs = nowMs;

    const hudChanged = engine.step(dt);

    if (dt > 0.028) slowScore = Math.min(120, slowScore + 1);
    else slowScore = Math.max(0, slowScore - 2);
    if (slowScore > 50 && !lowPower()) {
      lowPower.set(true);
      engine.setSettings({ reducedEffects: true });
    }

    const paintInterval = lowPower() ? 1000 / 30 : 0;
    if (paintInterval === 0 || lastPaintMs === 0 || nowMs - lastPaintMs >= paintInterval) {
      lastPaintMs = nowMs;
      frameTick.update((n) => n + 1);
    }

    if (hudChanged) {
      syncHud();
    }

    if (screen() === "battle") {
      rafId = requestAnimationFrame(tickLoop);
    }
  };

  const startLoop = () => {
    lastPaintMs = 0;
    frameTick.update((n) => n + 1);
    if (rafId === null && screen() === "battle") {
      lastFrameMs = 0;
      rafId = requestAnimationFrame(tickLoop);
    }
  };

  cleanup(() => {
    stopLoop();
    engine.dispose();
    tts.dispose();
    sfx.dispose();
  });

  const updateSettings = (patch: Partial<AppSettings>): AppSettings => {
    const next = { ...settings(), ...patch };
    settings.set(next);
    void saveSettings(next);
    engine.setSettings({
      showLetterSlots: next.showLetterSlots,
      autoPronounce: next.autoPronounce,
      reducedEffects: next.reducedEffects || lowPower(),
      muted: next.muted,
    });
    sfx.setMuted(next.muted);
    tts.setMuted(next.muted);
    tts.setEnabled(next.autoPronounce);
    return next;
  };

  const syncGradeSemFromBook = (book: Book | undefined) => {
    if (!book) return;
    if (!book.builtin || book.grade === 0 || book.semester === "custom") {
      selectedGrade.set("custom");
    } else {
      selectedGrade.set(book.grade);
      selectedSemester.set(book.semester);
    }
  };

  // Load persisted player profile, settings, and custom wordbooks on startup
  void (async () => {
    const persisted = await loadPersistedData();
    customBooks.set(persisted.customBooks);
    profile.set(persisted.profile);
    settings.set(persisted.settings);

    sfx.setMuted(persisted.settings.muted);
    tts.setMuted(persisted.settings.muted);
    tts.setEnabled(persisted.settings.autoPronounce);
    engine.setSettings({
      showLetterSlots: persisted.settings.showLetterSlots,
      autoPronounce: persisted.settings.autoPronounce,
      reducedEffects: persisted.settings.reducedEffects,
      muted: persisted.settings.muted,
    });

    const books = [...BUILTIN_BOOKS, ...persisted.customBooks];
    const activeBook = getBookById(books, persisted.settings.activeBookId) ?? BUILTIN_BOOKS[2];
    syncGradeSemFromBook(activeBook);
    sfx.preload();
  })();

  const handleBattleComplete = (summary: BattleSummary) => {
    const prevProfile = profile();
    const prevLevel = prevProfile.level;
    const prevDefeats = prevProfile.bestiary[summary.monsterId]?.defeatedCount ?? 0;

    const nextProfile = applyBattleSummary(prevProfile, summary);
    profile.set(nextProfile);
    void saveProfile(nextProfile);

    lastPrevLevel.set(prevLevel);
    lastLeveledUp.set(nextProfile.level > prevLevel);
    lastNewLevel.set(nextProfile.level);
    lastNewlyUnlockedBoss.set(summary.victory && prevDefeats === 0);
    lastSummary.set(summary);
    syncHud();
  };

  const launchBattleWithContext = (ctx: ActiveBattleContext) => {
    sfx.preload();
    const monster = resolveMonsterForUnit(ctx.unit);
    const sheetPack = getMonsterSheetPack(monster.id);
    const curSettings = settings();

    const priorityWrongWords = new Set<string>(
      Object.keys(profile().wrongWords).map((k) => normalizeWordKey(k))
    );

    const startConfig: BattleStartConfig = {
      bookId: ctx.bookId,
      bookName: ctx.bookName,
      unit: ctx.unit,
      words: ctx.wordsOverride,
      priorityWrongWords,
      mode: ctx.mode,
      wordCount: ctx.wordCount,
      monster,
      sheetPack,
      showLetterSlots: curSettings.showLetterSlots,
      autoPronounce: curSettings.autoPronounce,
      reducedEffects: curSettings.reducedEffects || lowPower(),
      shuffle: ctx.shuffle ?? true,
      onHudChange: (snap) => {
        hud.set(snap);
      },
      onComplete: handleBattleComplete,
    };

    battleContext.set(ctx);
    lastSummary.set(null);
    lastLeveledUp.set(false);
    lastNewlyUnlockedBoss.set(false);

    engine.start(startConfig);
    syncHud();
    screen.set("battle");
    startLoop();
  };

  const handleStartUnitBattle = (
    bookId: string,
    unitId: string,
    mode: BattleMode = selectedChallengeMode(),
    wordCount: WordCountOption = settings().wordCount
  ) => {
    const books = allBooks();
    const found = getUnitById(books, unitId);
    const book = found?.book ?? getBookById(books, bookId) ?? books[0];
    const unit = found?.unit ?? book?.units[0];
    if (!book || !unit) return;

    updateSettings({ activeBookId: book.id, activeUnitId: unit.id });

    let wordsOverride: VocabWord[] | undefined;
    let effectiveMode = mode;

    if (mode === "mistakes") {
      const allWrongs = Object.values(profile().wrongWords);
      const unitWrongs = allWrongs.filter((w) => w.unitId === unit.id);
      const chosen = unitWrongs.length > 0 ? unitWrongs : allWrongs;
      if (chosen.length > 0) {
        wordsOverride = chosen.map((w) => ({
          en: w.en,
          zh: w.zh,
          phonetic: w.phonetic,
          hint: w.hint,
        }));
      } else {
        effectiveMode = "standard";
      }
    }

    launchBattleWithContext({
      bookId: book.id,
      bookName: book.name,
      unit,
      mode: effectiveMode,
      wordCount: effectiveMode === "mistakes" ? 999 : wordCount,
      wordsOverride,
      shuffle: true,
    });
  };

  const handleStartMistakeRevenge = (records: WrongWordRecord[]) => {
    if (records.length === 0) return;
    const recordMap: Record<string, WrongWordRecord> = {};
    for (const r of records) {
      recordMap[normalizeWordKey(r.en)] = r;
    }
    const unit = buildMistakesUnit(recordMap, 7);
    launchBattleWithContext({
      bookId: "mistakes-book",
      bookName: "错词墨卷",
      unit,
      mode: "mistakes",
      wordCount: 999,
      wordsOverride: unit.words,
      shuffle: true,
    });
  };

  const handlePracticeRoundMistakes = () => {
    const sum = lastSummary();
    const ctx = battleContext();
    if (!sum || !ctx || sum.missedWords.length === 0) return;

    launchBattleWithContext({
      bookId: ctx.bookId,
      bookName: ctx.bookName,
      unit: ctx.unit,
      mode: "mistakes",
      wordCount: 999,
      wordsOverride: [...sum.missedWords],
      shuffle: false,
    });
  };

  const handleRetryBattle = () => {
    const ctx = battleContext();
    if (!ctx) return;
    launchBattleWithContext({ ...ctx });
  };

  const nextUnitInfo = computed<{ book: Book; unit: Unit } | null>(() => {
    const ctx = battleContext();
    if (!ctx || ctx.mode === "mistakes") return null;
    const book = getBookById(allBooks(), ctx.bookId);
    if (!book) return null;
    const idx = book.units.findIndex((u) => u.id === ctx.unit.id);
    if (idx < 0 || idx + 1 >= book.units.length) return null;
    return { book, unit: book.units[idx + 1] };
  });

  const handleNextStage = () => {
    const next = nextUnitInfo();
    if (!next) return;
    handleStartUnitBattle(next.book.id, next.unit.id, selectedChallengeMode(), settings().wordCount);
  };

  const handleQuitToHome = () => {
    stopLoop();
    engine.stop();
    tts.stop();
    lastSummary.set(null);
    screen.set("home");
  };

  const handleSelectGrade = (grade: Grade | "custom") => {
    selectedGrade.set(grade);
    const books = allBooks();
    if (grade === "custom") {
      const firstCustom = customBooks()[0];
      if (firstCustom && firstCustom.units[0]) {
        updateSettings({ activeBookId: firstCustom.id, activeUnitId: firstCustom.units[0].id });
      }
      return;
    }
    const sem = selectedSemester();
    const target = books.find((b) => b.builtin && b.grade === grade && b.semester === sem);
    if (target && target.units[0]) {
      updateSettings({ activeBookId: target.id, activeUnitId: target.units[0].id });
    }
  };

  const handleSelectSemester = (sem: Semester) => {
    selectedSemester.set(sem);
    const grade = selectedGrade();
    if (grade === "custom") return;
    const target = allBooks().find((b) => b.builtin && b.grade === grade && b.semester === sem);
    if (target && target.units[0]) {
      updateSettings({ activeBookId: target.id, activeUnitId: target.units[0].id });
    }
  };

  const handleSelectBook = (bookId: string) => {
    const book = getBookById(allBooks(), bookId);
    if (!book || !book.units[0]) return;
    syncGradeSemFromBook(book);
    updateSettings({ activeBookId: book.id, activeUnitId: book.units[0].id });
  };

  const handleSelectUnit = (bookId: string, unitId: string) => {
    updateSettings({ activeBookId: bookId, activeUnitId: unitId });
  };

  const handleConfirmImport = (result: ImportParseResult, bookName: string) => {
    const newBook = buildCustomBookFromParse(result, bookName);
    const nextBooks = [...customBooks(), newBook];
    customBooks.set(nextBooks);
    void saveCustomBooks(nextBooks);
    selectedGrade.set("custom");
    if (newBook.units[0]) {
      updateSettings({ activeBookId: newBook.id, activeUnitId: newBook.units[0].id });
    }
  };

  const handleDeleteCustomBook = (bookId: string) => {
    const nextBooks = customBooks().filter((b) => b.id !== bookId);
    customBooks.set(nextBooks);
    void saveCustomBooks(nextBooks);

    if (settings().activeBookId === bookId) {
      const fallback = nextBooks[0] ?? BUILTIN_BOOKS[2];
      syncGradeSemFromBook(fallback);
      if (fallback.units[0]) {
        updateSettings({ activeBookId: fallback.id, activeUnitId: fallback.units[0].id });
      }
    }
  };

  const handleRemoveWrongWord = (wordEn: string) => {
    const next = removeWrongWord(profile(), wordEn);
    profile.set(next);
    void saveProfile(next);
  };

  const handleBattleChar = (ch: string) => {
    if (screen() !== "battle" || activeModal() !== null) return;
    if (ch === " ") {
      const now = Date.now();
      if (now - lastSpaceInputAt < 45) return;
      lastSpaceInputAt = now;
    }
    sfx.preload();
    engine.typeChar(ch);
    syncHud();
    frameTick.update((n) => n + 1);
  };

  const handleBattleBackspace = () => {
    if (screen() !== "battle" || activeModal() !== null) return;
    engine.backspace();
    syncHud();
    frameTick.update((n) => n + 1);
  };

  const handleSkillFreeze = () => {
    if (screen() !== "battle" || activeModal() !== null) return;
    engine.castFreezeShield();
    syncHud();
    frameTick.update((n) => n + 1);
  };

  const handleSkillThunder = () => {
    if (screen() !== "battle" || activeModal() !== null) return;
    engine.castThunderHint();
    syncHud();
    frameTick.update((n) => n + 1);
  };

  const handleSkillInferno = () => {
    if (screen() !== "battle" || activeModal() !== null) return;
    engine.castInfernoStrike();
    syncHud();
    frameTick.update((n) => n + 1);
  };

  const handleRevealAnswer = () => {
    if (screen() !== "battle" || activeModal() !== null) return;
    engine.revealAnswer();
    syncHud();
    frameTick.update((n) => n + 1);
  };

  const handleDroppedFiles = async (event: {
    uris: string[];
    files: { file: File | null; name: string; status: "read" | "tooLarge" }[];
  }) => {
    draggingFiles.set(false);
    const blocks: string[] = [];
    let firstTitle = "";

    for (const f of event.files) {
      if (f.file) {
        try {
          const text = await f.file.text();
          const base = f.name.replace(/\.[^.]+$/, "");
          if (!firstTitle) firstTitle = base;
          const trimmed = text.replace(/^\uFEFF/, "").trim();
          if (trimmed) {
            blocks.push(
              event.files.length > 1 && !/^#{1,3}\s+/m.test(trimmed)
                ? `# ${base}\n${trimmed}`
                : trimmed
            );
          }
        } catch {
          // fallback to URI read below
        }
      }
    }

    if (blocks.length === 0 && event.uris.length > 0) {
      for (const uri of event.uris) {
        try {
          const filePath = fileURLToPath(uri);
          const content = await readFile(filePath, "utf8");
          const parts = filePath.split(/[\\/]/);
          const fileName = parts[parts.length - 1] ?? "导入词库";
          const base = fileName.replace(/\.[^.]+$/, "");
          if (!firstTitle) firstTitle = base;
          const trimmed = content.replace(/^\uFEFF/, "").trim();
          if (trimmed) {
            blocks.push(
              event.uris.length > 1 && !/^#{1,3}\s+/m.test(trimmed)
                ? `# ${base}\n${trimmed}`
                : trimmed
            );
          }
        } catch {
          // ignore unreadable URI
        }
      }
    }

    if (blocks.length > 0) {
      importDraft.update((prev) => ({
        seq: prev.seq + 1,
        bookName: blocks.length > 1 ? "拖拽导入词库" : firstTitle || "拖拽导入词库",
        unitName: firstTitle || "Unit 1",
        text: blocks.join("\n\n"),
      }));
      activeModal.set("import");
    }
  };

  const activeBattleMonster = computed<MonsterDef | undefined>(() => {
    const id = hud().monsterId;
    return getMonsterById(id) ?? MONSTERS[0];
  });

  const isBattleFighting = computed(() => {
    const p = hud().phase;
    return screen() === "battle" && (p === "intro" || p === "fighting" || p === "word_clear");
  });

  const isBattleEnded = computed(() => {
    const p = hud().phase;
    return screen() === "battle" && (p === "victory" || p === "defeat");
  });

  const titleSubtitle = computed(() => {
    if (screen() === "battle") {
      const m = activeBattleMonster();
      return m ? `${m.arenaName} · 水墨讨伐战` : "墨攻 · 水墨讨伐战";
    }
    return "小学英语水墨默写卷";
  });

  return (
    <Window
      id="main"
      title="墨攻 · 小学英语默写卷"
      defaultSize={{ width: 1220, height: 760 }}
      minSize={{ width: 960, height: 640 }}
      titleBar={{ style: "hidden", height: 38 }}
      frame={platform.os === "macos" ? "default" : "none"}
      backdrop="none"
    >
      <View
        style={{
          flex: 1,
          position: "relative",
          backgroundColor: screen() === "battle" ? COLORS.battleBg : COLORS.paperBase,
          overflow: "hidden",
        }}
        onKeyDown={(e) => {
          if (e.repeat || activeModal() !== null || screen() !== "battle") return;
          // Guard macOS/Windows system & IME shortcuts (e.g. Ctrl+Space IME switch, Cmd+Space Spotlight)
          if (e.modifiers.control || e.modifiers.platform || e.modifiers.alt) return;
          if (e.key === " " || e.key === "Spacebar" || e.code === "Space") {
            if (isBattleEnded()) {
              if (lastSummary()?.victory && nextUnitInfo()) {
                handleNextStage();
              } else {
                handleRetryBattle();
              }
            } else {
              handleBattleChar(" ");
            }
          }
        }}
        onLayout={(e) => {
          windowSize.set({ width: e.bounds.size.width, height: e.bounds.size.height });
        }}
        onFileDragEnter={() => draggingFiles.set(true)}
        onFileDragLeave={() => draggingFiles.set(false)}
        onFileDrop={(e) => {
          void handleDroppedFiles(e);
        }}
      >
        {/* Physical Keyboard Input Binder (ONLY active during battle with no modal open) */}
        <If when={screen() === "battle" && activeModal() === null}>
          <BattleKeyBinder
            isFighting={() => isBattleFighting()}
            isEnded={() => isBattleEnded()}
            onChar={handleBattleChar}
            onBackspace={handleBattleBackspace}
            onSkillFreeze={handleSkillFreeze}
            onSkillHint={handleSkillThunder}
            onSkillFireball={handleSkillInferno}
            onRevealAnswer={handleRevealAnswer}
            onEndConfirm={() => {
              if (lastSummary()?.victory && nextUnitInfo()) {
                handleNextStage();
              } else {
                handleRetryBattle();
              }
            }}
            onEndRetry={handleRetryBattle}
            onEscape={handleQuitToHome}
          />
        </If>

        {/* ===================== XUAN-PAPER HOME ADVENTURE MAP ===================== */}
        <If when={screen() === "home"}>
          <HomeScreen
            uiScale={() => uiScale()}
            books={() => allBooks()}
            monsters={() => MONSTERS}
            profile={() => profile()}
            settings={() => settings()}
            selectedGrade={() => selectedGrade()}
            selectedSemester={() => selectedSemester()}
            selectedBookId={() => settings().activeBookId}
            selectedUnitId={() => settings().activeUnitId}
            selectedChallengeMode={() => selectedChallengeMode()}
            onSelectGrade={handleSelectGrade}
            onSelectSemester={handleSelectSemester}
            onSelectBook={handleSelectBook}
            onSelectUnit={handleSelectUnit}
            onSelectWordCount={(count) => updateSettings({ wordCount: count })}
            onSelectChallengeMode={(mode) => selectedChallengeMode.set(mode)}
            onToggleLetterSlots={() =>
              updateSettings({ showLetterSlots: !settings().showLetterSlots })
            }
            onToggleAutoPronounce={() =>
              updateSettings({ autoPronounce: !settings().autoPronounce })
            }
            onToggleMute={() => updateSettings({ muted: !settings().muted })}
            onStartBattle={handleStartUnitBattle}
            onOpenBestiary={() => activeModal.set("bestiary")}
            onOpenMistakes={() => activeModal.set("mistakes")}
            onOpenImport={() => activeModal.set("import")}
            onDeleteCustomBook={handleDeleteCustomBook}
          />
        </If>

        {/* ===================== SUMI-INK BATTLE ARENA SCREEN ===================== */}
        <If when={screen() === "battle"}>
          <View testID="battle-screen" style={{ flex: 1, position: "relative" }}>
            {/* Full-bleed Sumi-Ink Boss Arena + 3D Forged Letters Canvas (ZERO virtual keyboard) */}
            <Canvas
              testID="battle-canvas"
              style={{ flex: 1 }}
              draw={(cx, { width, height }) => {
                frameTick();
                engine.draw(cx, width, height);
              }}
            />

            {/* Non-blocking Battle Arena HUD with Fixed-Height Single-Row Dock */}
            <BattleHud
              hud={() => hud()}
              monster={() => activeBattleMonster()}
              uiScale={() => uiScale()}
              showPhonetic={() => settings().showPhonetic}
              muted={() => settings().muted}
              onQuitToHome={handleQuitToHome}
              onSpeakWord={() => engine.pronounceCurrentWord()}
              onTogglePhonetic={() => updateSettings({ showPhonetic: !settings().showPhonetic })}
              onToggleMute={() => updateSettings({ muted: !settings().muted })}
              onSkillFreeze={handleSkillFreeze}
              onSkillThunder={handleSkillThunder}
              onSkillInferno={handleSkillInferno}
              onRevealAnswer={handleRevealAnswer}
            />

            {/* Xuan-Paper Victory / Defeat Settlement Scroll */}
            <BattleResultOverlay
              summary={() => lastSummary()}
              monster={() => activeBattleMonster()}
              profile={() => profile()}
              unitLabel={() => {
                const ctx = battleContext();
                return ctx ? `${ctx.bookName} · ${ctx.unit.zhName}` : "";
              }}
              uiScale={() => uiScale()}
              leveledUp={() => lastLeveledUp()}
              prevLevel={() => lastPrevLevel()}
              newLevel={() => lastNewLevel()}
              newlyUnlockedBoss={() => lastNewlyUnlockedBoss()}
              hasNextUnit={() => Boolean(nextUnitInfo())}
              onPracticeMistakes={handlePracticeRoundMistakes}
              onRetry={handleRetryBattle}
              onNextUnit={handleNextStage}
              onReturnHome={handleQuitToHome}
            />
          </View>
        </If>

        {/* ===================== DYNAMIC FRAMELESS TITLE BAR ===================== */}
        <AppTitleBar
          isLightInk={() => screen() === "battle"}
          uiScale={() => uiScale()}
          subtitle={() => titleSubtitle()}
        />

        {/* ===================== XUAN-PAPER DRAG-AND-DROP OVERLAY ===================== */}
        <If when={draggingFiles()}>
          <View
            testID="drop-overlay"
            style={{
              position: "absolute",
              top: 14,
              left: 14,
              right: 14,
              bottom: 14,
              borderRadius: 10,
              borderWidth: 2,
              borderColor: COLORS.sealRed,
              backgroundColor: "rgba(250, 245, 236, 0.96)",
              boxShadow: "0 20px 54px rgba(31, 27, 24, 0.28)",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
            }}
          >
            <View
              style={{
                width: 54,
                height: 54,
                borderRadius: 6,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: COLORS.sealRed,
                borderBottomWidth: 3,
                borderBottomColor: COLORS.sealRedBevel,
              }}
            >
              <Text style={{ fontSize: 24, fontWeight: "900", color: "#FAF5EC", fontFamily: CN_FONT }}>墨</Text>
            </View>
            <Text style={{ fontSize: 24, fontWeight: "900", color: COLORS.inkDark, fontFamily: CN_FONT }}>
              松手即可导入自定义词卷
            </Text>
            <Text style={{ fontSize: 13, fontWeight: "600", color: COLORS.inkSecondary, fontFamily: CN_FONT }}>
              支持 .txt / .csv / .tsv / .json（自动解析单元、音标与中文释义）
            </Text>
          </View>
        </If>

        {/* ===================== XUAN-PAPER SCROLL MODALS ===================== */}
        <BestiaryModal
          open={() => activeModal() === "bestiary"}
          monsters={() => MONSTERS}
          bestiary={() => profile().bestiary}
          books={() => allBooks()}
          onClose={() => activeModal.set(null)}
        />

        <MistakeBookModal
          open={() => activeModal() === "mistakes"}
          wrongWords={() => profile().wrongWords}
          books={() => allBooks()}
          onClose={() => activeModal.set(null)}
          onStartRevengeBattle={handleStartMistakeRevenge}
          onSpeakWord={(en) => tts.speak(en, true)}
          onRemoveWord={handleRemoveWrongWord}
        />

        <ImportModal
          open={() => activeModal() === "import"}
          draft={() => importDraft()}
          sampleText={SAMPLE_IMPORT_TEXT}
          parseText={parseWordbookText}
          onClose={() => activeModal.set(null)}
          onConfirmImport={handleConfirmImport}
        />

        {/* ===================== FRAMELESS RESIZE GRIPS (WINDOWS / LINUX) ===================== */}
        <If when={platform.os === "windows" || platform.os === "linux"}>
          <View desktop={{ windowResize: "top" }} style={{ position: "absolute", top: 0, left: 8, right: 8, height: 5 }} />
          <View desktop={{ windowResize: "bottom" }} style={{ position: "absolute", bottom: 0, left: 8, right: 8, height: 5 }} />
          <View desktop={{ windowResize: "left" }} style={{ position: "absolute", left: 0, top: 8, bottom: 8, width: 5 }} />
          <View desktop={{ windowResize: "right" }} style={{ position: "absolute", right: 0, top: 8, bottom: 8, width: 5 }} />
          <View desktop={{ windowResize: "topLeft" }} style={{ position: "absolute", top: 0, left: 0, width: 10, height: 10 }} />
          <View desktop={{ windowResize: "topRight" }} style={{ position: "absolute", top: 0, right: 0, width: 10, height: 10 }} />
          <View desktop={{ windowResize: "bottomLeft" }} style={{ position: "absolute", bottom: 0, left: 0, width: 10, height: 10 }} />
          <View desktop={{ windowResize: "bottomRight" }} style={{ position: "absolute", bottom: 0, right: 0, width: 10, height: 10 }} />
        </If>
      </View>
    </Window>
  );
}

mount(MoGongApp);
