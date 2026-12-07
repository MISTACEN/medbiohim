#!/usr/bin/env node
/**
 * Ф4-04: рабочий лист пробелов канона химии.
 *
 * Собирает две группы вопросов «Части I», которые нельзя импортировать без
 * кафедры, и пишет машиночитаемый файл для куратора:
 *   1) `kind = mcq` с замечанием «ключ словами» — в ключе скана кроме номера
 *      ответа оказался текст (29 шт., они же `skippedUnkeyed` в manifest.json);
 *   2) `kind = match` без полной пары — нет правой колонки (`options`), нет
 *      левой (`left`), пар меньше, чем левых частей, или ключ пары не найден
 *      среди вариантов (22 шт.).
 *
 * Предполагаемый ответ берётся из самого артефакта (`answer`/`pairs`), а не
 * придумывается. Если тот же вопрос с теми же вариантами уже опубликован в
 * другом банке репозитория и там есть ключ, ответ помечается `confirmed`
 * (закрыт без кафедры). Расхождение «ключ скана ↔ химия» и расхождение с
 * другим банком помечаются `conflict` — решает кафедра.
 *
 * Запуск:
 *   node tools/chem/build_canon_gaps.mjs                  # записать JSON
 *   node tools/chem/build_canon_gaps.mjs --dry-run        # только счётчики
 *   node tools/chem/build_canon_gaps.mjs --table          # markdown-таблица
 *
 * Код возврата: 0 — файл собран, 2 — источник не читается.
 */
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const SOURCE_FILE = "data/chemistry/part1-collection-2026-11.json";
export const OUT_FILE = "data/chemistry/canon-gaps-2026-12-07.json";
export const SCHEMA = "chem-canon-gaps/v1";
export const DATE = "2026-12-07";
export const TEXT_LIMIT = 120;

/** Нормализация текста для сверки: регистр, ё, сноски, пунктуация. */
export function normalize(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[^a-zа-я0-9]+/g, " ")
    .trim();
}

/** Короткий текст задания: схлопнутые пробелы, обрезка по границе слова. */
export function shorten(value, limit = TEXT_LIMIT) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit - 1);
  const at = cut.lastIndexOf(" ");
  return `${(at > limit * 0.6 ? cut.slice(0, at) : cut).trimEnd()}…`;
}

/** Совпадение вариантов: доля вариантов, у которых есть близкий в другом банке. */
export function optionsScore(left, right) {
  const a = (left ?? []).map(normalize);
  const b = (right ?? []).map(normalize);
  if (!a.length || !b.length || a.length !== b.length) return 0;
  const tokenScore = (x, y) => {
    const A = new Set(x.split(" "));
    const B = new Set(y.split(" "));
    let shared = 0;
    for (const token of A) if (B.has(token)) shared += 1;
    return shared / Math.max(1, A.size + B.size - shared);
  };
  const hits = a.filter((option) => b.some((other) => tokenScore(option, other) > 0.6));
  return hits.length / a.length;
}

/** Ключ вопроса: тема + печатный номер. Не равен `questions.source_key` в БД. */
export function questionKey(theme, number, numberTo) {
  const t = String(theme).replace(/\./g, "_");
  const n = numberTo ? `${number}-${numberTo}` : String(number);
  return `chem-part1-t${t}-n${n}`;
}

const DIGITS = /^\s*(?:по\s+ключу\s*)?([0-9](?:\s*[,;–-]?\s*[0-9]){0,5})(?=$|[\s.;(,])/i;
const QUOTED = /«\s*([0-9](?:\s*[,;–-]?\s*[0-9]){0,5})\s*»/g;

function digitsOf(value) {
  const digits = String(value ?? "").match(/[0-9]/g) ?? [];
  return digits.length ? digits.join(", ") : null;
}

/**
 * Разбор свободного ключа. Порядок: цифры в начале строки, затем цифры в
 * кавычках («в ключе напечатано 3 4 5»), затем «в варианте N».
 */
export function proposedFromRaw(raw) {
  const text = String(raw ?? "").trim();
  const leading = text.match(DIGITS);
  if (leading) return digitsOf(leading[1]);
  const quoted = [...text.matchAll(QUOTED)].map((match) => match[1]);
  if (quoted.length) return digitsOf(quoted[0]);
  const variant = text.match(/вариант[еа]?\s*([0-9])/i);
  if (variant) return variant[1];
  return null;
}

/** Второй вариант ответа: второй набор цифр или «по химии … N». */
export function alternateFromRaw(raw) {
  const text = String(raw ?? "");
  const quoted = [...text.matchAll(QUOTED)].map((match) => match[1]);
  if (quoted.length > 1) return digitsOf(quoted[1]);
  const match = text.match(/(?:по химии|по смыслу|ожидается)[^0-9]{0,40}([0-9](?:\s*[,;–-]?\s*[0-9])*)/i);
  if (!match) return null;
  return digitsOf(match[1]);
}

/** Пометка о расхождении: ключ скана и химия/примечание не совпали. */
export function hasConflict(raw) {
  return /по химии|по смыслу|ожидается|нечётко|вероятно|в ключе .*напечатано|повторено/i.test(
    String(raw ?? ""),
  );
}

/** Опубликованные банки химии, где у вопроса есть пригодный ключ. */
export async function loadPublished(root = ROOT) {
  const dir = path.join(root, "public/content/portals");
  const files = (await readdir(dir)).filter((name) => /^mc-chem.*\.json$/.test(name));
  const banks = [];
  for (const name of files) {
    let data;
    try {
      data = JSON.parse(await readFile(path.join(dir, name), "utf8"));
    } catch {
      continue;
    }
    for (const question of data?.questions ?? []) {
      const isIndex = typeof question.correct === "number";
      const answer = isIndex
        ? String(question.correct + 1)
        : typeof question.answer === "string" && question.answer.trim()
          ? question.answer.trim()
          : null;
      if (!answer) continue;
      banks.push({
        file: `public/content/portals/${name}`,
        id: question.id ?? null,
        text: question.text ?? "",
        options: question.options ?? [],
        answer,
        answerKind: isIndex ? "index" : "text",
      });
    }
  }
  return banks;
}

/** Однозначный внешний ключ для того же вопроса (текст + варианты). */
export function findPublished(question, published) {
  const stem = normalize(question.stem);
  const scored = published
    .filter((entry) => normalize(entry.text) === stem)
    .map((entry) => ({ entry, score: optionsScore(question.options, entry.options) }))
    .filter((item) => item.score >= 0.6);
  if (!scored.length) return { ref: null, conflict: false };
  const answers = new Set(scored.map((item) => item.entry.answer));
  return { ref: scored[0].entry, conflict: answers.size > 1 };
}

/** 29 вопросов с «ключом словами»: ответ в ключе смешан с примечанием. */
export function missingKeyQuestions(collection) {
  return collection.themes
    .flatMap((theme) => (theme.questions ?? []).map((question) => ({ theme: theme.id, question })))
    .filter(
      ({ question }) =>
        question.kind === "mcq" &&
        (question.issues ?? []).some((issue) => issue === "ключ словами"),
    );
}

/**
 * 22 задания-соответствия без полной пары. Правило:
 *   - нет левой колонки (`left` пуст) — 8;
 *   - нет пар (`pairs` пуст) — 1;
 *   - пар меньше, чем левых частей — 1;
 *   - нет правой колонки (`options` пуст) — 11 (включая 3.1:9);
 *   - ключ пары не найден среди вариантов — 2.
 * Пересечение только одно (3.1:9 без вариантов), итого 22.
 */
export function matchGapQuestions(collection) {
  const rows = collection.themes
    .flatMap((theme) => (theme.questions ?? []).map((question) => ({ theme: theme.id, question })))
    .filter(({ question }) => question.kind === "match");

  const result = [];
  for (const { theme, question } of rows) {
    const left = question.left ?? [];
    const pairs = question.pairs ?? [];
    const options = question.options ?? [];
    const missing = [];
    if (!left.length) missing.push("left");
    if (!pairs.length) missing.push("pairs");
    else if (left.length && pairs.length < left.length) missing.push("pairs_partial");
    if (!options.length) missing.push("options");
    const optionKeys = new Set(
      options.map((option) => option.trim().match(/^([А-ЯA-Z])\s*[.)]/)?.[1]).filter(Boolean),
    );
    if (options.length && pairs.some((pair) => !optionKeys.has(pair.key))) missing.push("pair_key");
    if (missing.length) result.push({ theme, question, missing });
  }
  return result;
}

function answerForMatch(question) {
  const pairs = question.pairs ?? [];
  if (!pairs.length) return null;
  return pairs.map((pair) => `${pair.n} → ${pair.key}`).join("; ");
}

/** Что именно должен сделать куратор: одна строка, без общих слов. */
export function curatorAction(gap) {
  if (gap.kind === "match") {
    if (gap.missing.includes("left")) return "левая часть (названия компонентов) потеряна — восстановить по скану";
    if (gap.missing.includes("pairs")) return "пары не разобраны — вписать соответствия по скану";
    if (gap.missing.includes("options")) return "правая колонка (формулы А–Д) только на скане — перенести текстом";
    if (gap.missing.includes("pairs_partial")) return "нет пары для второго номера — дописать продукт";
    if (gap.missing.includes("pair_key")) return "варианты А–Д разобраны неверно — переписать правую колонку";
    return "подтвердить пары по скану";
  }
  if (gap.conflict && gap.published_ref) return "ключ скана и другой банк расходятся — какой ответ эталонный";
  if (gap.conflict && gap.alternate_answer) return "ключ скана и химия расходятся — подтвердить ответ";
  if (gap.conflict) return "в ключе скана пометка о сомнении — подтвердить ответ";
  if (gap.missing.includes("options_incomplete")) return "в ключе номера больше, чем вариантов — дополнить варианты";
  if (gap.missing.includes("single_answer")) return "подтвердить, один ответ или несколько";
  return "подтвердить ответ по скану";
}

/** Сборка обоих списков с предполагаемым ответом и пометками. */
export async function buildGaps(root = ROOT) {
  const collection = JSON.parse(await readFile(path.join(root, SOURCE_FILE), "utf8"));
  const published = await loadPublished(root);
  const gaps = [];

  for (const { theme, question } of missingKeyQuestions(collection)) {
    const raw = String(question.answerRaw ?? question.answer ?? "");
    const proposed = proposedFromRaw(raw);
    const external = findPublished(question, published);
    const externalAnswer =
      external.ref && external.ref.answerKind === "index" ? external.ref.answer : null;
    const conflict = hasConflict(raw) || Boolean(externalAnswer && proposed && externalAnswer !== proposed);
    const state =
      externalAnswer && proposed && externalAnswer === proposed && !hasConflict(raw)
        ? "confirmed"
        : proposed
          ? "proposed"
          : "no_data";
    const options = question.options ?? [];
    const proposedDigits = (proposed ?? "").match(/[0-9]/g) ?? [];
    const missing = ["answer_key"];
    if (proposedDigits.some((digit) => Number(digit) > options.length)) missing.push("options_incomplete");
    if (proposedDigits.length > 1) missing.push("single_answer");
    gaps.push({
      question_key: questionKey(theme, question.number, question.numberTo),
      kind: "mcq",
      theme,
      number: question.number,
      number_to: question.numberTo ?? null,
      text: shorten(question.stem),
      options,
      proposed_answer: proposed,
      answer_note: shorten(raw, 200),
      alternate_answer: alternateFromRaw(raw),
      conflict: Boolean(conflict),
      missing,
      resolution: state,
      published_ref: external.ref
        ? { file: external.ref.file, id: external.ref.id, answer: externalAnswer ?? external.ref.answer }
        : null,
      needs_curator: true,
    });
  }

  for (const { theme, question, missing } of matchGapQuestions(collection)) {
    const state = missing.includes("options") || missing.includes("left") ? "no_data" : "proposed";
    gaps.push({
      question_key: questionKey(theme, question.number, question.numberTo),
      kind: "match",
      theme,
      number: question.number,
      number_to: question.numberTo ?? null,
      text: shorten(question.stem),
      options: question.options ?? [],
      proposed_answer: answerForMatch(question),
      answer_note: shorten(question.answerRaw ?? question.answer ?? "", 200),
      alternate_answer: null,
      conflict: false,
      missing,
      resolution: state,
      published_ref: null,
      needs_curator: true,
    });
  }

  gaps.sort((a, b) => a.theme.localeCompare(b.theme, "ru") || a.number - b.number);
  for (const gap of gaps) gap.curator_action = curatorAction(gap);

  const counts = {
    total: gaps.length,
    missing_key: gaps.filter((gap) => gap.kind === "mcq").length,
    match_without_pair: gaps.filter((gap) => gap.kind === "match").length,
    confirmed: gaps.filter((gap) => gap.resolution === "confirmed").length,
    proposed: gaps.filter((gap) => gap.resolution === "proposed").length,
    no_data: gaps.filter((gap) => gap.resolution === "no_data").length,
    conflict: gaps.filter((gap) => gap.conflict).length,
  };

  return {
    schema: SCHEMA,
    generated_at: DATE,
    db_touched: false,
    question_key_note:
      "question_key = тема + печатный номер из сборника; в БД это не questions.source_key " +
      "(тот нумеруется по-другому: печатный 1.4:47 = chem-part1-t1_4-q038).",
    sources: [
      SOURCE_FILE,
      "data/chemistry/import/manifest.json",
      "public/content/portals/mc-chem*.json (сверка ключей)",
    ],
    rule_missing_key: "kind=mcq и issue «ключ словами» (29 = skippedUnkeyed в manifest.json)",
    rule_match_gap:
      "kind=match и хотя бы одно: left пуст, pairs пуст, pairs<left, options пуст, " +
      "ключ пары не найден среди вариантов",
    counts,
    gaps,
  };
}

/** Markdown-таблица для docs/CHEM-GAP-WORKSHEET-2026-12-07.md. */
export function toTable(gaps) {
  const status = { confirmed: "закрыт банком", proposed: "предложен", no_data: "нет данных" };
  const lines = [
    "| № | ключ | вопрос (≤120) | варианты | предполагаемый ответ | надо подтвердить у кафедры |",
    "|---:|---|---|---|---|---|",
  ];
  gaps.forEach((gap, index) => {
    const options = gap.options.length
      ? gap.options.map((option) => String(option).replace(/\|/g, "/")).join("; ")
      : "нет в репозитории";
    const answer = gap.proposed_answer ? `${gap.proposed_answer}${gap.conflict ? " ⚠" : ""}` : "нет в репозитории";
    lines.push(
      `| ${index + 1} | \`${gap.question_key}\` | ${gap.text.replace(/\|/g, "/")} | ${options} | ${answer} | ${status[gap.resolution]}${gap.conflict ? " · расхождение ключей" : ""} |`,
    );
  });
  return lines.join("\n");
}

export async function main(argv = process.argv.slice(2), options = {}) {
  const root = options.root ?? ROOT;
  const dryRun = argv.includes("--dry-run");
  const table = argv.includes("--table");
  let report;
  try {
    report = await buildGaps(root);
  } catch (error) {
    console.error(`Не читается источник: ${String(error?.message ?? error)}`);
    return 2;
  }
  if (table) {
    console.log(toTable(report.gaps));
    return 0;
  }
  if (!dryRun) {
    const out = path.join(root, OUT_FILE);
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  }
  const { counts } = report;
  console.log(
    `Пробелов ${counts.total}: без ключа ${counts.missing_key}, match без пары ${counts.match_without_pair}. ` +
      `Закрыто вторым банком ${counts.confirmed}, предложено ${counts.proposed}, ` +
      `нет данных ${counts.no_data}, расхождений ${counts.conflict}.`,
  );
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await main());
}
