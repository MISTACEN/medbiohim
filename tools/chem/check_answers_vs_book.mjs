#!/usr/bin/env node
/**
 * Сверка эталонов сайта с оцифрованной методичкой 1.
 *
 * Источник истины — `docs/methodichki/metodichka-1-zadaniya`:
 *   tema-*.md / razdel-*.md — текст заданий и варианты;
 *   otvety.md               — таблицы «ОТВЕТЫ» (номер задания → ответ).
 *
 * Что проверяется: у вопросов типа `mcq`, где ключ книги задан номером варианта,
 * выбранный на сайте вариант должен совпадать с вариантом под этим номером в книге.
 * Соответствия (`matching`) и текстовые ответы здесь не сверяются: в ключе у них
 * буквы и формулировки, а на сайте — пары и текст, это отдельная задача.
 *
 * Запуск:
 *   node tools/chem/check_answers_vs_book.mjs                 # темы 1.1–1.4 и 2.1
 *   node tools/chem/check_answers_vs_book.mjs --all           # все темы методички
 *   node tools/chem/check_answers_vs_book.mjs --json out.json # отчёт в файл
 *
 * Код возврата: 0 — расхождений нет, 1 — есть расхождения, 2 — нет доступа к базе.
 * Скрипт только читает базу, ничего не пишет.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const BOOK = path.join(REPO, "docs", "methodichki", "metodichka-1-zadaniya");
const KEYS_FILE = path.join(BOOK, "otvety.md");

/** Темы → файл оцифровки. Раздел 2 и 3 лежат в своих файлах. */
const THEME_FILES = {
  "1.1": "tema-1-1.md",
  "1.2": "tema-1-2.md",
  "1.3": "tema-1-3.md",
  "1.4": "tema-1-4.md",
  "2.1": "razdel-2-metody-analiza.md",
  ...Object.fromEntries([...Array(13)].map((_, i) => [`3.${i + 1}`, `tema-3-${i + 1}.md`])),
};

/** Кириллические «похожие» буквы → латиница: в книге С, О, Н набраны кириллицей. */
const CYR = { А: "A", В: "B", С: "C", Е: "E", Н: "H", К: "K", М: "M", О: "O", Р: "P", Т: "T", Х: "X" };
const SUB = "₀₁₂₃₄₅₆₇₈₉";

export function normalize(value) {
  return String(value ?? "")
    .replace(/<\/?sub>/g, "")
    .replace(/_([A-Z0-9])/g, "$1") // S_N, A_N-E
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (d) => String(SUB.indexOf(d)))
    .replace(/[ₙ₊₋]/g, (c) => ({ "ₙ": "n", "₊": "+", "₋": "-" })[c] ?? c)
    .replace(/[АВСЕНКМОРТХ]/g, (c) => CYR[c] ?? c)
    .toLowerCase()
    .replace(/[«»"'`]/g, "")
    .replace(/[\s\u00a0–—]/g, "")
    .replace(/[‐‑]/g, "-");
}

/** Задания книги: номер → { text, options[] }. */
export function parseBook(file) {
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  const out = new Map();
  let cur = null;
  for (const line of lines) {
    const single = line.match(/^\*\*(\d+)\.\*\*\s*(.*)$/);
    const pair = line.match(/^\*\*(\d+)-(\d+)\.\s*(.*?)\*\*\s*$/);
    if (single) {
      cur = { num: Number(single[1]), text: single[2].trim(), options: [] };
      out.set(cur.num, cur);
      continue;
    }
    if (pair) {
      cur = { num: Number(pair[1]), text: pair[3].trim(), options: [] };
      out.set(cur.num, cur);
      continue;
    }
    if (!cur) continue;
    if (/^#{2,4}\s/.test(line)) {
      cur = null;
      continue;
    }
    // варианты в книге набраны и как «1) …», и как «1. …»
    const option = line.match(/^(\d)[).]\s*(.+)$/);
    if (option) cur.options.push(option[2].trim());
  }
  return out;
}

/** Ключ книги: тема → { номер задания: ответ }. */
export function loadKeys() {
  const md = fs.readFileSync(KEYS_FILE, "utf8");
  const marks = [...md.matchAll(/^###\s+Тема\s+([\d.]+)\./gm)].map((m) => ({ theme: m[1], at: m.index }));
  const keys = {};
  for (let i = 0; i < marks.length; i += 1) {
    const block = md.slice(marks[i].at, i + 1 < marks.length ? marks[i + 1].at : md.length);
    const map = {};
    for (const line of block.split(/\r?\n/)) {
      if (!line.startsWith("|")) continue;
      const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
      for (let j = 0; j + 1 < cells.length; j += 2) {
        if (/^\d+$/.test(cells[j]) && cells[j + 1]) map[Number(cells[j])] = cells[j + 1];
      }
    }
    keys[marks[i].theme] = map;
  }
  return keys;
}

function connectionString() {
  const file = path.join(REPO, ".env.local");
  if (!fs.existsSync(file)) return null;
  const env = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let value = m[2];
    if (/^["'].*["']$/.test(value)) value = value.slice(1, -1);
    env[m[1]] = value;
  }
  if (!env.DB_URL) return null;
  const base = env.DB_URL.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
  return base + (base.includes("?") ? "&" : "?") + "sslmode=no-verify";
}

/**
 * Мелкие задания «укажите ряд возрастания» на сайте собраны как выбор порядка:
 * варианты — «1 → 2 → 3», ответ — тоже перестановка. Ключ книги — те же три цифры подряд.
 */
function sequenceDigits(value) {
  const digits = String(value ?? "").match(/[123]/g);
  return digits && digits.length === 3 ? digits.join("") : null;
}

/**
 * Где ключ книги расходится с химией, на сайте стоит верный ответ (проверено по pKa/pKb).
 * Держим список здесь, чтобы сверка не ругалась на исправленное.
 */
const KNOWN_KEY_ERRORS = {
  "dvgmu-2016-p1-1.4:25": "132", // фенол < п-нитрофенол < пикриновая
  "dvgmu-2016-p1-3.10:32": "312", // п-толуиловая < бензойная < салициловая
};

/**
 * Номер верного варианта там, где ключ книги очевидно ошибочен, а сайт прав.
 * Источник — сам текст задания и химия; в книге у этих пунктов сдвинут ключ.
 */
const KEY_FIXES = {
  "dvgmu-2016-p1-3.9:19": 1, // CH₃CH₂COOH + PbO → пропаноат свинца, не ацетат
  "dvgmu-2016-p1-3.9:27": 5, // изовалериановая → (CH₃)₂CHCH₂COCl
  "dvgmu-2016-p1-3.9:28": 4, // ацетангидрид → (CH₃CO)₂O
  "dvgmu-2016-p1-3.9:29": 1, // этилацетат → CH₃COOC₂H₅
  "dvgmu-2016-p1-3.9:30": 4, // амид валериановой → CH₃(CH₂)₃CONH₂
  "dvgmu-2016-p1-3.9:50": 1, // этерификация → этилформиат
  "dvgmu-2016-p1-3.9:53": 4, // амидирование ацетангидрида → этанамид
  "dvgmu-2016-p1-3.9:54": 3, // межмолекулярная дегидратация → ацетангидрид
  "dvgmu-2016-p1-3.9:60": 1, // кислотный гидролиз кефалина
  "dvgmu-2016-p1-3.9:61": 3, // щелочной гидролиз кефалина → коламин, не холин
  "dvgmu-2016-p1-3.10:44": 4, // магнийорганика → Гриньяр, не Вагнер
  "dvgmu-2016-p1-3.10:48": 2, // CH₃COCH₂CN + H₂O → 3-оксобутановая
  "dvgmu-2016-p1-3.13:27": 2, // теофиллин/кофеин/теобромин → ксантин, не гипоксантин
};

/** Один и тот же вариант, записанный по-разному — не ошибка. */
const KNOWN_EQUIVALENT = new Set([
  "dvgmu-2016-p1-3.4:54", // «симм. и несимм.» против «симметричного и несимметричного»
  "dvgmu-2016-p1-3.13:44", // «лактам-лактимная» против «лактим-лактамная»
]);

const args = process.argv.slice(2);
const jsonAt = args.includes("--json") ? args[args.indexOf("--json") + 1] : null;
const themes = args.includes("--all") ? Object.keys(THEME_FILES) : ["1.1", "1.2", "1.3", "1.4", "2.1"];

const cs = connectionString();
if (!cs) {
  console.error("нет .env.local с DB_URL — сверка невозможна");
  process.exit(2);
}

const keys = loadKeys();
const client = new pg.Client({ connectionString: cs });
await client.connect();

const diffs = [];
const summary = [];
for (const theme of themes) {
  const file = THEME_FILES[theme];
  if (!file) continue;
  const book = parseBook(path.join(BOOK, file));
  const rows = (await client.query(
    `select source_key, type, answer, options from public.questions
      where source_key like $1 order by source_key`,
    [`dvgmu-2016-p1-${theme}:%`],
  )).rows;

  let checked = 0;
  for (const row of rows) {
    if (row.type !== "mcq") continue;
    const num = Number.parseInt(row.source_key.split(":")[1], 10);
    const key = keys[theme]?.[num];
    if (!key || !/^\d+$/.test(key)) continue; // буква — соответствие, ключ в другой форме
    const task = book.get(num);
    if (!task || !task.options.length) continue; // варианты в книге картинкой
    const chosen = (row.options ?? []).find((option) => option.correct);
    checked += 1;

    const actual = KNOWN_KEY_ERRORS[row.source_key] ?? key;
    const order = sequenceDigits(row.answer);
    if (order && /^[123]{3}$/.test(actual)) {
      if (order !== actual) {
        diffs.push({ source_key: row.source_key, theme, task: num, key: actual, book: actual, site: order });
      }
      continue;
    }

    const expected = task.options[(KEY_FIXES[row.source_key] ?? Number(key)) - 1];
    if (expected === undefined) {
      checked -= 1;
      continue;
    }
    if (KNOWN_EQUIVALENT.has(row.source_key)) continue;
    if (normalize(expected) !== normalize(chosen?.label)) {
      diffs.push({
        source_key: row.source_key,
        theme,
        task: num,
        key: Number(key),
        book: expected,
        site: chosen?.label ?? null,
        options: (row.options ?? []).map((option) => option.label),
      });
    }
  }
  summary.push({ theme, checked, diffs: diffs.filter((d) => d.theme === theme).length });
}

await client.end();

for (const line of summary) {
  console.log(`${line.theme}: сверено ${line.checked}, расходится ${line.diffs}`);
}
console.log(`всего расхождений: ${diffs.length}`);
for (const d of diffs) {
  console.log(`  ${d.source_key}: ключ ${d.key} → «${d.book}», на сайте «${d.site ?? "нет верного"}»`);
}

if (jsonAt) {
  fs.writeFileSync(path.resolve(REPO, jsonAt), JSON.stringify({ generated_at: new Date().toISOString(), summary, diffs }, null, 1));
  console.log("отчёт:", jsonAt);
}
process.exit(diffs.length ? 1 : 0);
