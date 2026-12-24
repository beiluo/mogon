import type { MonsterAnimState, MonsterDef, MonsterId } from "../types";

const BASE_IMAGE_STYLE =
  "AAA 3D fantasy RPG boss creature render, Unreal Engine 5 cinematic studio lighting, ultra-detailed sculpted anatomy, symmetrical front-facing boss battle stance facing directly toward the camera, epic cool heroic-fantasy monster design suitable for kids with no gore or blood. Full creature centered cleanly in frame with generous 20% pure black empty margin on all four edges (top, bottom, left, right) so wings, horns, limbs, weapons, and tails never touch or clip the border. Isolated strictly on a completely solid pure pitch-black #000000 background, zero floor, zero scenery, zero smoke touching edges, zero text, zero watermark.";

const VIDEO_LOCK =
  "Fixed locked-off static camera, centered 1:1 framing, completely solid pure pitch-black #000000 background with zero floor and zero scenery, keep the entire creature safely inside frame margins without clipping edges, crisp AAA 3D game boss animation.";

function makeVideoPrompts(spec: {
  subject: string;
  idleDetail: string;
  attackDetail: string;
  hitDetail: string;
  deathDetail: string;
}): Record<MonsterAnimState, string> {
  return {
    idle: `${VIDEO_LOCK} Seamless 4-second looping idle animation: ${spec.subject} holds a commanding stance with rhythmic breathing, ${spec.idleDetail}, glowing energy core pulsing steadily, returning smoothly to the exact starting pose on the final frame.`,
    attack: `${VIDEO_LOCK} 4-second dramatic boss attack animation: starting from the base stance, ${spec.subject} coils back briefly to charge radiant energy, then lunges forward toward the viewer unleashing ${spec.attackDetail}, eyes flaring intensely, before pulling back toward its centered stance.`,
    hit: `${VIDEO_LOCK} 4-second impact stagger reaction: starting from the base stance, ${spec.subject} is struck squarely from the front by an invisible shockwave, jolting backward and twisting with a burst of bright impact sparks, ${spec.hitDetail}, then bracing back into guard.`,
    death: `${VIDEO_LOCK} 4-second epic defeat dissolve animation: starting from the base stance, dazzling cracks of light erupt across ${spec.subject}'s body as its core overloads; it rears back in a final dramatic cry, ${spec.deathDetail}, dissolving completely into fading luminous motes until the final frame is pure pitch-black #000000.`,
  };
}

export const MONSTERS: readonly MonsterDef[] = [
  {
    index: 0,
    id: "inferno-drake",
    name: "赤焰炎龙",
    enName: "Inferno Drake",
    title: "熔岩锻炉守护者",
    arenaName: "熔岩锻炉 · Volcanic Forge",
    element: "fire",
    lore: "沉睡在火山地心的赤焰巨龙，胸口燃烧着永不熄灭的熔岩龙心。每一次精准拼写都会化作寒铁利刃，击碎它的烈焰护甲！",
    taunt: "吼——敢不敢用你的单词扑灭我的龙焰！",
    defeatLine: "不可思议……我的熔岩龙焰竟然被你的词汇熄灭了！",
    arena: {
      skyTop: "#12070a",
      skyBottom: "#3d1610",
      floorTop: "#2c1411",
      floorBottom: "#0a0507",
      rimGlow: "#ff6b2b",
      accent: "#ff5722",
      particleColor: "#ff9a3c",
      particleSecondary: "#ffd26a",
      particleStyle: "embers",
      shadowTint: "rgba(18, 4, 2, 0.86)",
      groundFog: "rgba(255, 92, 36, 0.14)",
    },
    prompts: {
      imagePrompt: `A fearsome crimson fire dragon boss (Inferno Drake) hovering front-facing with majestic dark-red bat wings spread evenly within frame, sculpted obsidian-crimson scales, curved dark horns, blazing amber eyes, and a fiercely glowing cracked molten-orange magma rune core on its chest. Warm volcanic orange-red rim lighting tracing the wings and shoulders. ${BASE_IMAGE_STYLE}`,
      videoPrompts: makeVideoPrompts({
        subject: "the crimson fire dragon",
        idleDetail:
          "powerful bat wings beating slowly and steadily, tail swaying beneath, glowing orange embers drifting lazily off its heated scales",
        attackDetail:
          "a blazing torrent of golden-orange dragon fire and glowing sparks roaring straight toward the camera while spreading its wings wide",
        hitDetail:
          "wings snapping back defensively, head snapping upward with molten sparks scattering from its chest armor",
        deathDetail:
          "its crimson scales shattering into floating red-gold embers and ash curls that rise upward",
      }),
    },
  },
  {
    index: 1,
    id: "frostfang-wolf",
    name: "霜晶冰狼",
    enName: "Frostfang Wolf",
    title: "极光冰裂谷之主",
    arenaName: "极光冰裂谷 · Glacial Rift",
    element: "ice",
    lore: "驰骋在万丈冰川上的巨型霜狼，背脊生长着半透明的冰蓝水晶，呼出的极地寒风能把犹豫的字母冻成霜花！",
    taunt: "嗷呜——你的手速跟得上极地暴风雪吗？",
    defeatLine: "好炽热的拼写力量……极地坚冰都被你融化了！",
    arena: {
      skyTop: "#061121",
      skyBottom: "#143757",
      floorTop: "#112840",
      floorBottom: "#050b16",
      rimGlow: "#4de2ff",
      accent: "#38bdf8",
      particleColor: "#9beeff",
      particleSecondary: "#e0f8ff",
      particleStyle: "snow",
      shadowTint: "rgba(4, 14, 30, 0.85)",
      groundFog: "rgba(77, 226, 255, 0.14)",
    },
    prompts: {
      imagePrompt: `A majestic giant arctic frost wolf boss (Frostfang Wolf) in a powerful front-facing crouch, thick silver-white and ice-blue layered fur, jagged translucent glowing cyan ice crystals erupting along its shoulders and mane, luminous icy-blue eyes, and a radiant diamond frost core glowing on its chest. Crisp glacial cyan rim lighting outlining its silhouette. ${BASE_IMAGE_STYLE}`,
      videoPrompts: makeVideoPrompts({
        subject: "the giant frost crystal wolf",
        idleDetail:
          "frosty white breath drifting softly from its jaws, dorsal ice crystals shimmering, furry tail swaying gently behind it",
        attackDetail:
          "a ferocious forward pounce and howling blast of swirling cyan frost mist and razor-bright ice crystals toward the viewer",
        hitDetail:
          "icy shards flaking off its crystal mane as it skids backward with a fierce snarl and bright cyan sparks",
        deathDetail:
          "its crystal armor cracking into sparkling cyan ice dust and shimmering snowflakes that spiral away",
      }),
    },
  },
  {
    index: 2,
    id: "volt-lion",
    name: "雷霆机甲狮",
    enName: "Volt Lion",
    title: "风暴雷霆堡统帅",
    arenaName: "风暴雷霆堡 · Storm Citadel",
    element: "lightning",
    lore: "披挂磁浮合金装甲的雷电雄狮，鬃毛由跃动的蓝金电弧编织而成。只有雷厉风行的拼写节奏才能击穿它的高压护盾！",
    taunt: "滋啦——在万伏雷鸣落下前拼完这个词吧！",
    defeatLine: "能量过载……你的大脑运算速度比超算还快！",
    arena: {
      skyTop: "#090b1d",
      skyBottom: "#1f2752",
      floorTop: "#181e3b",
      floorBottom: "#060711",
      rimGlow: "#5cd8ff",
      accent: "#facc15",
      particleColor: "#ffe066",
      particleSecondary: "#63e6ff",
      particleStyle: "sparks",
      shadowTint: "rgba(6, 8, 24, 0.87)",
      groundFog: "rgba(92, 216, 255, 0.13)",
    },
    prompts: {
      imagePrompt: `An ultra-cool cyber-fantasy lightning mecha lion boss (Volt Lion) standing front-facing in a heroic battle stance, sleek dark cobalt-titanium and brushed gold armored plating, a blazing mane made of crackling electric cyan and golden plasma arcs, glowing reactor core on its chest, bright electric yellow eyes. Sharp electric-blue and gold rim lighting. ${BASE_IMAGE_STYLE}`,
      videoPrompts: makeVideoPrompts({
        subject: "the armored lightning mecha lion",
        idleDetail:
          "electric cyan and gold lightning arcs crackling continuously through its plasma mane, armored vents humming and pulsing",
        attackDetail:
          "a thunderous roar and forward claw lunge unleashing a dazzling surge of golden-blue lightning bolts toward the camera",
        hitDetail:
          "electric short-circuit sparks bursting across its shoulder plates as the heavy armored lion staggers backward",
        deathDetail:
          "its golden reactor core shorting out in cascading electric arcs as armored fragments vaporize into bright blue-gold sparks",
      }),
    },
  },
  {
    index: 3,
    id: "bramble-phantom",
    name: "幽影毒藤妖",
    enName: "Bramble Phantom",
    title: "荧光幽暗林灵主",
    arenaName: "荧光幽暗林 · Bioluminescent Forest",
    element: "nature",
    lore: "由千年荧光古藤与翡翠灵花凝聚而成的森林守护灵，周身舞动着发光藤蔓与梦幻孢子，最爱考验勇者的专注力！",
    taunt: "沙沙……别被我的荧光藤蔓绕晕了字母顺序哦！",
    defeatLine: "整片荧光森林都记住了你的名字，词林勇者！",
    arena: {
      skyTop: "#051310",
      skyBottom: "#10362a",
      floorTop: "#0d261e",
      floorBottom: "#040b09",
      rimGlow: "#4dff9e",
      accent: "#34d399",
      particleColor: "#6effb2",
      particleSecondary: "#c4ff70",
      particleStyle: "spores",
      shadowTint: "rgba(3, 16, 11, 0.86)",
      groundFog: "rgba(77, 255, 158, 0.13)",
    },
    prompts: {
      imagePrompt: `A mysterious bioluminescent forest spirit boss (Bramble Phantom) floating front-facing, sculpted from dark gnarled emerald-bark vines, glowing neon-jade thorn tendrils, luminous lotus-like shoulder petals, radiant lime-emerald eyes under an antlered leafy crown, and a glowing emerald heart seed in its chest. Vibrant bioluminescent jade-green rim lighting. ${BASE_IMAGE_STYLE}`,
      videoPrompts: makeVideoPrompts({
        subject: "the bioluminescent vine phantom",
        idleDetail:
          "luminous emerald vines and glowing petals swaying rhythmically in mid-air while tiny jade spores float gently upward",
        attackDetail:
          "a sudden whip-lash forward thrust of glowing thorn tendrils accompanied by a bright emerald wave of bioluminescent spores toward the viewer",
        hitDetail:
          "glowing leaves and neon-green spores scattering outward as its vine torso recoils and curls defensively",
        deathDetail:
          "its wooden vines unraveling into bursts of luminous emerald petals and glowing firefly spores drifting into darkness",
      }),
    },
  },
  {
    index: 4,
    id: "astral-golem",
    name: "星穹水晶傀儡",
    enName: "Astral Golem",
    title: "星光古遗迹守望者",
    arenaName: "星光古遗迹 · Starlight Ruins",
    element: "astral",
    lore: "由悬浮星辰石与紫晶核心铸成的古代巨像，胸膛里旋转着微缩星系，只有真正掌握星语单词的人才能通过它的试炼！",
    taunt: "嗡鸣……向浩瀚星辰证明你的记忆力吧！",
    defeatLine: "星轨重归宁静……你的智慧比银河更加耀眼！",
    arena: {
      skyTop: "#0a071b",
      skyBottom: "#25174a",
      floorTop: "#1a1236",
      floorBottom: "#060411",
      rimGlow: "#b975ff",
      accent: "#a855f7",
      particleColor: "#d8a8ff",
      particleSecondary: "#7dd3fc",
      particleStyle: "stars",
      shadowTint: "rgba(10, 5, 26, 0.87)",
      groundFog: "rgba(185, 117, 255, 0.14)",
    },
    prompts: {
      imagePrompt: `An awe-inspiring cosmic crystal golem boss (Astral Golem) floating front-facing with magnetically suspended obsidian-indigo stone limbs, faceted glowing amethyst and violet stardust crystals embedded across its broad shoulders, a spinning miniature violet-gold galaxy core hovering inside its open chest cavity, glowing arcane star-rune visor eyes. Vivid violet-magenta astral rim lighting. ${BASE_IMAGE_STYLE}`,
      videoPrompts: makeVideoPrompts({
        subject: "the cosmic crystal golem",
        idleDetail:
          "its detached stone forearms hovering gently with magnetic hum, the miniature galaxy core rotating smoothly inside its chest, tiny stardust glittering",
        attackDetail:
          "both floating crystal fists slamming forward as a radiant ring of purple-gold arcane starlight blasts toward the camera",
        hitDetail:
          "its hovering stone segments rattling apart slightly with flashes of violet arcane sparks before snapping back into alignment",
        deathDetail:
          "its magnetic gravity failing as violet crystals and glowing runes fracture into a swirling nebula of fading starlight",
      }),
    },
  },
  {
    index: 5,
    id: "dune-scarab",
    name: "沙暴金甲蝎",
    enName: "Dune Scarab",
    title: "黑曜沙暴原霸主",
    arenaName: "黑曜沙暴原 · Obsidian Desert",
    element: "sand",
    lore: "身披太阳黄金甲壳的沙漠巨蝎，巨螯镌刻着古代法老符文，尾针蓄满金色沙暴能量，守护着失落的黄金词典！",
    taunt: "咔嚓——在金色沙暴席卷而来前拼出密语！",
    defeatLine: "金甲碎裂……黄金词典属于最博学的探险家！",
    arena: {
      skyTop: "#150d06",
      skyBottom: "#452a13",
      floorTop: "#301e0f",
      floorBottom: "#0c0704",
      rimGlow: "#ffbe3d",
      accent: "#f59e0b",
      particleColor: "#ffd166",
      particleSecondary: "#f97316",
      particleStyle: "sand",
      shadowTint: "rgba(20, 11, 3, 0.87)",
      groundFog: "rgba(255, 190, 61, 0.14)",
    },
    prompts: {
      imagePrompt: `A regal giant golden-armored desert scorpion boss (Dune Scarab) posed symmetrically front-facing, polished dark-bronze obsidian carapace inlaid with luminous gold pharaoh sun runes, twin armored pincers raised defensively, segmented glowing amber tail arched cleanly overhead inside frame, bright solar-amber eyes and chest jewel. Warm sunlit golden-amber rim lighting. ${BASE_IMAGE_STYLE}`,
      videoPrompts: makeVideoPrompts({
        subject: "the golden-armored desert scorpion",
        idleDetail:
          "heavy twin pincers flexing rhythmically, glowing golden tail stinger swaying overhead, shimmering grains of golden sand drifting around its armor",
        attackDetail:
          "its arched tail snapping forward over its head to fire a blazing solar-gold sandstorm shockwave while both pincers strike toward the viewer",
        hitDetail:
          "golden sparks ricocheting off its thick carapace as the giant scorpion rears backward and shields its face with its pincers",
        deathDetail:
          "its gilded obsidian plates cracking open and crumbling into a sparkling cascade of golden sand motes that blow away into darkness",
      }),
    },
  },
  {
    index: 6,
    id: "abyssal-leviathan",
    name: "深海渊鲲兽",
    enName: "Abyssal Leviathan",
    title: "沉渊海沟古神兽",
    arenaName: "沉渊海沟 · Sunken Trench",
    element: "abyss",
    lore: "遨游在荧光深海沟中的远古海龙鲲，透明鳍翼点缀着水母般梦幻的青蓝星斑，一摆尾就能掀起潮汐漩涡！",
    taunt: "咕噜——深海的潮汐漩涡就要涌来啦！",
    defeatLine: "海面恢复平静……你征服了整片词汇之海！",
    arena: {
      skyTop: "#04101c",
      skyBottom: "#0b314a",
      floorTop: "#082236",
      floorBottom: "#030912",
      rimGlow: "#2cf2d5",
      accent: "#14b8a6",
      particleColor: "#5efce8",
      particleSecondary: "#38bdf8",
      particleStyle: "bubbles",
      shadowTint: "rgba(3, 12, 22, 0.86)",
      groundFog: "rgba(44, 242, 213, 0.13)",
    },
    prompts: {
      imagePrompt: `A majestic bioluminescent deep-sea dragon-whale leviathan boss (Abyssal Leviathan) hovering gracefully front-facing, sleek midnight-teal armored scales, wide translucent glowing aqua wing-like pectoral fins patterned like jellyfish bioluminescence, luminous coral-pearl horns, glowing aquamarine eyes and chest lantern core. Radiant deep-sea turquoise rim lighting. ${BASE_IMAGE_STYLE}`,
      videoPrompts: makeVideoPrompts({
        subject: "the bioluminescent deep-sea leviathan",
        idleDetail:
          "wide translucent aqua fins undulating smoothly like underwater wings, bioluminescent patterns pulsing in waves, glowing bubbles rising around it",
        attackDetail:
          "its jaws opening wide to unleash a surging luminous turquoise tidal vortex and shimmering water-light beam straight toward the camera",
        hitDetail:
          "rippling rings of aqua light flaring across its scales as the leviathan banks sharply backward with fluttering fins",
        deathDetail:
          "its glowing aqua body dispersing into hundreds of shimmering turquoise bubbles and bioluminescent light trails rising into darkness",
      }),
    },
  },
  {
    index: 7,
    id: "umbra-batlord",
    name: "暗夜翼蝠王",
    enName: "Umbra Batlord",
    title: "绯月尖塔夜行主",
    arenaName: "绯月尖塔 · Crimson Moon Spire",
    element: "shadow",
    lore: "盘踞在绯红月光尖塔顶端的暗影翼蝠之王，披风般的双翼缀满红宝石星纹，擅长在黑夜中发动极速俯冲！",
    taunt: "嘻嘻——在绯红月光下，你能看清每个字母吗？",
    defeatLine: "呀！黎明到来了，我的暗影披风藏不住啦！",
    arena: {
      skyTop: "#130613",
      skyBottom: "#3b1128",
      floorTop: "#280c1c",
      floorBottom: "#090309",
      rimGlow: "#ff3d7f",
      accent: "#f43f5e",
      particleColor: "#ff6699",
      particleSecondary: "#c084fc",
      particleStyle: "bats",
      shadowTint: "rgba(16, 4, 14, 0.88)",
      groundFog: "rgba(255, 61, 127, 0.13)",
    },
    prompts: {
      imagePrompt: `A stylish dark-fantasy shadow bat king boss (Umbra Batlord) hovering front-facing with royal cloak-like dark violet-black bat wings decorated with glowing crimson-ruby geometric runes, sleek tufted ears, a regal glowing magenta-crimson moon crest on its chest, bright neon-rose eyes, cool playful-menacing boss silhouette. Crisp neon crimson-magenta rim lighting. ${BASE_IMAGE_STYLE}`,
      videoPrompts: makeVideoPrompts({
        subject: "the crimson-moon shadow batlord",
        idleDetail:
          "cloak-like wings flapping with sleek nocturnal rhythm, glowing ruby wing runes pulsing, wisps of crimson-violet shadow mist curling off its shoulders",
        attackDetail:
          "sweeping its wings forward in a dramatic sonic-crimson shockwave lunge with neon-rose energy rings bursting toward the viewer",
        hitDetail:
          "folding one wing across its face in startled recoil as glowing pink-violet sparks burst from its moon crest",
        deathDetail:
          "its shadow cloak exploding into a swirl of tiny glowing crimson light-wisps and shimmering violet dust fading into night",
      }),
    },
  },
  {
    index: 8,
    id: "magma-colossus",
    name: "熔核岩石巨人",
    enName: "Magma Colossus",
    title: "灰烬地心窟泰坦",
    arenaName: "灰烬地心窟 · Cinder Cavern",
    element: "magma",
    lore: "从地心熔岩脉苏醒的巍峨玄武岩泰坦，厚重石缝间流淌着炽热金红岩浆，每一次重击都会让大地轰鸣震颤！",
    taunt: "轰隆——想撼动我的玄武岩护盾，拿出真本事！",
    defeatLine: "轰……再坚硬的玄武岩，也挡不住你坚持不懈的拼写！",
    arena: {
      skyTop: "#140a06",
      skyBottom: "#3a1b0d",
      floorTop: "#28150c",
      floorBottom: "#0b0503",
      rimGlow: "#ff8c2e",
      accent: "#ea580c",
      particleColor: "#ffaa44",
      particleSecondary: "#ff5c24",
      particleStyle: "ash",
      shadowTint: "rgba(18, 8, 4, 0.88)",
      groundFog: "rgba(255, 140, 46, 0.14)",
    },
    prompts: {
      imagePrompt: `A towering volcanic basalt rock titan boss (Magma Colossus) standing front-facing with massive sculpted craggy dark-charcoal basalt shoulders and heavy fists, bright incandescent golden-orange magma veins glowing deep between stone plates, a blazing furnace core in its chest, glowing molten-gold eyes. Dramatic warm molten-amber rim lighting. ${BASE_IMAGE_STYLE}`,
      videoPrompts: makeVideoPrompts({
        subject: "the volcanic basalt rock colossus",
        idleDetail:
          "heavy shoulders heaving with deep earthen breaths, incandescent magma fissures brightening and dimming steadily, glowing ash drifting upward",
        attackDetail:
          "raising both colossal molten fists overhead and slamming them forward, unleashing a blinding orange-gold magma shockwave toward the viewer",
        hitDetail:
          "glowing rock chips and bright orange sparks flying off its chest as the massive stone titan rocks backward heavily",
        deathDetail:
          "bright golden lava light bursting through every stone seam as the basalt blocks fracture and dissolve into drifting glowing cinders",
      }),
    },
  },
  {
    index: 9,
    id: "prism-kitsune",
    name: "幻光九尾狐",
    enName: "Prism Kitsune",
    title: "极光圣殿传说灵兽",
    arenaName: "极光圣殿 · Aurora Sanctum",
    element: "prism",
    lore: "拥有九条极光琉璃长尾的传说灵狐，周身环绕璀璨星环与圣殿光羽，是所有单词勇者梦寐以求的终极守护者！",
    taunt: "叮铃——九尾幻光已就绪，来一场华丽的巅峰对决吧！",
    defeatLine: "太精彩了！极光为你加冕，真正的单词大宗师！",
    arena: {
      skyTop: "#0b0a22",
      skyBottom: "#231a4b",
      floorTop: "#19163a",
      floorBottom: "#070615",
      rimGlow: "#ff7be5",
      accent: "#ec4899",
      particleColor: "#ff99ec",
      particleSecondary: "#67e8f9",
      particleStyle: "petals",
      shadowTint: "rgba(10, 8, 28, 0.86)",
      groundFog: "rgba(255, 123, 229, 0.14)",
    },
    prompts: {
      imagePrompt: `A breathtaking legendary nine-tailed aurora spirit fox boss (Prism Kitsune) hovering gracefully front-facing, sleek pearl-white and iridescent twilight-violet fur, nine luminous translucent crystal-aurora tails fanning symmetrically behind like a radiant halo inside frame margins, floating golden star-ring behind its head, bright cyan-magenta eyes and prism jewel on its chest. Shimmering iridescent cyan, magenta, and gold rim lighting. ${BASE_IMAGE_STYLE}`,
      videoPrompts: makeVideoPrompts({
        subject: "the legendary nine-tailed aurora kitsune",
        idleDetail:
          "all nine iridescent aurora tails waving gracefully in synchronized ribbons, its floating golden halo rotating softly while shimmering prism petals drift around it",
        attackDetail:
          "all nine tails flaring brightly forward to launch a dazzling rainbow-aurora burst of cyan, pink, and gold starlight beams toward the camera",
        hitDetail:
          "its luminous tails fluttering sharply outward with glittering prism sparks as the spirit fox darts back gracefully",
        deathDetail:
          "transforming gracefully into a radiant whirlwind of iridescent aurora petals, golden sparkles, and rainbow stardust fading gently into darkness",
      }),
    },
  },
];

export const MONSTERS_BY_ID: Record<MonsterId, MonsterDef> = Object.fromEntries(
  MONSTERS.map((m) => [m.id, m])
) as Record<MonsterId, MonsterDef>;

export function getMonsterById(id: MonsterId): MonsterDef {
  return MONSTERS_BY_ID[id] ?? MONSTERS[0];
}

export function getMonsterByIndex(index: number): MonsterDef {
  const safe = ((index % MONSTERS.length) + MONSTERS.length) % MONSTERS.length;
  return MONSTERS[safe];
}
