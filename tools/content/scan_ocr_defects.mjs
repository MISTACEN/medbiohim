#!/usr/bin/env node
/**
 * scan_ocr_defects.mjs — поиск и безопасное исправление порчи текста после OCR
 * в контентных JSON MEDBIOHIM.
 *
 *   node tools/content/scan_ocr_defects.mjs            # исправить безопасное + отчёт
 *   node tools/content/scan_ocr_defects.mjs --dry-run  # только отчёт в stdout, без записи
 *   node tools/content/scan_ocr_defects.mjs --no-fix   # отчёт на диск, файлы не менять
 *   node tools/content/scan_ocr_defects.mjs --keep-fixed # не потерять журнал прошлых правок
 *
 * Что правится автоматически (и только это):
 *   1. кириллические Н/О/С/Р внутри химических формул, где соседние символы —
 *      латиница, цифры или формульные знаки;
 *   2. двойные пробелы между словами (2–4 пробела, не отступы и не выравнивание);
 *   3. «…» → «...»;
 *   4. пробел перед , ; : ! ? и одиночной точкой.
 *
 * Всё остальное (слипшиеся слова, обрывки таблиц, дубли вариантов, 0 вместо O,
 * латиница в русском слове и т.п.) только попадает в отчёт с предложением,
 * но НЕ переписывается.
 *
 * Отчёт: data/content/ocr-defects-2026-12-07.json
 * Скрипт идемпотентен: повторный прогон на исправленном дереве ничего не меняет
 * и даёт тот же отчёт (без блока fixed).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const REPORT_REL = "data/content/ocr-defects-2026-12-07.json";

const ROOTS = [
  { path: "public/content/portals", recursive: true, fix: true },
  { path: "public/content/physiology", recursive: false, fix: true },
  { path: "public/content/knowledge", recursive: true, fix: false },
  { path: "data/chemistry", recursive: false, fix: false },
  { path: "data/diagnosticum", recursive: false, fix: false },
];

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has("--dry-run");
const NO_FIX = args.has("--no-fix") || DRY_RUN;
const KEEP_FIXED = args.has("--keep-fixed");

/* ------------------------------------------------------------------ */
/* Классификация                                                       */
/* ------------------------------------------------------------------ */

const KIND = {
  CYR_FORMULA: "cyrillic-in-formula",
  CYR_FORMULA_OTHER: "cyrillic-in-formula-other-letter",
  ZERO_FORMULA: "zero-in-formula",
  FORMULA_SUSPECT: "formula-suspect",
  LATIN_IN_WORD: "latin-in-cyrillic-word",
  MIXED_WORD: "mixed-script-word",
  CYR_IN_LATIN: "cyrillic-in-latin-token",
  GLUED_WORD: "glued-word",
  MISSING_SPACE_PUNCT: "missing-space-after-punct",
  MISSING_SPACE_COMMA: "missing-space-after-comma",
  DOUBLE_SPACE: "double-space",
  SPACE_BEFORE_PUNCT: "space-before-punct",
  ELLIPSIS: "ellipsis",
  PIPE: "pipe-fragment",
  TABLE: "table-marker",
  CURLY_QUOTES: "curly-quotes",
  REPEATED: "repeated-symbol",
  JUNK: "ocr-junk",
  PLACEHOLDER: "placeholder",
  DUP_OPTION: "duplicate-option",
  SHORT_OPTION: "short-option",
  EMPTY_OPTION: "empty-option",
  EMPTY_TEXT: "empty-text",
};

const KIND_LABEL = {
  [KIND.CYR_FORMULA]: "кириллица в химической формуле",
  [KIND.CYR_FORMULA_OTHER]: "чужая кириллица в формуле",
  [KIND.ZERO_FORMULA]: "0 вместо O в формуле",
  [KIND.FORMULA_SUSPECT]: "подозрительная формула",
  [KIND.LATIN_IN_WORD]: "латиница внутри русского слова",
  [KIND.MIXED_WORD]: "слово смешанной письменности",
  [KIND.CYR_IN_LATIN]: "кириллица внутри латинского токена",
  [KIND.GLUED_WORD]: "слипшееся слово",
  [KIND.MISSING_SPACE_PUNCT]: "нет пробела после точки/знака",
  [KIND.MISSING_SPACE_COMMA]: "нет пробела после запятой",
  [KIND.DOUBLE_SPACE]: "двойной пробел",
  [KIND.SPACE_BEFORE_PUNCT]: "пробел перед знаком препинания",
  [KIND.ELLIPSIS]: "многоточие «…»",
  [KIND.PIPE]: "обрывок таблицы (|)",
  [KIND.TABLE]: "маркер TABLE",
  [KIND.CURLY_QUOTES]: "фигурные кавычки",
  [KIND.REPEATED]: "повторяющиеся символы",
  [KIND.JUNK]: "мусор OCR (oO0/1lI)",
  [KIND.PLACEHOLDER]: "заглушка [?]",
  [KIND.DUP_OPTION]: "дубли вариантов ответа",
  [KIND.SHORT_OPTION]: "слишком короткий вариант",
  [KIND.EMPTY_OPTION]: "пустой вариант",
  [KIND.EMPTY_TEXT]: "пустой текст вопроса",
};

/** Ключи, значения которых нельзя переписывать автоматически. */
const NO_AUTOFIX_KEY = new Set([
  "answer",
  "answers",
  "acceptedAnswers",
  "correct",
  "correct_keys",
  "correctKeys",
  "answerKey",
  "id",
  "url",
  "href",
  "file",
  "filename",
  "path",
  "source_path",
  "slug",
  "image",
  "photo",
  "key",
]);

/** Гомоглифы латиница → кириллица (только для подсказки, не для автофикса). */
const TO_CYR = {
  a: "а", b: "в", c: "с", e: "е", h: "н", k: "к", m: "м", o: "о",
  p: "р", t: "т", u: "и", x: "х", y: "у",
  A: "А", B: "В", C: "С", E: "Е", H: "Н", K: "К", M: "М", O: "О",
  P: "Р", T: "Т", X: "Х",
};

const FORMULA_MAP = { Н: "H", О: "O", С: "C", Р: "P" };
const FORMULA_CHARS = new Set(Object.keys(FORMULA_MAP));

/* ------------------------------------------------------------------ */
/* Утилиты                                                             */
/* ------------------------------------------------------------------ */

function collectFiles(abs, recursive = true) {
  const out = [];
  if (!existsSync(abs)) return out;
  const st = statSync(abs);
  if (st.isFile()) {
    if (abs.endsWith(".json")) out.push(abs);
    return out;
  }
  for (const entry of readdirSync(abs, { withFileTypes: true })) {
    const p = path.join(abs, entry.name);
    if (entry.isDirectory()) {
      if (recursive) out.push(...collectFiles(p, recursive));
    } else if (entry.name.endsWith(".json")) out.push(p);
  }
  return out;
}

const isHtml = (s) => /<[a-z][^>]*>/i.test(s);

function snippet(str, index, length = 0) {
  const start = Math.max(0, index - 40);
  const end = Math.min(str.length, index + Math.max(length, 1) + 40);
  const cut = str.slice(start, end).replace(/\s*\n\s*/g, " ").trim();
  return `${start > 0 ? "…" : ""}${cut}${end < str.length ? "…" : ""}`;
}

function describeTokenFix(token) {
  return token.replace(/[НОСР]/g, (ch) => FORMULA_MAP[ch]);
}

function normalizeOption(value) {
  return String(value)
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[.,;:!?]+$/g, "");
}

/* ------------------------------------------------------------------ */
/* Разбор одного файла                                                 */
/* ------------------------------------------------------------------ */

const TOKEN_RE = /[A-Za-zА-Яа-яЁё0-9₀-₉⁰-⁹()\[\]·+\-–—=→./]{2,}/g;
const WORD_RE = /[А-Яа-яЁёA-Za-z]{3,}/g;

function scanFile(rel, abs, rootAllowsFix) {
  const raw = readFileSync(abs, "utf8");
  let data;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    return {
      defects: [
        {
          file: rel,
          path: "$",
          kind: "bad-json",
          text: String(error.message).slice(0, 180),
          confidence: "high",
        },
      ],
      changes: new Map(),
      strings: 0,
    };
  }

  const defects = [];
  const changes = new Map(); // old value -> new value (для точечной замены)
  const seen = new Map(); // `${ptr}|${kind}` -> defect
  let strings = 0;

  function addDefect(ptr, kind, text, opts = {}) {
    const key = `${ptr}|${kind}`;
    const existing = seen.get(key);
    if (existing) {
      existing.count = (existing.count || 1) + 1;
      if (opts.count) existing.count += opts.count - 1;
      return;
    }
    const defect = { file: rel, path: ptr, kind, text, confidence: opts.confidence || "medium" };
    if (opts.fix) defect.fix = opts.fix;
    if (opts.count && opts.count > 1) defect.count = opts.count;
    seen.set(key, defect);
    defects.push(defect);
  }

  function visit(value, ptr, keyName, html) {
    if (typeof value === "string") {
      strings += 1;
      const result = inspectString(value, ptr, keyName, html);
      if (result.value !== value) changes.set(value, result);
      return result.value;
    }
    if (Array.isArray(value)) {
      return value.map((item, index) => visit(item, `${ptr}[${index}]`, keyName, html));
    }
    if (value && typeof value === "object") {
      const out = {};
      for (const key of Object.keys(value)) {
        const childHtml = html || key === "html" || key === "cheatHtml";
        out[key] = visit(value[key], `${ptr}.${key}`, key, childHtml);
      }
      return out;
    }
    return value;
  }

  function inspectString(original, ptr, keyName, inheritedHtml) {
    let value = original;
    const kinds = new Set();
    const html = inheritedHtml || isHtml(original);
    const allowFix = rootAllowsFix && !NO_AUTOFIX_KEY.has(keyName);

    /* --- химические формулы -------------------------------------- */
    value = value.replace(TOKEN_RE, (token, offset) => {
      let cyrSet = 0;
      let otherCyr = 0;
      let latin = 0;
      let digit = 0;
      let zero = false;

      for (const ch of token) {
        if (FORMULA_CHARS.has(ch)) cyrSet += 1;
        else if (/[А-Яа-яЁё]/.test(ch)) otherCyr += 1;
        else if (/[A-Za-z]/.test(ch)) latin += 1;
        else if (/[0-9₀-₉⁰-⁹]/.test(ch)) digit += 1;
        if (ch === "0" || ch === "₀") zero = true;
      }
      if (!cyrSet) return token;

      // С/Н/О/Р + латиница или цифра, прочей кириллицы нет — формула.
      if (!otherCyr && (latin || digit)) {
        if (zero && /[A-Za-zА-Яа-яЁё][0₀]/.test(token)) {
          addDefect(ptr, KIND.ZERO_FORMULA, snippet(original, offset, token.length), {
            confidence: "medium",
            fix: describeTokenFix(token),
          });
          return token;
        }
        if (/^[СC]{2}1\d$/.test(token)) {
          addDefect(ptr, KIND.FORMULA_SUSPECT, snippet(original, offset, token.length), {
            confidence: "medium",
            fix: "проверить: вероятно CCl4 (l→1)",
          });
          return token;
        }
        // «100/ОО» — русское сокращение рядом с числом, не формула.
        if (!latin && token.includes("/") && token.length <= 8) {
          addDefect(ptr, KIND.CYR_FORMULA_OTHER, snippet(original, offset, token.length), {
            confidence: "low",
          });
          return token;
        }
        const bare = token.replace(/[.,;:)\]]+$/, "");
        const converted = describeTokenFix(bare);
        if (
          /^0[СC]$/.test(bare) ||
          (/[СC]1$/.test(converted) && converted.length <= 4 && !/l/.test(converted) && /[A-Za-z]/.test(converted))
        ) {
          addDefect(ptr, KIND.FORMULA_SUSPECT, snippet(original, offset, token.length), {
            confidence: "medium",
            fix: "проверить: вероятно Cl или °C",
          });
          return token;
        }
        const fixed = describeTokenFix(token);
        addDefect(ptr, KIND.CYR_FORMULA, snippet(original, offset, token.length), {
          confidence: "high",
          fix: fixed,
        });
        if (allowFix) {
          kinds.add(KIND.CYR_FORMULA);
          return fixed;
        }
        return token;
      }

      // Формула, но с «чужой» кириллицей (В, П, а и т.п.) — только отчёт.
      if (otherCyr && digit && otherCyr <= 2 && token.length <= 14 && !/^ПР\(/.test(token)) {
        addDefect(ptr, KIND.CYR_FORMULA_OTHER, snippet(original, offset, token.length), {
          confidence: "medium",
        });
      }
      return token;
    });

    /* --- слова смешанной письменности ---------------------------- */
    for (const match of value.matchAll(WORD_RE)) {
      const word = match[0];
      let cyr = 0;
      let lat = 0;
      for (const ch of word) {
        if (/[А-Яа-яЁё]/.test(ch)) cyr += 1;
        else if (/[A-Za-z]/.test(ch)) lat += 1;
      }
      if (!cyr || !lat) continue;

      if (cyr >= 4 && lat <= 2) {
        const chemicalPrefix = /^[A-Z][a-z][А-ЯЁ]/.test(word); // FeЭДТА
        if (chemicalPrefix) continue;
        const homoglyphs = [...word].filter((ch) => TO_CYR[ch]);
        const upperLatin = [...word].some((ch) => /[A-Z]/.test(ch));
        const latinStart = /^[a-z]/.test(word);
        const canSuggest =
          homoglyphs.length === lat &&
          !word.includes("экв") &&
          !upperLatin &&
          !latinStart;
        addDefect(ptr, KIND.LATIN_IN_WORD, word, {
          confidence: canSuggest ? "high" : "medium",
          fix: canSuggest ? word.replace(/[A-Za-z]/g, (ch) => TO_CYR[ch]) : undefined,
        });
      } else if (lat >= 3 && cyr >= 3 && word.length >= 6) {
        addDefect(ptr, KIND.MIXED_WORD, word, { confidence: "medium" });
      } else if (lat >= 2 && cyr === 1 && word.length <= 4) {
        addDefect(ptr, KIND.CYR_IN_LATIN, word, { confidence: "low" });
      }
    }

    /* --- слипшиеся слова и потерянные пробелы -------------------- */
    for (const match of value.matchAll(/[а-яё]{30,}/g)) {
      addDefect(ptr, KIND.GLUED_WORD, match[0], {
        confidence: match[0].length >= 34 ? "high" : "medium",
      });
    }
    for (const match of value.matchAll(/([а-яё]{3,})([.!?])([А-ЯЁ][а-яё]{2,})/gu)) {
      addDefect(ptr, KIND.MISSING_SPACE_PUNCT, snippet(value, match.index, match[0].length), {
        confidence: "high",
        fix: `${match[1]}${match[2]} ${match[3]}`,
      });
    }
    for (const match of value.matchAll(/([а-яё]{3,}),([а-яё]{3,})/gu)) {
      addDefect(ptr, KIND.MISSING_SPACE_COMMA, snippet(value, match.index, match[0].length), {
        confidence: "high",
        fix: `${match[1]}, ${match[2]}`,
      });
    }

    /* --- обрывки таблиц ------------------------------------------ */
    if (!html && /(^|\s)\|(\s|$)/.test(value)) {
      let occurrences = 0;
      let firstIndex = -1;
      for (const match of value.matchAll(/(^|\s)\|(?=\s|$)/g)) {
        occurrences += 1;
        if (firstIndex < 0) firstIndex = match.index;
      }
      addDefect(ptr, KIND.PIPE, snippet(value, firstIndex, 1), {
        confidence: "medium",
        count: occurrences,
      });
    }
    if (/(^|\s)TABLE(\s|$)/.test(value)) {
      addDefect(ptr, KIND.TABLE, snippet(value, value.search(/(^|\s)TABLE(\s|$)/), 5), {
        confidence: "medium",
      });
    }

    /* --- типографика и безопасные правки ------------------------- */
    if (!html) {
      const doubleSpaceFixes = [...value.matchAll(/(\S)( {2,4})(\S)/g)].filter(
        (match) => !/[—–]/.test(match[1]) && !/[—–]/.test(match[3])
      );
      if (doubleSpaceFixes.length) {
        addDefect(ptr, KIND.DOUBLE_SPACE, snippet(value, doubleSpaceFixes[0].index, 2), {
          confidence: "high",
        });
        if (allowFix) {
          value = value.replace(/(\S)( {2,4})(\S)/g, (whole, before, spaces, after) =>
            /[—–]/.test(before) || /[—–]/.test(after) ? whole : `${before} ${after}`
          );
          kinds.add(KIND.DOUBLE_SPACE);
        }
      }
    }

    if (/…/.test(value)) {
      const glued = /[0-9A-Za-zА-Яа-яЁё]…/.test(value) && !/…\./.test(value);
      addDefect(ptr, KIND.ELLIPSIS, snippet(value, value.indexOf("…"), 1), {
        confidence: glued ? "medium" : "low",
      });
      if (glued && allowFix) {
        value = value.replace(/([0-9A-Za-zА-Яа-яЁё])…/g, "$1...");
        kinds.add(KIND.ELLIPSIS);
      }
    }

    if (!html) {
      let next = value.replace(/([\p{L}\p{N})])\s+([,;:!?])(?=\s|$)/gu, (whole, before, mark) => {
        if (mark === ":" && /\d/.test(before)) return whole; // пропорция 3 : 1
        return `${before}${mark}`;
      });
      next = next.replace(/([\p{L}\p{N})])\s+\.(?!\s*\.)(?=\s|$)/gu, "$1.");
      if (next !== value) {
        addDefect(ptr, KIND.SPACE_BEFORE_PUNCT, snippet(value, value.search(/\s+[,.;:!?]/), 2), {
          confidence: "high",
        });
        if (allowFix) {
          value = next;
          kinds.add(KIND.SPACE_BEFORE_PUNCT);
        }
      }
    }

    if (!html && /[“”„]/.test(value)) {
      addDefect(ptr, KIND.CURLY_QUOTES, snippet(value, value.search(/[“”„]/), 1), {
        confidence: "low",
        fix: value.replace(/[“”„]/g, "«"),
      });
    }

    if (!html) {
      for (const match of value.matchAll(/([-–—])\1{2,}/g)) {
        addDefect(ptr, KIND.REPEATED, snippet(value, match.index, match[0].length), {
          confidence: "low",
        });
        break;
      }
      if (/(?=[oO0]{3,})(?=[^\s]*[oO])(?=[^\s]*0)/.test(value)) {
        addDefect(ptr, KIND.JUNK, snippet(value, value.search(/(?=[oO0]{3,})(?=[^\s]*[oO])(?=[^\s]*0)/), 3), {
          confidence: "low",
        });
      }
      if (/\[\?\]|\(\?\)|\?\?\?|\[\s*\]/.test(value)) {
        addDefect(ptr, KIND.PLACEHOLDER, snippet(value, value.search(/\[\?\]|\(\?\)|\?\?\?|\[\s*\]/), 3), {
          confidence: "high",
        });
      }
    }

    return { value, kinds: [...kinds] };
  }

  /* --- структурные проверки (варианты, пустые тексты) ------------- */
  function structural(value, ptr, keyName) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      if (Array.isArray(value.options) && value.options.every((x) => typeof x === "string")) {
        const options = value.options;
        const byNormalized = new Map();
        for (let i = 0; i < options.length; i += 1) {
          const norm = normalizeOption(options[i]);
          if (!norm) {
            addDefect(`${ptr}.options[${i}]`, KIND.EMPTY_OPTION, JSON.stringify(options[i]), {
              confidence: "high",
            });
            continue;
          }
          if (byNormalized.has(norm)) {
            addDefect(`${ptr}.options[${i}]`, KIND.DUP_OPTION, JSON.stringify(options).slice(0, 280), {
              confidence: "high",
              fix: `варианты ${byNormalized.get(norm) + 1} и ${i + 1} совпадают`,
            });
          } else {
            byNormalized.set(norm, i);
          }
          if (norm.length < 2 && !/^[\d.,%°±]+$/.test(norm) && !/^[а-яёa-z]{1}$/i.test(norm)) {
            addDefect(`${ptr}.options[${i}]`, KIND.SHORT_OPTION, JSON.stringify(options[i]), {
              confidence: "low",
            });
          }
        }
      }
      for (const key of ["text", "stem", "question"]) {
        if (typeof value[key] === "string" && !value[key].trim()) {
          addDefect(`${ptr}.${key}`, KIND.EMPTY_TEXT, JSON.stringify(value[key]), {
            confidence: "high",
          });
        }
      }
      for (const key of Object.keys(value)) {
        structural(value[key], `${ptr}.${key}`, key);
      }
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => structural(item, `${ptr}[${index}]`, keyName));
    }
  }

  const inspected = visit(data, "$", null, false);
  structural(data, "$", null);

  return { defects, changes, strings, data: inspected };
}

/* ------------------------------------------------------------------ */
/* Точечная запись изменений без переформатирования файла             */
/* ------------------------------------------------------------------ */

function applyChanges(raw, data, changes) {
  let out = raw;
  const pairs = [...changes.entries()].sort((a, b) => b[0].length - a[0].length);
  for (const [before, { value: after }] of pairs) {
    const beforeJson = JSON.stringify(before);
    const afterJson = JSON.stringify(after);
    if (!out.includes(beforeJson)) {
      // Экранирование в файле могло отличаться — тогда безопаснее пересобрать.
      return reserialize(raw, data);
    }
    out = out.split(beforeJson).join(afterJson);
  }
  try {
    const parsed = JSON.parse(out);
    if (JSON.stringify(parsed) !== JSON.stringify(data)) return reserialize(raw, data);
  } catch {
    return reserialize(raw, data);
  }
  return out;
}

function reserialize(raw, data) {
  const indentMatch = raw.match(/\n(\s+)"/);
  const indent = indentMatch ? indentMatch[1] : 2;
  const trailing = raw.endsWith("\n") ? "\n" : "";
  return JSON.stringify(data, null, indent) + trailing;
}

/* ------------------------------------------------------------------ */
/* Основной проход                                                     */
/* ------------------------------------------------------------------ */

const files = [];
for (const root of ROOTS) {
  for (const abs of collectFiles(path.join(REPO, root.path), root.recursive)) {
    files.push({ abs, fix: root.fix });
  }
}
files.sort((a, b) => (a.abs < b.abs ? -1 : 1));

const allDefects = [];
const fixLog = [];
let totalStrings = 0;
let changedFiles = 0;

for (const entry of files) {
  const abs = entry.abs;
  const rel = path.relative(REPO, abs).split(path.sep).join("/");
  let result;
  try {
    result = scanFile(rel, abs, entry.fix);
  } catch (error) {
    console.error(`skip ${rel}: ${error.message}`);
    continue;
  }
  totalStrings += result.strings;
  allDefects.push(...result.defects);

  if (result.changes && result.changes.size > 0 && !NO_FIX) {
    const raw = readFileSync(abs, "utf8");
    const next = applyChanges(raw, result.data, result.changes);
    if (next !== raw) {
      writeFileSync(abs, next);
      changedFiles += 1;
    }
    for (const [before, info] of result.changes) {
      fixLog.push({
        file: rel,
        kinds: info.kinds,
        before: before.length > 300 ? `${before.slice(0, 300)}…` : before,
        after: info.value.length > 300 ? `${info.value.slice(0, 300)}…` : info.value,
      });
    }
  } else if (result.changes) {
    for (const [before, info] of result.changes) {
      fixLog.push({
        file: rel,
        kinds: info.kinds,
        before: before.length > 300 ? `${before.slice(0, 300)}…` : before,
        after: info.value.length > 300 ? `${info.value.slice(0, 300)}…` : info.value,
      });
    }
  }
}

// Сводка
if (KEEP_FIXED && existsSync(path.join(REPO, REPORT_REL))) {
  try {
    const previous = JSON.parse(readFileSync(path.join(REPO, REPORT_REL), "utf8"));
    const known = new Set(fixLog.map((item) => `${item.file}\u0000${item.before}`));
    for (const item of previous.fixed || []) {
      const key = `${item.file}\u0000${item.before}`;
      if (!known.has(key)) {
        known.add(key);
        fixLog.push(item);
      }
    }
  } catch {
    // старый отчёт битый — не повод падать
  }
}
const fixedFiles = new Set(fixLog.map((item) => item.file)).size;

const byKind = {};
for (const defect of allDefects) byKind[defect.kind] = (byKind[defect.kind] || 0) + 1;
const sortedKinds = Object.fromEntries(Object.entries(byKind).sort((a, b) => b[1] - a[1]));

allDefects.sort((a, b) => {
  if (a.file !== b.file) return a.file < b.file ? -1 : 1;
  if (a.path !== b.path) return a.path < b.path ? -1 : 1;
  if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
  return String(a.text) < String(b.text) ? -1 : 1;
});

const report = {
  scan: {
    date: "2026-12-07",
    roots: ROOTS.map((root) => `${root.path}/${root.recursive ? "**" : ""}*.json`),
    files: files.length,
    strings: totalStrings,
    mode: DRY_RUN ? "dry-run" : NO_FIX ? "report-only" : "fix",
  },
  summary: {
    defects: allDefects.length,
    byKind: sortedKinds,
    kinds: Object.fromEntries(Object.keys(sortedKinds).map((kind) => [kind, KIND_LABEL[kind] || kind])),
    fixedStrings: fixLog.length,
    fixedFiles: fixedFiles,
  },
  fixed: fixLog,
  defects: allDefects,
};

const reportAbs = path.join(REPO, REPORT_REL);
if (!DRY_RUN) {
  mkdirSync(path.dirname(reportAbs), { recursive: true });
  writeFileSync(reportAbs, JSON.stringify(report, null, 2) + "\n");
}

console.log(`files: ${files.length}, strings: ${totalStrings}`);
console.log(`defects: ${allDefects.length}`);
for (const [kind, count] of Object.entries(sortedKinds)) {
  console.log(`  ${kind.padEnd(34)} ${count}`);
}
console.log(`fixed strings: ${fixLog.length} in ${changedFiles} files`);
if (DRY_RUN) console.log("(dry-run: nothing written)");
else console.log(`report: ${REPORT_REL}`);
