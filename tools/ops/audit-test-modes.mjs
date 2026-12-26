/**
 * Аудит «все режимы прохождения» (пак 5, стр. 53).
 *
 * Собирает матрицу «режим × возможность» из фактического кода (не из описаний):
 * тренировка (prepare), решение (solve), контрольный (control), экзамен (exam)
 * и попытка по назначению (AttemptRunner). Для каждой клетки печатает, где
 * правило лежит в коде, и сверяет три списка режимов между собой:
 * клиент (view.ts / deep-link.ts / PreparationModePicker), сервер (planner.js).
 *
 * Ничего не пишет и не ходит в сеть/БД. Запуск из корня репо:
 *   node tools/ops/audit-test-modes.mjs
 * Код возврата 1 — режим потерян или правила расходятся.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const read = (rel) => readFile(path.join(ROOT, rel), "utf8");

const [view, navLock, runner, card, picker, deepLink, planner, preparation] = await Promise.all([
  read("src/components/test-prep/view.ts"),
  read("src/lib/test-prep/nav-lock.ts"),
  read("src/components/test-prep/PreparationRunner.tsx"),
  read("src/components/test-prep/QuestionCard.tsx"),
  read("src/components/test-prep/PreparationModePicker.tsx"),
  read("src/lib/test-prep/deep-link.ts"),
  read("workers/api/src/lib/legacy-ports/planner.js"),
  read("workers/api/src/routes/preparation.ts"),
]);

const MODES = ["prepare", "solve", "control", "exam"];
const LABELS = { prepare: "Тренировка", solve: "Решение", control: "Контрольный", exam: "Экзамен" };

/** Правила режимов: строка-доказательство в коде → функция (режим) => bool. */
const RULES = [
  {
    key: "verdict сразу",
    evidence: "view.ts: revealAnswers = experience === \"prepare\"",
    source: view,
    pattern: /const revealAnswers = experience === "prepare";/,
    applies: (mode) => mode === "prepare",
  },
  {
    key: "эталон после проверки",
    evidence: "AnswerVerdict: reveal = checked && experience === \"prepare\"",
    source: await read("src/components/test-prep/AnswerVerdict.tsx"),
    pattern: /const reveal = checked\[q\.id\] && experience === "prepare";/,
    applies: (mode) => mode === "prepare",
  },
  {
    key: "ИИ-подсказка до ответа",
    evidence: "view.ts: canClarifyWithAi = experience !== \"exam\" && !checked",
    source: view,
    pattern: /return experience !== "exam" && !checked;/,
    applies: (mode) => mode !== "exam",
  },
  {
    key: "разбор и подсказки после ответа",
    evidence: "PreparationRunner: canExplain = experience === \"prepare\"",
    source: runner,
    pattern: /const canExplain = experience === "prepare"/,
    applies: (mode) => mode === "prepare",
  },
  {
    key: "структуры веществ в карточке",
    evidence: "QuestionCard: experience === \"prepare\" ? <InlineStructures",
    source: card,
    pattern: /experience === "prepare" \? <InlineStructures/,
    applies: (mode) => mode === "prepare",
  },
  {
    key: "номера вопросов скрыты",
    evidence: "view.ts: hideNumbers = experience === \"exam\"",
    source: view,
    pattern: /const hideNumbers = experience === "exam";/,
    applies: (mode) => mode === "exam",
  },
  {
    key: "назад нельзя до сдачи",
    evidence: "nav-lock.ts: control || exam",
    source: navLock,
    pattern: /experience === "control" \|\| experience === "exam"/,
    applies: (mode) => mode === "control" || mode === "exam",
  },
  {
    key: "таймер обязателен",
    evidence: "preparation.ts: strict = control || exam",
    source: preparation,
    pattern: /session\.experience === "control" \|\| session\.experience === "exam"/,
    applies: (mode) => mode === "control" || mode === "exam",
  },
  {
    key: "«Следующий» только после ответа",
    evidence: "QuestionCard: disabled={experience === \"prepare\" && !checked}",
    source: card,
    pattern: /disabled=\{experience === "prepare" && !page\.checked\[q\.id\]\}/,
    applies: (mode) => mode === "prepare",
  },
  {
    key: "Enter подтверждает ввод",
    evidence: "PreparationRunner: experience !== \"prepare\" → false",
    source: runner,
    pattern: /if \(experience !== "prepare" \|\| view\.isChecking/,
    applies: (mode) => mode === "prepare",
  },
];

const problems = [];

// 1) Все правила на месте в коде.
for (const rule of RULES) {
  if (!rule.pattern.test(rule.source)) problems.push(`правило «${rule.key}» не найдено: ${rule.evidence}`);
}

// 2) Списки режимов согласованы: клиент, deep-link, пикер, сервер.
const clientModes = [...view.matchAll(/^  (prepare|solve|control|exam):/gm)].map((m) => m[1]);
const deepLinkList = deepLink.match(/DEEP_LINK_EXPERIENCES = \[([^\]]+)\]/)?.[1].match(/"(prepare|solve|control|exam)"/g)?.map((s) => s.slice(1, -1)) || [];
const pickerList = [...picker.matchAll(/id: "(prepare|solve|control|exam)"/g)].map((m) => m[1]);
const serverList = planner.match(/\["prepare", "solve", "exam", "control"\]/)?.[0].match(/"(prepare|solve|control|exam)"/g)?.map((s) => s.slice(1, -1)) || [];
for (const [name, list] of [
  ["EXPERIENCE_LABEL (view.ts)", clientModes],
  ["DEEP_LINK_EXPERIENCES", deepLinkList],
  ["OPTIONS (PreparationModePicker)", pickerList],
  ["planner.js requestedExperience", serverList],
]) {
  const missing = MODES.filter((mode) => !list.includes(mode));
  if (missing.length) problems.push(`${name}: нет режимов ${missing.join(", ")}`);
}

// 3) Сервер не отдаёт вердикт в решении/контроле/экзамене (B-005).
const revealRule = /verdictRevealed\(session\)/;
if (!revealRule.test(planner)) problems.push("planner.js: серверная проверка verdictRevealed не найдена");
const verdictFn = planner.match(/function verdictRevealed[\s\S]*?\n}/)?.[0] || "";
if (verdictFn && !/"prepare"/.test(verdictFn)) {
  problems.push("planner.js: verdictRevealed не привязан к experience=prepare");
}

// 4) Попытка по назначению (AttemptRunner): отдельный движок со своими функциями.
const attempt = await read("src/components/test-prep/useAttemptRunner.ts");
const attemptMeta = await read("src/components/test-prep/AttemptMetaBar.tsx");
const attemptRules = [
  ["старт попытки через RPC", /endpoints\.tests\.attemptStart\(testId\)/, attempt],
  ["таймер попытки по started_at + time_limit_sec", /deadline = meta\?\.startedAt && meta\?\.timeLimitSec/, attemptMeta],
  ["лимит назначения на сервере", /assignmentGate\(db, c\.get\("user"\)\.id, testId\)/, await read("workers/api/src/routes/tests/04-attempts.ts")],
];
for (const [name, pattern, source] of attemptRules) {
  if (!pattern.test(source)) problems.push(`назначенная попытка: нет «${name}»`);
}

// Печать матрицы.
const header = ["правило", ...MODES.map((mode) => LABELS[mode])];
console.log(`| ${header.join(" | ")} |`);
console.log(`|${header.map(() => "---").join("|")}|`);
for (const rule of RULES) {
  const cells = MODES.map((mode) => (rule.pattern.test(rule.source) && rule.applies(mode) ? "✓" : "—"));
  console.log(`| ${rule.key} | ${cells.join(" | ")} |`);
}
console.log("");
console.log("Где лежит каждое правило:");
for (const rule of RULES) console.log(` - ${rule.key}: ${rule.evidence}`);
console.log("");
console.log(`Режимов проверено: ${MODES.length} + попытка по назначению (AttemptRunner)`);
console.log(`Расхождений: ${problems.length}`);
for (const problem of problems) console.log(` - ${problem}`);
process.exit(problems.length ? 1 : 0);
