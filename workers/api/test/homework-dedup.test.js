/**
 * Пак 17, стр. 103 — одно задание не должно дублироваться.
 *
 * Проверяем отпечаток (нормализованный текст + группа + дата срока): повтор
 * ловится при другой раскладке/пунктуации/«ё», не ловится у другой группы,
 * другой даты или другого описания; список схлопывается без потери порядка.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  HOMEWORK_DESCRIPTION_KEY_LIMIT,
  dedupeHomeworks,
  findHomeworkDuplicate,
  homeworkDueDate,
  homeworkFingerprint,
  normalizeHomeworkText,
} from "../src/lib/homework-dedup.ts";

const GROUP_A = "11111111-1111-4111-8111-111111111111";
const GROUP_B = "22222222-2222-4222-8222-222222222222";

test("нормализация текста: регистр, ё, пунктуация, пробелы", () => {
  assert.equal(normalizeHomeworkText("  Сдать  РЕФЕРАТ по ЦНС!\n"), "сдать реферат по цнс");
  assert.equal(normalizeHomeworkText("Ёжик, ёлка — ЁЛКА"), "ежик елка елка");
  assert.equal(normalizeHomeworkText("Задачи №5-7 (стр. 12–14)"), "задачи 5 7 стр 12 14");
  assert.equal(normalizeHomeworkText(null), "");
  assert.equal(normalizeHomeworkText("   !!!  "), "");
});

test("дата срока берётся из due_date, иначе из due_at", () => {
  assert.equal(homeworkDueDate({ due_date: "2026-12-20", due_at: "2026-12-21 10:00:00" }), "2026-12-20");
  assert.equal(homeworkDueDate({ due_at: "2026-12-21T10:00:00" }), "2026-12-21");
  assert.equal(homeworkDueDate({ dueDate: "2026-12-22" }), "2026-12-22");
  assert.equal(homeworkDueDate({}), "");
  assert.equal(homeworkDueDate({ due_at: "мусор" }), "");
});

test("один и тот же текст в той же группе и на ту же дату — один отпечаток", () => {
  const a = { title: "Сдать реферат по ЦНС", description: "Темы 1–3, 5 страниц", group_id: GROUP_A, due_date: "2026-12-20" };
  const b = { title: "  сдать РЕФЕРАТ по ЦНС! ", description: "темы 1-3, 5 страниц", group_id: GROUP_A, due_at: "2026-12-20 23:59:00" };
  assert.equal(homeworkFingerprint(a), homeworkFingerprint(b));
  assert.match(homeworkFingerprint(a), /^[0-9a-f]{16}$/);
});

test("отпечаток различает группу, дату, название и описание", () => {
  const base = { title: "Реферат", description: "Темы 1–3", group_id: GROUP_A, due_date: "2026-12-20" };
  const fp = homeworkFingerprint(base);
  assert.notEqual(fp, homeworkFingerprint({ ...base, group_id: GROUP_B }));
  assert.notEqual(fp, homeworkFingerprint({ ...base, group_id: null }));
  assert.notEqual(fp, homeworkFingerprint({ ...base, due_date: "2026-12-21" }));
  assert.notEqual(fp, homeworkFingerprint({ ...base, title: "Реферат по ЦНС" }));
  assert.notEqual(fp, homeworkFingerprint({ ...base, description: "Темы 1–5" }));
  // Личное задание сравнивается только с личным.
  assert.equal(homeworkFingerprint({ ...base, group_id: null }), homeworkFingerprint({ ...base, group_id: "" }));
});

test("описание участвует в отпечатке только в первых 300 символах", () => {
  const base = { title: "Конспект", group_id: GROUP_A, due_date: "2026-12-20", description: "а".repeat(HOMEWORK_DESCRIPTION_KEY_LIMIT) };
  assert.equal(HOMEWORK_DESCRIPTION_KEY_LIMIT, 300);
  assert.equal(homeworkFingerprint(base), homeworkFingerprint({ ...base, description: base.description + " и ещё абзац" }));
  assert.notEqual(homeworkFingerprint(base), homeworkFingerprint({ ...base, description: "темы 2–4" }));
});

test("повтор находится среди существующих заданий группы", () => {
  const existing = [
    { id: "e1", title: "Конспект по сердечному циклу", group_id: GROUP_A, due_date: "2026-12-18" },
    { id: "e2", title: "Реферат по ЦНС", description: "Темы 1–3", group_id: GROUP_A, due_date: "2026-12-20" },
  ];
  const duplicate = findHomeworkDuplicate(existing, {
    id: "new", title: "РЕФЕРАТ по ЦНС", description: "темы 1-3", group_id: GROUP_A, due_date: "2026-12-20",
  });
  assert.equal(duplicate?.id, "e2");
  assert.equal(findHomeworkDuplicate(existing, { id: "new", title: "Реферат по ЦНС", description: "Темы 1–3", group_id: GROUP_B, due_date: "2026-12-20" }), null);
  assert.equal(findHomeworkDuplicate(existing, { id: "new", title: "Реферат по ЦНС", description: "Темы 1–3", group_id: GROUP_A, due_date: "2026-12-21" }), null);
  // Безымянная заявка не дубль чего угодно.
  assert.equal(findHomeworkDuplicate(existing, { id: "new", title: "   ", group_id: GROUP_A, due_date: "2026-12-20" }), null);
  assert.equal(findHomeworkDuplicate(null, { id: "new", title: "Реферат", group_id: GROUP_A }), null);
});

test("без срока повтор ловится по названию и группе", () => {
  const existing = [{ id: "e1", title: "Купить тетрадь", group_id: GROUP_A }];
  assert.equal(findHomeworkDuplicate(existing, { id: "n", title: "купить  тетрадь", group_id: GROUP_A })?.id, "e1");
  assert.equal(findHomeworkDuplicate([{ id: "e1", title: "Купить тетрадь", group_id: GROUP_A, due_date: "2026-12-18" }], { id: "n", title: "Купить тетрадь", group_id: GROUP_A }), null);
});

test("dedupeHomeworks оставляет первую строку и сохраняет порядок", () => {
  const rows = [
    { id: "1", title: "Задание А", group_id: GROUP_A, due_date: "2026-12-18", created_at: "2026-12-10T10:00:00Z" },
    { id: "2", title: "Задание Б", group_id: GROUP_A, due_date: "2026-12-19" },
    { id: "3", title: "задание а!", group_id: GROUP_A, due_date: "2026-12-18", created_at: "2026-12-11T10:00:00Z" },
    { id: "4", title: "Задание Б", group_id: GROUP_B, due_date: "2026-12-19" },
  ];
  assert.deepEqual(dedupeHomeworks(rows).map((row) => row.id), ["1", "2", "4"]);
  assert.deepEqual(dedupeHomeworks(null), []);
  assert.deepEqual(dedupeHomeworks([rows[0], rows[0]]).map((row) => row.id), ["1"]);
});
