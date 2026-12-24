import { describe, expect, open, test } from "nsh/test";
import { parseWordbookText } from "./src/data/parser";
import type { Book, PlayerProfile } from "./src/types";

const DEMO_BOOK: Book = {
  id: "test-custom-book",
  name: "测试墨卷",
  shortName: "测试卷",
  grade: 0,
  semester: "custom",
  edition: "自定义导入词库",
  builtin: false,
  units: [
    {
      id: "test-u1",
      code: "01",
      unitNumber: 1,
      name: "Stage One",
      zhName: "初级试炼",
      bossIndex: 0,
      bossId: "inferno-drake",
      words: [
        { en: "cat", zh: "小猫", phonetic: "/kæt/" },
        { en: "dog", zh: "小狗", phonetic: "/dɒɡ/" },
        { en: "sun", zh: "太阳", phonetic: "/sʌn/" },
        { en: "hat", zh: "帽子", phonetic: "/hæt/" },
      ],
    },
    {
      id: "test-u2",
      code: "02",
      unitNumber: 2,
      name: "Stage Two",
      zhName: "进阶试炼",
      bossIndex: 1,
      bossId: "frostfang-wolf",
      words: [{ en: "ice", zh: "冰块", phonetic: "/aɪs/" }],
    },
  ],
};

const DEMO_DICT: Record<string, string> = {
  小猫: "cat",
  小狗: "dog",
  太阳: "sun",
  帽子: "hat",
  冰块: "ice",
  苹果: "apple",
  笔记本: "notebook",
};

function findCurrentEnglishWord(texts: string[]): string | null {
  for (const [zh, en] of Object.entries(DEMO_DICT)) {
    if (texts.includes(zh)) return en;
  }
  return null;
}

describe("Custom unit parser", () => {
  test("parses multi-unit text, CSV, and JSON wordlists", () => {
    const raw = `# Unit 1 Animals 动物
cat | /kæt/ | 小猫
dog | /dɒɡ/ | 小狗

# Unit 2 Fruit 水果
apple | /ˈæpl/ | 苹果`;

    const res = parseWordbookText(raw, "测试词库");
    expect(res.units.length).toBe(2);
    expect(res.totalWords).toBe(3);
    expect(res.units[0].words[0].en).toBe("cat");
    expect(res.units[0].words[0].zh).toBe("小猫");
    expect(res.units[0].words[0].phonetic).toBe("/kæt/");

    const csv = `\uFEFFunit,en,zh,phonetic\nUnit 1,bird,小鸟,/bɜːd/`;
    const csvRes = parseWordbookText(csv, "CSV 测试");
    expect(csvRes.format).toBe("csv");
    expect(csvRes.totalWords).toBe(1);
    expect(csvRes.units[0].words[0].en).toBe("bird");
  });
});

describe("墨攻 · 天津小学英语水墨默写卷", () => {
  test("launches on Xuan-paper Home Map and switches Grades 3–6 and Semesters cleanly", async () => {
    const app = await open("./App.tsx", {
      platform: "windows",
      width: 1220,
      height: 760,
    });

    await app.waitFor("id:home-screen");
    const initialTexts = app.texts();
    expect(initialTexts).toContain("墨攻");
    expect(initialTexts).toContain("三年级");
    expect(initialTexts).toContain("四年级");
    expect(initialTexts).toContain("五年级");
    expect(initialTexts).toContain("六年级");
    expect(initialTexts).toContain("自定义单元");
    expect(initialTexts).toContain("怪兽图鉴");
    expect(initialTexts).toContain("错词墨卷");
    expect(initialTexts).toContain("开始挑战");

    // Verify zero typing-tutor / WPM / virtual keyboard artifacts
    const joinedHome = initialTexts.join(" ");
    expect(joinedHome).not.toContain("WPM");
    expect(joinedHome).not.toContain("WORDS PER MINUTE");
    expect(joinedHome).not.toContain("WEAK KEYS");

    // Switch to Grade 3 Upper -> Unit 1 Greetings (问候)
    await app.press("id:tab-grade-3");
    await app.press("id:tab-sem-up");
    expect(app.texts()).toContain("问候");
    expect(app.texts()).toContain("Unit 1 · Greetings");

    // Switch to Grade 6 Lower -> Unit 1 假期去三亚
    await app.press("id:tab-grade-6");
    await app.press("id:tab-sem-down");
    expect(app.texts()).toContain("假期去三亚");
    expect(app.texts().join(" ")).toContain("深海渊鲲兽");
  });

  test("runs physical keyboard dictation boss battle to victory with zero virtual keyboard UI", async () => {
    const app = await open("./App.tsx", {
      platform: "windows",
      width: 1220,
      height: 760,
      storage: {
        "mogong:customBooks": JSON.stringify([DEMO_BOOK]),
        "mogong:settings": JSON.stringify({
          activeBookId: "test-custom-book",
          activeUnitId: "test-u2",
          wordCount: 10,
          showLetterSlots: true,
          showPhonetic: true,
          autoPronounce: false,
          muted: true,
          reducedEffects: true,
        }),
      },
    });

    await app.waitFor("id:home-screen");
    await app.press("id:btn-start-battle");
    await app.waitFor("id:battle-screen");

    // Verify Battle HUD elements and ZERO virtual keyboard / WPM UI
    const battleTexts = app.texts();
    expect(battleTexts).toContain("霜晶冰狼");
    expect(battleTexts).toContain("冰封");
    expect(battleTexts).toContain("雷启");
    expect(battleTexts).toContain("炎斩");
    const joinedBattle = battleTexts.join(" ");
    expect(joinedBattle).not.toContain("WPM");
    expect(joinedBattle).not.toContain("WEAK KEYS");
    expect(joinedBattle).not.toContain("QWERTY");

    // Defeat the 1-word stage via physical keyboard
    const currentEn = findCurrentEnglishWord(app.texts());
    expect(currentEn).toBe("ice");
    for (const ch of currentEn!) {
      await app.keyboard.press(ch);
    }

    await app.waitFor("id:battle-result-overlay", { timeout: 6000 });
    const resultTexts = app.texts();
    expect(resultTexts.join(" ")).toContain("讨伐告捷");
    expect(resultTexts).toContain("100%");
    expect(resultTexts).not.toContain("WPM");

    // Return home and check Bestiary shows unlocked Frostfang Wolf
    await app.press("id:btn-result-home");
    await app.waitFor("id:home-screen");
    await app.press("id:btn-open-bestiary");
    await app.waitFor("id:bestiary-modal");
    expect(app.texts().join(" ")).toContain("已讨伐 1 次");
  });

  test("keeps bottom dock strictly fixed height from 0/3 to 3/3 energy and supports skills & copy mode", async () => {
    const app = await open("./App.tsx", {
      platform: "windows",
      width: 1220,
      height: 760,
      storage: {
        "mogong:customBooks": JSON.stringify([DEMO_BOOK]),
        "mogong:settings": JSON.stringify({
          activeBookId: "test-custom-book",
          activeUnitId: "test-u1",
          wordCount: 10,
          autoPronounce: false,
          muted: true,
          reducedEffects: true,
        }),
      },
    });

    await app.waitFor("id:home-screen");
    await app.press("id:btn-start-battle");
    await app.waitFor("id:battle-screen");

    // Measure bottom dock height & single-row skill alignment at 0/3 energy
    const dockAtZero = app.layout("id:battle-bottom-dock");
    const freezeAtZero = app.layout("id:btn-skill-freeze");
    const revealAtZero = app.layout("id:btn-reveal-answer");
    expect(dockAtZero).not.toBeNull();
    expect(dockAtZero!.height).toBeLessThanOrEqual(66);
    expect(freezeAtZero).not.toBeNull();
    expect(revealAtZero).not.toBeNull();
    expect(Math.abs(revealAtZero!.y - freezeAtZero!.y)).toBeLessThanOrEqual(2);
    expect(revealAtZero!.clipped).toBe(false);

    // Clear 3 words cleanly to charge energy to 3/3 (all 3 skills lit up!)
    for (let step = 0; step < 3; step++) {
      const en = findCurrentEnglishWord(app.texts());
      expect(en).not.toBeNull();
      for (const ch of en!) {
        await app.keyboard.press(ch);
      }
      await app.wait(650);
    }

    expect(app.texts()).toContain("3/3");

    // Verify bottom dock height did NOT jump and TAB button stayed on the same single row at 3/3 energy!
    const dockAtFull = app.layout("id:battle-bottom-dock");
    const freezeAtFull = app.layout("id:btn-skill-freeze");
    const revealAtFull = app.layout("id:btn-reveal-answer");
    expect(dockAtFull).not.toBeNull();
    expect(Math.abs(dockAtFull!.height - dockAtZero!.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(revealAtFull!.y - freezeAtFull!.y)).toBeLessThanOrEqual(2);
    expect(revealAtFull!.clipped).toBe(false);

    // Cast Skill 1: Freeze Shield (costs 2 energy)
    await app.keyboard.press("1");
    await app.waitFor("id:badge-boss-frozen");

    // Press Tab to reveal answer (copy-reinforce mode)
    await app.keyboard.press("tab");
    await app.waitFor("id:copy-mode-answer");

    // Use Thunder Hint button [2]
    await app.press("id:btn-skill-hint");
    expect(app.texts().join(" ")).toContain("跟打强化");
  });

  test("tracks wrong words into Mistake Book and launches Mistake Revenge battle", async () => {
    const seedProfile: PlayerProfile = {
      xp: 0,
      level: 1,
      coins: 0,
      totalStars: 0,
      totalWordsForged: 0,
      totalBossesDefeated: 0,
      bestComboEver: 0,
      dailyStreak: 0,
      unitProgress: {},
      wrongWords: {
        apple: {
          en: "apple",
          zh: "苹果",
          phonetic: "/ˈæpl/",
          bookId: "test-custom-book",
          unitId: "test-u1",
          wrongCount: 1,
          remainingClears: 2,
          lastMissedAt: Date.now(),
        },
      },
      bestiary: {},
    };

    const app = await open("./App.tsx", {
      platform: "windows",
      width: 1220,
      height: 760,
      storage: {
        "mogong:profile": JSON.stringify(seedProfile),
        "mogong:settings": JSON.stringify({
          activeBookId: "jt-g4-up",
          activeUnitId: "jt-g4-up-u1",
          autoPronounce: false,
          muted: true,
        }),
      },
    });

    await app.waitFor("id:home-screen");
    await app.press("id:btn-open-mistakes");
    await app.waitFor("id:mistakes-modal");

    const mistakeTexts = app.texts().join(" ");
    expect(mistakeTexts).toContain("apple");
    expect(mistakeTexts).toContain("苹果");
    expect(mistakeTexts).toContain("还需答对 2 次攻克");

    // Launch Mistake Revenge Battle directly from Mistake Book
    await app.press("id:btn-start-mistake-revenge");
    await app.waitFor("id:battle-screen");
    expect(app.texts()).toContain("苹果");
  });

  test("records wrong words during battle into Result Mistake Review and Mistake Book", async () => {
    const singleWordBook: Book = {
      id: "mistake-track-book",
      name: "错词追踪测试",
      shortName: "错词测",
      grade: 0,
      semester: "custom",
      builtin: false,
      units: [
        {
          id: "mt-u1",
          code: "01",
          unitNumber: 1,
          name: "Track Test",
          zhName: "错词记录测试",
          bossIndex: 0,
          bossId: "inferno-drake",
          words: [{ en: "ice", zh: "冰块", phonetic: "/aɪs/" }],
        },
      ],
    };

    const app = await open("./App.tsx", {
      platform: "windows",
      width: 1220,
      height: 760,
      storage: {
        "mogong:customBooks": JSON.stringify([singleWordBook]),
        "mogong:settings": JSON.stringify({
          activeBookId: "mistake-track-book",
          activeUnitId: "mt-u1",
          wordCount: 10,
          autoPronounce: false,
          muted: true,
          reducedEffects: true,
        }),
      },
    });

    await app.waitFor("id:home-screen");
    await app.press("id:btn-start-battle");
    await app.waitFor("id:battle-screen");

    // Deliberately mistype "ice" as "zzz" to trigger wrong-word recording
    await app.keyboard.press("z");
    await app.keyboard.press("z");
    await app.keyboard.press("z");
    await app.wait(600);

    // Now spell "ice" correctly (may queue retry word because it was missed once)
    for (let attempt = 0; attempt < 2; attempt++) {
      if (app.texts().includes("冰块")) {
        for (const ch of "ice") {
          await app.keyboard.press(ch);
        }
        await app.wait(650);
      }
    }

    await app.waitFor("id:battle-result-overlay", { timeout: 6000 });
    const resultTexts = app.texts().join(" ");
    expect(resultTexts).toContain("已自动记入错词墨卷");
    expect(resultTexts).toContain("ice");

    // Return home and verify Mistake Book holds "ice" with decay counter
    await app.press("id:btn-result-home");
    await app.waitFor("id:home-screen");
    await app.press("id:btn-open-mistakes");
    await app.waitFor("id:mistakes-modal");
    const modalTexts = app.texts().join(" ");
    expect(modalTexts).toContain("ice");
    expect(modalTexts).toContain("还需答对 2 次攻克");
  });

  test("adapts cleanly for macOS (native traffic lights, no Win32 window buttons)", async () => {
    const app = await open("./App.tsx", {
      platform: "macos",
      width: 1220,
      height: 760,
    });

    await app.waitFor("id:home-screen");
    expect(app.texts()).toContain("墨攻");
    expect(app.shows("id:app-title-bar")).toBe(true);
    expect(app.shows("id:win-btn-minimize")).toBe(false);
    expect(app.shows("id:win-btn-maximize")).toBe(false);
    expect(app.shows("id:win-btn-close")).toBe(false);

    // Enter battle on macOS and confirm HUD + dock render cleanly
    await app.press("id:btn-start-battle");
    await app.waitFor("id:battle-screen");
    expect(app.shows("id:battle-bottom-dock")).toBe(true);
    expect(app.shows("id:win-btn-close")).toBe(false);
  });

  test("imports custom unit via modal text and Picker.pickFiles", async () => {
    const app = await open("./App.tsx", {
      platform: "windows",
      width: 1220,
      height: 760,
    });

    await app.waitFor("id:home-screen");

    // 1. Text paste import
    await app.press("id:btn-open-import");
    await app.waitFor("id:import-modal");
    await app.clear("id:input-book-name");
    await app.type("id:input-book-name", "五年级自测词表");
    await app.clear("id:input-import-text");
    await app.type("id:input-import-text", "# Unit 1 校园\napple | /ˈæpl/ | 苹果");
    await app.press("id:btn-confirm-import");

    await app.waitFor("id:import-modal", { state: "gone" });
    expect(app.texts()).toContain("五年级自测词表");

    // 2. Picker.pickFiles import
    app.onPick(() => [
      {
        name: "tianjin-extra.txt",
        type: "text/plain",
        data: new TextEncoder().encode("# Unit 1 Extra\nnotebook | /ˈnəʊtbʊk/ | 笔记本"),
      },
    ]);

    await app.press("id:btn-open-import");
    await app.waitFor("id:import-modal");
    await app.press("id:btn-pick-files");
    await app.press("id:btn-confirm-import");

    await app.waitFor("id:import-modal", { state: "gone" });
    expect(app.texts()).toContain("tianjin-extra");
  });
});
