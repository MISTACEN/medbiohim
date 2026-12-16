/**
 * Пак 17, стр. 101 — синхронизация ДЗ с календарём и главной.
 *
 * Проверяем чистую часть: задание со сроком даёт событие календаря
 * (30-минутный блок, заканчивающийся в срок), а лента главной смешивает пары и
 * ДЗ в одном порядке. Заодно убеждаемся, что тип `homework` не поднимает
 * будильник занятия и что события ДЗ действительно уходят в тот же .ics.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  HOMEWORK_BLOCK_MINUTES,
  buildMainFeed,
  homeworkCalendarEvents,
  homeworkDeadline,
  isHomeworkDone,
} from "../src/lib/homework-sync.ts";
import { alarmTriggerFs } from "../src/lib/ics-alarm.ts";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("задание со сроком → 30-минутный блок, заканчивающийся в 23:59", () => {
  const [event] = homeworkCalendarEvents([
    { id: "a1", title: "Реферат по ЦНС", due_date: "2026-12-20", subject_name: "Гистология" },
  ]);
  assert.equal(event.id, "homework-a1");
  assert.equal(event.date, "2026-12-20");
  assert.equal(event.end_time, "23:59");
  assert.equal(event.start_time, "23:29");
  assert.equal(HOMEWORK_BLOCK_MINUTES, 30);
  assert.equal(event.subject_name, "ДЗ: Реферат по ЦНС");
  assert.equal(event.type, "homework");
  assert.equal(event.notes, "Гистология");
});

test("due_at со временем задаёт конец блока, а не полночь", () => {
  const deadline = homeworkDeadline({ due_at: "2026-12-18T12:00:00", due_date: "2026-12-18" });
  assert.deepEqual(deadline, { date: "2026-12-18", time: "12:00" });
  const [event] = homeworkCalendarEvents([{ id: "a2", title: "Задачи", due_at: "2026-12-18 12:00:00" }]);
  assert.equal(event.start_time, "11:30");
  assert.equal(event.end_time, "12:00");
});

test("срок 00:00 не уезжает на сутки: блок остаётся в день сдачи", () => {
  const [event] = homeworkCalendarEvents([{ id: "a3", title: "Сдать до полуночи", due_at: "2026-12-21T00:00:00" }]);
  assert.equal(event.date, "2026-12-21");
  assert.equal(event.end_time, "23:59");
  assert.equal(event.start_time, "23:29");
});

test("ранний срок не даёт отрицательного времени начала", () => {
  const [event] = homeworkCalendarEvents([{ id: "a4", title: "Утреннее", due_at: "2026-12-18 00:10:00" }]);
  // 00:10 — не полночь, значит срок честный; начало прижимается к 00:00.
  assert.equal(event.date, "2026-12-18");
  assert.equal(event.end_time, "00:10");
  assert.equal(event.start_time, "00:00");
});

test("сданные и бессрочные задания в календарь не попадают", () => {
  const events = homeworkCalendarEvents([
    { id: "b1", title: "Сдано", due_date: "2026-12-20", my_status: "done" },
    { id: "b2", title: "Оценено", due_date: "2026-12-20", my_status: "graded" },
    { id: "b3", title: "Без срока" },
    { id: "b4", title: "Пустой срок", due_at: "", due_date: null },
    { id: "b5", title: "Активное", due_date: "2026-12-22", my_status: "pending" },
  ]);
  assert.deepEqual(events.map((e) => e.id), ["homework-b5"]);
  assert.equal(isHomeworkDone({ my_status: "SUBMITTED" }), true);
  assert.equal(isHomeworkDone({ my_status: null }), false);
});

test("события отсортированы по дате и времени, описание влезает в предел", () => {
  const events = homeworkCalendarEvents([
    { id: "c2", title: "Позже", due_date: "2026-12-25" },
    { id: "c1", title: "Раньше", due_at: "2026-12-20 10:00:00", description: "а".repeat(1000) },
  ]);
  assert.deepEqual(events.map((e) => e.id), ["homework-c1", "homework-c2"]);
  assert.ok(events[0].notes.length <= 241, "длинное описание обрезано");
  assert.ok(events[0].notes.endsWith("…"));
});

test("тип homework не поднимает будильник, а .ics принимает такие события", async () => {
  assert.equal(alarmTriggerFs("homework"), null);
  const source = await read("../src/lib/calendar-feed.ts");
  // buildCalendar берёт UID/DTSTART/SUMMARY из FeedEntry и зовёт alarmTriggerFs(type).
  assert.match(source, /UID:\$\{entry\.id\}@medbiohim/);
  assert.match(source, /alarmTriggerFs\(entry\.type\)/);
});

test("лента главной: пара утром и ДЗ вечером одного дня идут по времени", () => {
  const feed = buildMainFeed({
    today: "2026-12-17",
    lessons: [{ id: "l1", date: "2026-12-17", start_time: "09:00", subject_name: "Гистология" }],
    homeworks: [{ id: "h1", title: "Прочитать лекцию", due_date: "2026-12-17", subject_name: "Гистология" }],
  });
  assert.deepEqual(feed.map((i) => `${i.kind}:${i.id}`), ["lesson:lesson-l1", "homework:homework-h1"]);
  assert.equal(feed[0].time, "09:00");
  assert.equal(feed[1].time, "23:59");
  assert.equal(feed[1].subject, "Гистология");
});

test("лента главной: отменённые пары, прошедшие пары и сданные ДЗ отброшены", () => {
  const feed = buildMainFeed({
    today: "2026-12-17",
    lessons: [
      { id: "l0", date: "2026-12-16", start_time: "09:00", subject_name: "Прошлая пара" },
      { id: "l1", date: "2026-12-17", start_time: "10:00", subject_name: "Отменённая", is_cancelled: true },
      { id: "l2", date: "2026-12-18", start_time: "11:00", subject_name: "Физиология" },
    ],
    homeworks: [
      { id: "h1", title: "Сданное", due_date: "2026-12-17", my_status: "submitted" },
      { id: "h2", title: "Активное", due_date: "2026-12-19" },
    ],
  });
  assert.deepEqual(feed.map((i) => i.id), ["lesson-l2", "homework-h2"]);
});

test("лента главной: просроченное ДЗ остаётся первым и помечается, limit режет хвост", () => {
  const feed = buildMainFeed({
    today: "2026-12-17",
    lessons: [{ id: "l1", date: "2026-12-18", start_time: "11:00", subject_name: "Физиология" }],
    homeworks: [
      { id: "h1", title: "Долг", due_date: "2026-12-15" },
      { id: "h2", title: "Скоро", due_date: "2026-12-20" },
    ],
  });
  assert.equal(feed[0].id, "homework-h1");
  assert.equal(feed[0].overdue, true);
  assert.equal(feed[0].date, "2026-12-15");
  assert.equal(feed[1].kind, "lesson");
  assert.equal(feed[2].overdue, false);
  assert.equal(buildMainFeed({ today: "2026-12-17", lessons: [], homeworks: [{ id: "h3", title: "Срок", due_date: "2026-12-20" }], limit: 1 }).length, 1);
});

test("пустой вход не роняет ленту и календарь", () => {
  assert.deepEqual(homeworkCalendarEvents(null), []);
  assert.deepEqual(homeworkCalendarEvents(undefined), []);
  assert.deepEqual(buildMainFeed({ today: "2026-12-17" }), []);
  assert.deepEqual(buildMainFeed({ today: "2026-12-17", lessons: [{ id: "x", date: "мусор" }] }), []);
});
