import {
  MONSTER_IDS,
  type Book,
  type ImportParseResult,
  type Unit,
  type VocabWord,
} from "../types";
import { normalizeWordKey } from "./vocab/index";

export const SAMPLE_IMPORT_TEXT = `# Unit 1 Sports 运动
jump | /dʒʌmp/ | 跳 | 动词 · 向上跃起
swim | /swɪm/ | 游泳 | 动词 · 水中运动
basketball | /ˈbɑːskɪtbɔːl/ | 篮球
football | /ˈfʊtbɔːl/ | 足球
be good at | /bi ɡʊd æt/ | 擅长

# Unit 2 Weather 天气
sunny | /ˈsʌni/ | 阳光充足的
rainy | /ˈreɪni/ | 多雨的
cloudy | /ˈklaʊdi/ | 多云的
snowy | /ˈsnəʊi/ | 下雪多的
umbrella | /ʌmˈbrelə/ | 伞`;

function sanitizeEnglish(raw: string): string {
  return raw
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u00A0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function makeCode(index: number): string {
  return String(index + 1).padStart(2, "0");
}

function splitUnitTitle(rawTitle: string): { name: string; zhName: string } {
  const cleaned = rawTitle.trim();
  if (!cleaned) return { name: "Custom Unit", zhName: "自定义单元" };

  // Pattern: "Unit 1 Sports 运动" or "Sports · 运动" or "Sports - 运动"
  const sepMatch = cleaned.match(/^(.+?)\s*[·\-—:|：]\s*([\u4e00-\u9fff].*)$/);
  if (sepMatch) {
    return {
      name: sepMatch[1].trim(),
      zhName: sepMatch[2].trim(),
    };
  }

  const trailingCjk = cleaned.match(/^([A-Za-z0-9\s'’.\-!?&]+?)\s+([\u4e00-\u9fff].*)$/);
  if (trailingCjk) {
    return {
      name: trailingCjk[1].trim(),
      zhName: trailingCjk[2].trim(),
    };
  }

  return { name: cleaned, zhName: cleaned };
}

function extractPhonetic(parts: string[]): { cleanParts: string[]; phonetic: string } {
  let phonetic = "";
  const cleanParts: string[] = [];

  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;

    if (!phonetic && (/^\/[^/]+\/$/.test(trimmed) || /^\[[^\]]+\]$/.test(trimmed))) {
      phonetic = trimmed;
      continue;
    }

    const inlineMatch = trimmed.match(/^(.*?)\s*(\/[^/]+\/|\[[^\]]+\])\s*$/);
    if (!phonetic && inlineMatch && /[A-Za-z]/.test(inlineMatch[1])) {
      phonetic = inlineMatch[2].trim();
      const rest = inlineMatch[1].trim();
      if (rest) cleanParts.push(rest);
      continue;
    }

    cleanParts.push(trimmed);
  }

  return { cleanParts, phonetic };
}

function parseDelimitedRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r") {
      continue;
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function isUnitHeaderLine(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  let m = trimmed.match(/^#{1,3}\s+(.+)$/);
  if (m) return m[1].trim();

  m = trimmed.match(/^\[([^\]]+)\]$/);
  if (m && !/^[^a-zA-Z\u4e00-\u9fff]+$/.test(m[1])) return m[1].trim();

  m = trimmed.match(/^={2,}\s*(.+?)\s*=*$/);
  if (m) return m[1].trim();

  if (!/[|\t：]/.test(trimmed)) {
    m = trimmed.match(/^(?:Unit|Lesson)\s+\d+(?:\s*[:：\-—.]\s*|\s+)(.+)$/i);
    if (m) {
      const prefix = trimmed.match(/^(?:Unit|Lesson)\s+\d+/i)?.[0] ?? "Unit";
      return `${prefix} ${m[1].trim()}`;
    }

    m = trimmed.match(/^(?:Unit|Lesson)\s+\d+\s*$/i);
    if (m) return trimmed;

    m = trimmed.match(
      /^(第[一二三四五六七八九十百\d]+\s*[单元课])(?:\s*[:：\-—.]\s*(.+)|\s+(.+))?$/
    );
    if (m) {
      const rest = (m[2] ?? m[3] ?? "").trim();
      return rest ? `${m[1]} ${rest}` : m[1];
    }
  }

  return null;
}

function splitWordLine(rawLine: string): VocabWord | null {
  let line = rawLine.trim();
  if (!line) return null;
  if (line.startsWith("//") || line.startsWith(";")) return null;

  line = line.replace(/^\d{1,3}[.)、]\s+/, "").replace(/^[-*•]\s+/, "").trim();
  if (!line) return null;

  let parts: string[] | null = null;
  if (line.includes("|")) {
    parts = line.split("|");
  } else if (line.includes("\t")) {
    parts = line.split("\t");
  } else if (/\s+[-—–]\s+/.test(line)) {
    parts = line.split(/\s+[-—–]\s+/);
  } else {
    const colonIdx = line.search(/[:：]/);
    if (colonIdx > 0) {
      const left = line.slice(0, colonIdx).trim();
      const right = line.slice(colonIdx + 1).trim();
      if (/[A-Za-z]/.test(left) && right) {
        parts = [left, right];
      }
    }
  }

  if (!parts) {
    const commaMatch = line.match(/^([A-Za-z0-9\s'’.\-/()]+?)\s*[,，]\s*(.+)$/);
    if (commaMatch && /[A-Za-z]/.test(commaMatch[1])) {
      parts = [commaMatch[1], commaMatch[2]];
    }
  }

  if (!parts) {
    const cjkMatch = line.match(
      /^([A-Za-z][A-Za-z0-9\s'’.\-()]*?)\s+(\/[^/]+\/\s*|\[[^\]]+\]\s*)?([\u4e00-\u9fff\u3000-\u303f\uff00-\uffef].*)$/
    );
    if (cjkMatch) {
      parts = [cjkMatch[1]];
      if (cjkMatch[2]) parts.push(cjkMatch[2]);
      parts.push(cjkMatch[3]);
    }
  }

  if (!parts) {
    const { cleanParts, phonetic } = extractPhonetic([line]);
    const en = sanitizeEnglish(cleanParts[0] ?? "");
    if (!en || !/[A-Za-z]/.test(en)) return null;
    return { en, zh: en, phonetic };
  }

  const { cleanParts, phonetic } = extractPhonetic(parts);
  if (cleanParts.length === 0) return null;

  const en = sanitizeEnglish(cleanParts[0]);
  if (!en || !/[A-Za-z]/.test(en)) return null;

  const zh = (cleanParts[1] ?? "").trim();
  const hint = cleanParts.length >= 3 ? cleanParts.slice(2).join(" · ").trim() : undefined;

  return {
    en,
    zh: zh || en,
    phonetic,
    hint: hint || undefined,
  };
}

function makeUnit(
  idx: number,
  rawName: string,
  rawWords: VocabWord[],
  warnings: string[],
  opts?: { code?: string; zhName?: string; subtitle?: string; bossIndex?: number }
): Unit | null {
  const seen = new Set<string>();
  const words: VocabWord[] = [];

  for (const w of rawWords) {
    const key = normalizeWordKey(w.en);
    if (!key) continue;
    if (seen.has(key)) {
      warnings.push(`单元「${rawName}」中存在重复单词 "${w.en}"，已自动去重`);
      continue;
    }
    seen.add(key);
    words.push(w);
  }

  if (words.length === 0) return null;

  const parsedTitle = splitUnitTitle(rawName);
  const name = parsedTitle.name;
  const zhName = opts?.zhName?.trim() || parsedTitle.zhName;
  const bossIdx =
    typeof opts?.bossIndex === "number" && Number.isInteger(opts.bossIndex)
      ? ((opts.bossIndex % MONSTER_IDS.length) + MONSTER_IDS.length) % MONSTER_IDS.length
      : idx % MONSTER_IDS.length;

  return {
    id: `custom-u-${Date.now()}-${idx + 1}`,
    code: opts?.code?.trim() || makeCode(idx),
    unitNumber: idx + 1,
    name,
    zhName,
    subtitle: opts?.subtitle?.trim() || (zhName !== name ? `${name} · ${zhName}` : name),
    bossIndex: bossIdx,
    bossId: MONSTER_IDS[bossIdx],
    words,
  };
}

function tryParseJson(
  text: string,
  fallbackBookName: string,
  fallbackUnitName: string
): ImportParseResult | null {
  if (!text.startsWith("{") && !text.startsWith("[")) return null;

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }

  const units: Unit[] = [];
  const warnings: string[] = [];
  let bookName = fallbackBookName;
  let skippedLines = 0;

  const parseRawWordList = (rawList: unknown[]): VocabWord[] => {
    const out: VocabWord[] = [];
    for (const item of rawList) {
      if (typeof item === "string") {
        const parsed = splitWordLine(item);
        if (parsed) out.push(parsed);
        else skippedLines++;
      } else if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        const enRaw = rec.en ?? rec.english ?? rec.word ?? rec.term;
        const zhRaw = rec.zh ?? rec.chinese ?? rec.meaning ?? rec.cn ?? rec.translation ?? "";
        const phRaw = rec.phonetic ?? rec.ipa ?? rec.pronunciation ?? "";
        const hintRaw = rec.hint ?? rec.pos ?? rec.tip ?? rec.note;

        if (typeof enRaw === "string") {
          const en = sanitizeEnglish(enRaw);
          if (en && /[A-Za-z]/.test(en)) {
            const zhStr = typeof zhRaw === "string" ? zhRaw.trim() : String(zhRaw ?? "").trim();
            if (!zhStr) {
              warnings.push(`单词 "${en}" 缺少中文释义，已暂时以英文占位`);
            }
            out.push({
              en,
              zh: zhStr || en,
              phonetic: typeof phRaw === "string" ? phRaw.trim() : "",
              hint: typeof hintRaw === "string" && hintRaw.trim() ? hintRaw.trim() : undefined,
            });
          } else {
            skippedLines++;
          }
        } else {
          skippedLines++;
        }
      } else {
        skippedLines++;
      }
    }
    return out;
  };

  const pushUnit = (
    name: string,
    rawWords: unknown[],
    opts?: { code?: string; zhName?: string; subtitle?: string; bossIndex?: number }
  ) => {
    const built = makeUnit(units.length, name, parseRawWordList(rawWords), warnings, opts);
    if (built) units.push(built);
  };

  if (Array.isArray(data)) {
    if (
      data.length > 0 &&
      typeof data[0] === "object" &&
      data[0] !== null &&
      "words" in data[0]
    ) {
      for (let i = 0; i < data.length; i++) {
        const u = data[i] as Record<string, unknown>;
        if (Array.isArray(u.words)) {
          pushUnit(
            typeof u.name === "string" ? u.name : `${fallbackUnitName} ${i + 1}`,
            u.words,
            {
              code: typeof u.code === "string" ? u.code : undefined,
              zhName: typeof u.zhName === "string" ? u.zhName : undefined,
              subtitle: typeof u.subtitle === "string" ? u.subtitle : undefined,
              bossIndex: typeof u.bossIndex === "number" ? u.bossIndex : undefined,
            }
          );
        }
      }
    } else if (
      data.length > 0 &&
      typeof data[0] === "object" &&
      data[0] !== null &&
      "unit" in data[0]
    ) {
      const grouped = new Map<string, unknown[]>();
      for (const row of data) {
        const rec = row as Record<string, unknown>;
        const uName =
          typeof rec.unit === "string" && rec.unit.trim() ? rec.unit.trim() : fallbackUnitName;
        const list = grouped.get(uName) ?? [];
        list.push(row);
        grouped.set(uName, list);
      }
      for (const [uName, list] of grouped.entries()) {
        pushUnit(uName, list);
      }
    } else {
      pushUnit(fallbackUnitName, data);
    }
  } else if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (typeof obj.name === "string" && obj.name.trim()) {
      bookName = obj.name.trim();
    }
    if (Array.isArray(obj.units)) {
      for (let i = 0; i < obj.units.length; i++) {
        const u = obj.units[i] as Record<string, unknown>;
        if (u && typeof u === "object" && Array.isArray(u.words)) {
          pushUnit(
            typeof u.name === "string" ? u.name : `${fallbackUnitName} ${i + 1}`,
            u.words,
            {
              code: typeof u.code === "string" ? u.code : undefined,
              zhName: typeof u.zhName === "string" ? u.zhName : undefined,
              subtitle: typeof u.subtitle === "string" ? u.subtitle : undefined,
              bossIndex: typeof u.bossIndex === "number" ? u.bossIndex : undefined,
            }
          );
        }
      }
    } else if (Array.isArray(obj.words)) {
      pushUnit(fallbackUnitName, obj.words);
    }
  }

  const totalWords = units.reduce((acc, u) => acc + u.words.length, 0);
  return { format: "json", bookName, units, totalWords, skippedLines, warnings };
}

function tryParseCsvOrTsv(
  text: string,
  fallbackBookName: string,
  fallbackUnitName: string
): ImportParseResult | null {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return null;

  const first = lines[0].toLowerCase();
  const isTsv =
    first.includes("\t") &&
    lines.every((l) => l.includes("\t") || isUnitHeaderLine(l) !== null);
  const looksLikeHeader =
    /(english|word|\ben\b|单词|英文)/.test(first) &&
    /(chinese|meaning|\bzh\b|中文|释义|unit|单元|phonetic|音标)/.test(first);
  const hasQuotedCsv = lines.some((l) => l.includes('"') && l.includes(","));

  if (!looksLikeHeader && !isTsv && !hasQuotedCsv) {
    return null;
  }

  const format: "csv" | "tsv" = isTsv && !first.includes(",") ? "tsv" : "csv";
  const delimiter = format === "tsv" ? "\t" : ",";
  const rows = parseDelimitedRows(text, delimiter);
  if (rows.length === 0) return null;

  let startIdx = 0;
  let unitCol = -1;
  let enCol = 0;
  let zhCol = 1;
  let phCol = -1;
  let hintCol = -1;

  if (looksLikeHeader) {
    startIdx = 1;
    const headers = rows[0].map((h) => h.toLowerCase().trim());
    unitCol = headers.findIndex((h) => /^(unit|lesson|chapter|单元)$/.test(h));
    const foundEn = headers.findIndex((h) => /^(en|english|word|term|单词|英文)$/.test(h));
    const foundZh = headers.findIndex((h) =>
      /^(zh|cn|chinese|meaning|translation|中文|释义)$/.test(h)
    );
    const foundPh = headers.findIndex((h) => /^(phonetic|ipa|pronunciation|音标)$/.test(h));
    const foundHint = headers.findIndex((h) => /^(hint|pos|tip|note|提示|词性)$/.test(h));
    if (foundEn >= 0) enCol = foundEn;
    if (foundZh >= 0) zhCol = foundZh;
    if (foundPh >= 0) phCol = foundPh;
    if (foundHint >= 0) hintCol = foundHint;
  } else if (
    rows[0].length >= 3 &&
    /^(unit|lesson|第)/i.test(rows[0][0]) &&
    /[A-Za-z]/.test(rows[0][1])
  ) {
    unitCol = 0;
    enCol = 1;
    zhCol = 2;
    phCol = rows[0].length >= 4 ? 3 : -1;
    hintCol = rows[0].length >= 5 ? 4 : -1;
  } else if (
    rows[0].length >= 3 &&
    (/^\/[^/]+\/$/.test(rows[0][1]) || /^\[[^\]]+\]$/.test(rows[0][1]))
  ) {
    // Columns like: en, /ipa/, zh, [hint]
    enCol = 0;
    phCol = 1;
    zhCol = 2;
    hintCol = rows[0].length >= 4 ? 3 : -1;
  }

  const grouped = new Map<string, VocabWord[]>();
  const warnings: string[] = [];
  let currentUnitName = fallbackUnitName;
  let skippedLines = 0;

  for (let i = startIdx; i < rows.length; i++) {
    const row = rows[i];
    if (row.length === 1) {
      const hdr = isUnitHeaderLine(row[0]);
      if (hdr) {
        currentUnitName = hdr;
        if (!grouped.has(hdr)) grouped.set(hdr, []);
        continue;
      }
    }

    const unitName = unitCol >= 0 && row[unitCol] ? row[unitCol].trim() : currentUnitName;
    const rawEn = row[enCol] ?? "";
    const rawZh = zhCol >= 0 ? row[zhCol] ?? "" : "";
    const rawPh = phCol >= 0 ? row[phCol] ?? "" : "";
    const rawHint = hintCol >= 0 ? row[hintCol] ?? "" : "";

    const { cleanParts, phonetic } = extractPhonetic([rawEn, rawPh]);
    const en = sanitizeEnglish(cleanParts[0] ?? "");
    if (!en || !/[A-Za-z]/.test(en)) {
      skippedLines++;
      continue;
    }

    const zhTrimmed = rawZh.trim();
    if (!zhTrimmed) {
      warnings.push(`第 ${i + 1} 行单词 "${en}" 缺少中文释义`);
    }

    const entry: VocabWord = {
      en,
      zh: zhTrimmed || en,
      phonetic: phonetic || rawPh.trim(),
      hint: rawHint.trim() || undefined,
    };

    const list = grouped.get(unitName) ?? [];
    list.push(entry);
    grouped.set(unitName, list);
  }

  const units: Unit[] = [];
  for (const [uName, rawWords] of grouped.entries()) {
    const built = makeUnit(units.length, uName, rawWords, warnings);
    if (built) units.push(built);
  }

  const totalWords = units.reduce((acc, u) => acc + u.words.length, 0);
  return { format, bookName: fallbackBookName, units, totalWords, skippedLines, warnings };
}

/**
 * Parses custom vocabulary input in plain text, CSV, TSV, or JSON formats.
 */
export function parseWordbookText(
  raw: string,
  fallbackBookName = "自定义词库",
  fallbackUnitName = "Unit 1"
): ImportParseResult {
  const clean = raw.replace(/^\uFEFF/, "").trim();
  if (!clean) {
    return {
      format: "text",
      bookName: fallbackBookName,
      units: [],
      totalWords: 0,
      skippedLines: 0,
      warnings: [],
    };
  }

  const jsonResult = tryParseJson(clean, fallbackBookName, fallbackUnitName);
  if (jsonResult) return jsonResult;

  const csvResult = tryParseCsvOrTsv(clean, fallbackBookName, fallbackUnitName);
  if (csvResult) return csvResult;

  const lines = clean.split(/\r?\n/);
  const units: Unit[] = [];
  const warnings: string[] = [];
  let currentName = fallbackUnitName;
  let currentWords: VocabWord[] = [];
  let skippedLines = 0;

  const flushUnit = () => {
    if (currentWords.length === 0) return;
    const built = makeUnit(units.length, currentName, currentWords, warnings);
    if (built) units.push(built);
    currentWords = [];
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const header = isUnitHeaderLine(trimmed);
    if (header !== null) {
      flushUnit();
      currentName = header;
      continue;
    }

    const parsed = splitWordLine(trimmed);
    if (parsed) {
      currentWords.push(parsed);
    } else {
      skippedLines++;
    }
  }
  flushUnit();

  const totalWords = units.reduce((acc, u) => acc + u.words.length, 0);
  return {
    format: "text",
    bookName: fallbackBookName,
    units,
    totalWords,
    skippedLines,
    warnings,
  };
}

/**
 * Converts an ImportParseResult into a persistable custom Book ready for boss battles.
 */
export function buildCustomBookFromParse(
  parsed: ImportParseResult,
  nameOverride?: string
): Book {
  const stamp = Date.now();
  const title = (nameOverride ?? parsed.bookName).trim() || "自定义词库";
  const shortLabel = title.length <= 4 ? title : `${title.slice(0, 3)}…`;

  return {
    id: `custom-${stamp}-${Math.floor(Math.random() * 10000)}`,
    name: title,
    shortName: shortLabel,
    grade: 0,
    semester: "custom",
    edition: "自定义导入词库",
    description: `自定义导入 · ${parsed.units.length} 个单元 · ${parsed.totalWords} 个单词`,
    builtin: false,
    units: parsed.units.map((u, idx) => {
      const bossIndex = idx % MONSTER_IDS.length;
      return {
        ...u,
        id: `custom-${stamp}-u${idx + 1}`,
        code: u.code || makeCode(idx),
        unitNumber: idx + 1,
        bossIndex,
        bossId: MONSTER_IDS[bossIndex],
      };
    }),
  };
}
