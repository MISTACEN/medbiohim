import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  elapsedSessionSec,
  remainingSessionSec,
  sessionExpired,
} from "../src/routes/diagnosticum/sessions-clock.ts";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

const NOW = Date.parse("2026-12-06T10:00:00Z");
const at = (offsetSec) => new Date(NOW + offsetSec * 1000).toISOString();

test("Ф3-04: остаток серии считается от начала, а не от полного timer_sec", () => {
  // Серия на 90 секунд началась 30 секунд назад — после reload осталось 60.
  const session = { created_at: at(-30), timer_sec: 90, status: "in_progress" };
  assert.equal(elapsedSessionSec(session, NOW), 30);
  assert.equal(remainingSessionSec(session, NOW), 60);
  assert.equal(sessionExpired(session, NOW), false);

  // Свежая серия: остаток равен полному времени.
  assert.equal(remainingSessionSec({ created_at: at(0), timer_sec: 90 }, NOW), 90);

  // Время вышло: 0, а не отрицательное значение.
  assert.equal(remainingSessionSec({ created_at: at(-120), timer_sec: 90 }, NOW), 0);
  assert.equal(sessionExpired({ created_at: at(-120), timer_sec: 90 }, NOW), true);
});

test("Ф3-04: серия без таймера и завершённая серия остатка не имеют", () => {
  assert.equal(remainingSessionSec({ created_at: at(-10), timer_sec: null }, NOW), null);
  assert.equal(remainingSessionSec({ created_at: at(-10), timer_sec: 0 }, NOW), null);
  assert.equal(
    remainingSessionSec({ created_at: at(-10), timer_sec: 90, status: "finished" }, NOW),
    null,
  );
  assert.equal(
    remainingSessionSec({ created_at: at(-10), timer_sec: 90, status: "abandoned" }, NOW),
    null,
  );
  // Неизвестное время начала: не подставляем полный таймер молча.
  assert.equal(remainingSessionSec({ created_at: "не дата", timer_sec: 90 }, NOW), null);
  assert.equal(elapsedSessionSec({ created_at: null }, NOW), null);
  // Серия без таймера не считается истёкшей — её нельзя закрывать по времени.
  assert.equal(sessionExpired({ created_at: at(-600), timer_sec: null }, NOW), false);
});

test("Ф3-04: восстановление серии отдаёт остаток и начало серии", async () => {
  const route = await source("../src/routes/diagnosticum/sessions.ts");
  // Форма ответа вынесена в session-restore (бюджет маршрутного файла 400 строк).
  assert.match(route, /sessionRestorePayload\(loaded\.session, loaded\.attempts\)/);
  // Новая серия отдаёт тот же контракт.
  assert.match(route, /remaining_sec: timerSec/);

  const restore = await source("../src/routes/diagnosticum/session-restore.ts");
  // Восстановление: остаток считается на сервере, клиент его не угадывает.
  assert.match(restore, /remaining_sec: remainingSessionSec\(session\)/);
  assert.match(restore, /started_at: session\.created_at \?\? null/);

  const list = await source("../src/routes/diagnosticum/sessions-list.ts");
  // История показывает остаток по незавершённой серии — «продолжить» ведёт в живую.
  assert.match(list, /remaining_sec: remainingSessionSec\(row\)/);
  assert.match(list, /created_at: row\.created_at/);
});
