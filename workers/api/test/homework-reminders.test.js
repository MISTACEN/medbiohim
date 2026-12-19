/**
 * Пак 17, стр. 102 — уведомления и напоминания о сроках ДЗ.
 *
 * Проверяем расчёт моментов: за 24 часа и за 2 часа до срока, окно доставки
 * (cron ходит раз в час), ключ «уже отправлено», текст для чата и то, что
 * закрытые/бессрочные задания не напоминаются.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  REMINDER_GRACE_MINUTES,
  REMINDER_OFFSETS_HOURS,
  dueHomeworkReminders,
  homeworkDueAt,
  offsetLabel,
  planHomeworkReminders,
  reminderKey,
  reminderText,
  userReminderKey,
} from "../src/lib/homework-reminders.ts";

// Срок 20.12 в 23:59 по Владивостоку (+10) — это 20.12 13:59 UTC.
const DUE = "2026-12-20 23:59:00";
const DUE_UTC = "2026-12-20T13:59:00.000Z";
const HW = { id: "h-1", title: "Реферат по ЦНС", subject_name: "Гистология", due_at: DUE, my_status: "pending" };

test("срок без зоны считается местным (Владивосток) и даёт 23:59", () => {
  assert.equal(new Date(homeworkDueAt({ due_at: DUE })).toISOString(), DUE_UTC);
  // Только дата — «до конца дня».
  assert.equal(new Date(homeworkDueAt({ due_date: "2026-12-20" })).toISOString(), DUE_UTC);
  // Явная зона не переписывается.
  assert.equal(new Date(homeworkDueAt({ due_at: "2026-12-20T13:59:00Z" })).toISOString(), DUE_UTC);
  assert.equal(homeworkDueAt({}), null);
  assert.equal(homeworkDueAt({ due_at: "не дата", due_date: null }), null);
});

test("два напоминания: за 24 часа и за 2 часа, по возрастанию времени", () => {
  const planned = planHomeworkReminders([HW], { now: "2026-12-17T00:00:00Z" });
  assert.deepEqual(planned.map((r) => r.offset_hours), [24, 2]);
  assert.deepEqual(planned.map((r) => r.remind_at), ["2026-12-19T13:59:00.000Z", "2026-12-20T11:59:00.000Z"]);
  assert.equal(planned[0].due_at, DUE_UTC);
  assert.equal(planned[0].subject, "Гистология");
  assert.deepEqual([...REMINDER_OFFSETS_HOURS], [24, 2]);
  assert.equal(REMINDER_GRACE_MINUTES, 60);
});

test("задание срочнее суток: суточное напоминание не планируется", () => {
  // Срок через 3 часа.
  const planned = planHomeworkReminders([HW], { now: "2026-12-20T10:59:00Z" });
  assert.deepEqual(planned.map((r) => r.offset_hours), [2]);
  assert.equal(planned[0].remind_at, "2026-12-20T11:59:00.000Z");
});

test("прошедший момент напоминания в план не попадает", () => {
  assert.deepEqual(planHomeworkReminders([HW], { now: "2026-12-20T12:00:00Z" }), []);
  assert.deepEqual(planHomeworkReminders([HW], { now: DUE_UTC }), []);
});

test("сданные, оценённые и бессрочные задания не напоминаются", () => {
  const now = "2026-12-17T00:00:00Z";
  assert.deepEqual(planHomeworkReminders([
    { ...HW, id: "a", my_status: "done" },
    { ...HW, id: "b", my_status: "submitted" },
    { ...HW, id: "c", my_status: "graded" },
    { id: "d", title: "Без срока" },
  ], { now }), []);
  assert.deepEqual(planHomeworkReminders(null, { now }), []);
  assert.deepEqual(planHomeworkReminders(undefined, { now }), []);
});

test("окно доставки: напоминание уходит в [момент, момент + час)", () => {
  const before = dueHomeworkReminders([HW], { now: "2026-12-20T11:58:59Z" });
  assert.deepEqual(before, []);
  const atMoment = dueHomeworkReminders([HW], { now: "2026-12-20T11:59:00Z" });
  assert.deepEqual(atMoment.map((r) => r.key), ["h-1:2"]);
  assert.equal(atMoment[0].offset_hours, 2);
  // Через 30 минут cron ещё может успеть (задержка запуска).
  assert.equal(dueHomeworkReminders([HW], { now: "2026-12-20T12:29:00Z" }).length, 1);
  // Час прошёл — окно закрыто, старое напоминание не отправляем.
  assert.deepEqual(dueHomeworkReminders([HW], { now: "2026-12-20T12:59:00Z" }), []);
  // Суточное — в своём окне.
  assert.deepEqual(dueHomeworkReminders([HW], { now: "2026-12-19T14:30:00Z" }).map((r) => r.offset_hours), [24]);
});

test("уже отправленный ключ повторно не возвращается", () => {
  const now = "2026-12-20T12:00:00Z";
  assert.equal(reminderKey("h-1", 2), "h-1:2");
  assert.deepEqual(dueHomeworkReminders([HW], { now, sent: ["h-1:2"] }), []);
  // Чужой ключ не мешает.
  assert.equal(dueHomeworkReminders([HW], { now, sent: new Set(["h-1:24"]) }).length, 1);
});

test("личный ключ отправки: один и тот же срок — разным студентам разный ключ (У-650)", () => {
  const [reminder] = dueHomeworkReminders([HW], { now: "2026-12-20T12:00:00Z" });
  assert.equal(userReminderKey("u-1", reminder), "homework-reminder:u-1:h-1:2");
  assert.equal(userReminderKey("u-2", reminder), "homework-reminder:u-2:h-1:2");
  assert.equal(userReminderKey("u-1", "h-1:24"), "homework-reminder:u-1:h-1:24");
  // Чистая функция глушит совпавший ключ; личные ключи двух студентов не равны,
  // поэтому отметка одного не скрывает напоминание другому в джобе.
  assert.equal(dueHomeworkReminders([HW], { now: "2026-12-20T12:00:00Z", sent: [reminder.key] }).length, 0);
  assert.notEqual(userReminderKey("u-1", reminder.key), userReminderKey("u-2", reminder.key));
});

test("свои смещения и окно доставки уважаются", () => {
  const planned = planHomeworkReminders([HW], { now: "2026-12-20T10:00:00Z", offsetsHours: [1] });
  assert.deepEqual(planned.map((r) => r.key), ["h-1:1"]);
  assert.equal(planned[0].remind_at, "2026-12-20T12:59:00.000Z");
  assert.equal(dueHomeworkReminders([HW], { now: "2026-12-20T13:10:00Z", offsetsHours: [1], graceMinutes: 15 }).length, 1);
  assert.equal(dueHomeworkReminders([HW], { now: "2026-12-20T13:20:00Z", offsetsHours: [1], graceMinutes: 15 }).length, 0);
});

test("текст напоминания: срок, предмет, название и «через сколько»", () => {
  const [twoHours] = planHomeworkReminders([HW], { now: "2026-12-17T00:00:00Z" }).filter((r) => r.offset_hours === 2);
  const text = reminderText(twoHours);
  assert.equal(text, "⏰ Через 2 часа сдать: «Реферат по ЦНС» — Гистология, срок 20.12 в 23:59");
  assert.equal(reminderText({ title: "Без предмета", subject: null, offset_hours: 24, due_at: DUE_UTC }), "⏰ Через сутки сдать: «Без предмета», срок 20.12 в 23:59");
  assert.equal(offsetLabel(1), "Через час");
  assert.equal(offsetLabel(5), "Через 5 часов");
  assert.equal(offsetLabel(21), "Через 21 час");
});
