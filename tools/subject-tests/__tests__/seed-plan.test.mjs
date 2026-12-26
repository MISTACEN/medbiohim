// Чистые правила посева и зеркало курс-гейта — без БД.
//
//   node --test tools/subject-tests/__tests__/seed-plan.test.mjs
//
// Покрыто: стабильный ключ (slug + номер занятия), выбор канонической строки
// среди дублей, разбор вопросов банка, потолок оценки, порог публикации и
// предикат RPC medbiohim_start_test_attempt (403 INVALID_SUBJECT_CONTEXT).
import test from "node:test";
import assert from "node:assert/strict";

import {
  BANKS, bankKey, testSourceKey, topicTitle, testTitle, canonicalOf,
  classifyQuestions, readiness, publishDecision,
} from "../lib/banks.mjs";
import { courseGate, audienceMatrix, audienceSummary } from "../lib/audience.mjs";
import { parseOptions, resolveCorrectIndexes } from "../../../workers/api/src/lib/legacy-ports/question-format.js";

const classify = (rows, mode = "abort") =>
  classifyQuestions(rows, { mode, parseOptions, resolveCorrectIndexes });

test("стабильный ключ банка: slug + номер занятия, без заголовка", () => {
  assert.equal(bankKey("legacy_qbs:biology"), "biology#1");
  assert.equal(bankKey("legacy_ticks"), "biology#2");
  assert.equal(bankKey("legacy_qbs:математический_анализ"), "математический_анализ#1");
  for (const bank of Object.keys(BANKS)) {
    assert.match(bankKey(bank), /^[a-zа-я_]+#\d+$/i, bank);
    assert.equal(testSourceKey(bank), `full:${bank}`);
  }
  const keys = Object.keys(BANKS).map(bankKey);
  assert.equal(new Set(keys).size, keys.length, "ключи банков не должны совпадать");
});

test("ключ не меняется при переименовании модуля/темы/теста", () => {
  const before = Object.fromEntries(Object.keys(BANKS).map((b) => [b, bankKey(b)]));
  const snapshot = JSON.parse(JSON.stringify(BANKS));
  for (const meta of Object.values(BANKS)) {
    meta.title = `${meta.title} (переименован)`;
    meta.subject = meta.subject; // slug — часть ключа и не переименовывается
  }
  const after = Object.fromEntries(Object.keys(BANKS).map((b) => [b, bankKey(b)]));
  assert.deepEqual(after, before);
  // Возвращаем метаданные: другие тесты ниже ожидают исходные заголовки.
  for (const [bank, meta] of Object.entries(snapshot)) Object.assign(BANKS[bank], meta);
  assert.equal(topicTitle("legacy_qbs:physics"), "Физика — банк вопросов");
  assert.equal(testTitle("legacy_qbs:physics"), "Физика — полный тест");
});

test("canonicalOf: меньший order_index, затем меньший id", () => {
  assert.equal(canonicalOf([]), null);
  const rows = [
    { id: "b0000000-0000-0000-0000-000000000002", order_index: 5 },
    { id: "a0000000-0000-0000-0000-000000000009", order_index: 1 },
    { id: "c0000000-0000-0000-0000-000000000001", order_index: 1 },
  ];
  assert.equal(canonicalOf(rows).id, "a0000000-0000-0000-0000-000000000009");
  // null/undefined order_index не ломает сортировку
  assert.equal(canonicalOf([{ id: "z", order_index: null }, { id: "y" }]).id, "y");
});

test("classifyQuestions: mcq с флагом — готов, без флага — карантин", () => {
  const rows = [
    { id: "mcq-ok", type: "mcq", answer: "A", options: [{ label: "A", correct: true }, { label: "B" }] },
    { id: "mcq-repairable", type: "mcq", answer: "B", options: ["A", "B", "C"] },
    { id: "mcq-dead", type: "mcq", answer: null, options: ["A", "B"] },
    { id: "open", type: "open", answer: "ответ", options: [] },
  ];
  const { ready, quarantined } = classify(rows);
  assert.deepEqual(ready.map((r) => r.id), ["mcq-ok", "open"]);
  assert.deepEqual(quarantined.map((r) => r.id), ["mcq-repairable", "mcq-dead"]);
  assert.equal(quarantined[0].repairable, true);
  assert.equal(quarantined[1].repairable, false);
});

test("classifyQuestions: --unready=include привязывает всё, quarantine — ничего лишнего", () => {
  const rows = [
    { id: "ok", type: "mcq", answer: "A", options: [{ label: "A", correct: true }] },
    { id: "broken", type: "mcq", answer: "B", options: ["A", "B"] },
  ];
  assert.deepEqual(classify(rows, "include").ready.map((r) => r.id), ["ok", "broken"]);
  assert.deepEqual(classify(rows, "quarantine").ready.map((r) => r.id), ["ok"]);
  assert.deepEqual(classify(rows, "quarantine").quarantined.map((r) => r.id), ["broken"]);
});

test("readiness: потолок = mcq с флагом + открытые с эталоном", () => {
  assert.deepEqual(readiness({ bankTotal: 248, mcqBroken: 177, openNoAnswer: 0 }), { deterministic: 71, percent: 28.6 });
  assert.deepEqual(readiness({ bankTotal: 248, mcqBroken: 0, openNoAnswer: 2 }), { deterministic: 246, percent: 99.2 });
  assert.deepEqual(readiness({ bankTotal: 0, mcqBroken: 0, openNoAnswer: 0 }), { deterministic: 0, percent: 0 });
});

test("publishDecision: 0 — публиковать всегда, иначе порог", () => {
  assert.equal(publishDecision(0, 0), true);
  assert.equal(publishDecision(7.6, 50), false);
  assert.equal(publishDecision(88.8, 50), true);
  assert.equal(publishDecision(50, 50), true);
});

test("courseGate: свой/пройденный курс — можно, будущий без занятия — 403", () => {
  assert.deepEqual(courseGate({ subjectCourse: 1, groupCourse: 1, hasScheduledEntry: false }),
    { allowed: true, reason: "same-course" });
  // У-032-BLOCKER (21.12.2026): пройденный курс (1 < 2) старт не блокирует
  assert.deepEqual(courseGate({ subjectCourse: 1, groupCourse: 2, hasScheduledEntry: false }),
    { allowed: true, reason: "past-course" });
  assert.deepEqual(courseGate({ subjectCourse: 3, groupCourse: 2, hasScheduledEntry: false }),
    { allowed: false, reason: "course-mismatch" });
  assert.deepEqual(courseGate({ subjectCourse: 3, groupCourse: 2, hasScheduledEntry: true }),
    { allowed: true, reason: "scheduled-for-group" });
  // NULL с любой стороны правило RPC пропускает — это не обход, а семантика.
  assert.equal(courseGate({ subjectCourse: null, groupCourse: 2, hasScheduledEntry: false }).allowed, true);
  assert.equal(courseGate({ subjectCourse: 1, groupCourse: null, hasScheduledEntry: false }).allowed, true);
});

test("audienceMatrix: 1-курсовые банки доступны группам своего и старших курсов", () => {
  const groups = [
    { id: "g2", code: "МБХ-201", courseNumber: 2, members: 13 },
    { id: "g4", code: "МБ-301", courseNumber: 4, members: 0 },
  ];
  const subjects = [
    { bank: "legacy_qbs:biology", slug: "biology", courseNumber: 1 },
    { bank: "legacy_qbs:physics", slug: "physics", courseNumber: 2 },
  ];
  const rows = audienceMatrix({ subjects, groups, scheduled: new Set() });
  assert.equal(rows.length, 4);
  assert.equal(rows.filter((r) => r.allowed).length, 4, "биология (1 курс) — пройденный для 2 и 4; physics (2) — свой/пройденный");
  assert.equal(rows.find((r) => r.reason === "same-course").groupId, "g2");

  const summary = audienceSummary(rows);
  const biology = summary.find((s) => s.bank === "legacy_qbs:biology");
  const physics = summary.find((s) => s.bank === "legacy_qbs:physics");
  assert.equal(biology.allowedGroups, 2);
  assert.equal(biology.allowedStudents, 13);
  assert.equal(physics.allowedGroups, 2);
  assert.equal(physics.allowedStudents, 13);
});

test("audienceMatrix: активное занятие группы снимает блок по курсу", () => {
  const rows = audienceMatrix({
    subjects: [{ bank: "legacy_qbs:biology", slug: "biology", courseNumber: 3 }],
    groups: [{ id: "g2", code: "МБХ-201", courseNumber: 2, members: 13 }],
    scheduled: new Set(["g2:biology"]),
  });
  assert.equal(rows[0].allowed, true);
  assert.equal(rows[0].reason, "scheduled-for-group");
});
