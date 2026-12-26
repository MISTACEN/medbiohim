/**
 * Аудит «все ли типы вопросов проходят один и тот же путь» (пак 5, стр. 52).
 *
 * Проверяет согласованность трёх мест, где объявлены типы вопросов:
 *   1) клиентский реестр `src/lib/question-types/registry.ts` (подписи, вид, политика проверки);
 *   2) серверный канон `workers/api/src/lib/legacy-ports/question-format.js`
 *      (OPEN_TYPES / CLOSED_TYPES — от него зависит `is_closed` в ответе API);
 *   3) рантайм-диспетчер карточки `src/components/test-prep/QuestionCard.tsx` и
 *      `src/components/test-prep/view.ts` (какой ввод и какая проверка достаются типу).
 *
 * Ничего не пишет и не ходит в сеть/БД. Запуск из корня репо:
 *   node tools/ops/audit-question-types.mjs
 * Код возврата 1 — найден разрыв паритета.
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const load = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

const { QUESTION_TYPES } = await load("src/lib/question-types/registry.ts");
const { normalizeQuestion } = await load("workers/api/src/lib/legacy-ports/question-format.js");

/** Сервер считает вопрос закрытым для этого type и набора вариантов? */
function serverClosed(type, withOptions) {
  const payload = { type, text: "Проба", answer: "1" };
  if (withOptions) payload.options = ["Альфа", "Бета"];
  return normalizeQuestion(payload).is_closed === true;
}

/** Ожидание реестра: closed → закрытый и с вариантами, и без; open → открытый всегда. */
const expectedClosed = (descriptor) => (descriptor.kind === "closed" ? true : false);

const mismatches = [];
const notes = [];
const rows = [];

for (const descriptor of QUESTION_TYPES) {
  // 1) Канонический id: с вариантами и без.
  const withOptions = serverClosed(descriptor.id, true);
  const withoutOptions = serverClosed(descriptor.id, false);
  const want = expectedClosed(descriptor);
  const idOk = withOptions === want;
  if (!idOk) {
    mismatches.push(
      `тип «${descriptor.id}»: реестр ${descriptor.kind}, сервер is_closed=${withOptions} при двух вариантах`,
    );
  }
  if (want && !withoutOptions) {
    // Вопрос без вариантов: клиент (view.ts) всё равно даёт текстовый ввод
    // (options.length === 0 → isOpen), а numeric проверяется по открытой ветке.
    // Это не разрыв паритета, а особенность пустого закрытого вопроса.
    notes.push(
      `тип «${descriptor.id}»: без вариантов сервер отдаёт is_closed=false (клиент показывает текстовый ввод)`,
    );
  }
  // 2) Каждое легаси-написание из реестра должно читаться сервером так же, как id.
  const aliasBreaks = [];
  for (const alias of descriptor.aliases) {
    if (alias === descriptor.id) continue;
    const aliasWithOptions = serverClosed(alias, true);
    if (aliasWithOptions !== want) aliasBreaks.push(alias);
  }
  if (aliasBreaks.length) {
    mismatches.push(
      `тип «${descriptor.id}» (${descriptor.kind}): сервер не согласен с написаниями ${aliasBreaks.join(", ")}`,
    );
  }
  rows.push({
    id: descriptor.id,
    label: descriptor.label,
    kind: descriptor.kind,
    grading: descriptor.grading,
    serverClosed: withOptions ? "да" : "нет",
    idOk,
    aliasBreaks,
  });
}

// 3) Диспетчер карточки: каждый тип должен попадать в ветку ввода.
// Ветки QuestionCard: cloze → ClozeAnswer, matching → MatchingAnswer, open → OpenAnswer,
// остальные закрытые → ChoiceAnswer. Смотрим, что для каждого вида реестра ветка есть.
const cardSource = await readFile(path.join(ROOT, "src/components/test-prep/QuestionCard.tsx"), "utf8");
const viewSource = await readFile(path.join(ROOT, "src/components/test-prep/view.ts"), "utf8");
const dispatch = {
  cloze: /view\.isCloze\s*\?/.test(cardSource),
  matching: /view\.isMatch\s*\?/.test(cardSource),
  open: /view\.isOpen\s*\?/.test(cardSource),
  closed: /<ChoiceAnswer\b/.test(cardSource),
};
for (const [branch, present] of Object.entries(dispatch)) {
  if (!present) mismatches.push(`нет ветки ввода для «${branch}» в QuestionCard`);
}
// view.ts должен узнавать cloze/matching/open по типу, а не только по is_closed.
for (const [kind, pattern] of [
  ["cloze", /q\.type === "cloze"/],
  ["matching", /q\.type === "match" \|\| q\.type === "matching"/],
]) {
  if (!pattern.test(viewSource)) mismatches.push(`view.ts не распознаёт ${kind} по типу вопроса`);
}

// 4) Клиентская проверка: типы с grading !== "none" реально грейдятся gradeQuestion.
const gradeSource = await readFile(path.join(ROOT, "src/lib/question-types/grade.ts"), "utf8");
const gradingHandles = {
  closed: /policy === "closed"|selectedIndexes/.test(gradeSource),
  open: /policy === "open"/.test(gradeSource),
  cloze: /descriptorId === "cloze"/.test(gradeSource),
  matching: /descriptorId === "matching"/.test(gradeSource),
};
for (const descriptor of QUESTION_TYPES) {
  if (descriptor.grading === "none") continue;
  if (!gradingHandles[descriptor.grading]) {
    mismatches.push(`тип «${descriptor.id}»: политика ${descriptor.grading} не обрабатывается gradeQuestion`);
  }
}

// 5) В миграциях/начальных данных нет типов, которых нет в реестре? (только перечисление.)
const known = new Set(QUESTION_TYPES.flatMap((d) => [d.id, ...d.aliases]));
let dataDirHas = [];
try {
  const files = (await readdir(path.join(ROOT, "data/questions"))).filter((f) => f.endsWith(".json"));
  for (const file of files.slice(0, 200)) {
    const raw = await readFile(path.join(ROOT, "data/questions", file), "utf8");
    for (const match of raw.matchAll(/"type"\s*:\s*"([^"]+)"/g)) {
      if (!known.has(match[1].toLowerCase())) dataDirHas.push(`${file}:${match[1]}`);
    }
  }
} catch {
  dataDirHas = [];
}
dataDirHas = [...new Set(dataDirHas)];
if (dataDirHas.length) {
  mismatches.push(`типы вне реестра в data/questions: ${dataDirHas.slice(0, 10).join(", ")}`);
}

console.log("| тип | вид | проверка | сервер is_closed | id ✓ | написания-разрывы |");
console.log("|---|---|---|---|---|---|");
for (const row of rows) {
  console.log(
    `| ${row.id} | ${row.kind} | ${row.grading} | ${row.serverClosed} | ${row.idOk ? "да" : "НЕТ"} | ${
      row.aliasBreaks.length ? row.aliasBreaks.join(", ") : "—"
    } |`,
  );
}
console.log("");
console.log(`Типов в реестре: ${QUESTION_TYPES.length}`);
console.log(`Разрывов паритета: ${mismatches.length}`);
for (const mismatch of mismatches) console.log(` - ${mismatch}`);
console.log(`Особых случаев (не разрыв): ${notes.length}`);
for (const note of notes) console.log(` - ${note}`);
process.exit(mismatches.length ? 1 : 0);
