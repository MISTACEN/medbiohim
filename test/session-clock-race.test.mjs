/**
 * У-647 (P-139). Гонка таймера при восстановлении серии.
 *
 * Баг: после перезагрузки клиент ставил полный `timer_sec`, и серия
 * «начиналась заново»; первый вопрос терялся с «Время на вопрос вышло».
 * Модель `diagnosticum-session-clock.ts` — чистые функции, браузер не нужен.
 *
 * Здесь именно гонка: сервер уже отдал остаток, а локальные часы/старый
 * `started_at` говорят другое. Доверие должно идти сервер → расчёт → полный
 * таймер, и остаток не может вырасти между двумя восстановлениями.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  isResumable,
  isSessionExpired,
  remainingLabel,
  resumeTimerSec,
} from "../src/components/trainers/diagnosticum-session-clock.ts";

const NOW = Date.parse("2026-12-09T12:00:00Z");

test("серверный остаток сильнее локального started_at", () => {
  // started_at 100 секунд назад при timer 90 → по часам «истекло»,
  // но сервер говорит 30: верим серверу.
  const session = {
    timer_sec: 90,
    remaining_sec: 30,
    started_at: new Date(NOW - 100_000).toISOString(),
    status: "in_progress",
  };
  assert.equal(resumeTimerSec(session, NOW), 30);
  assert.equal(isSessionExpired(session, NOW), false);
});

test("нулевой остаток — серия закрыта, а не начинается заново", () => {
  const session = { timer_sec: 90, remaining_sec: 0, status: "in_progress" };
  assert.equal(resumeTimerSec(session, NOW), 0);
  assert.equal(isSessionExpired(session, NOW), true);
});

test("без remaining_sec остаток не растёт между восстановлениями", () => {
  const startedAt = new Date(NOW - 20_000).toISOString();
  const session = { timer_sec: 120, started_at: startedAt, status: "in_progress" };
  const first = resumeTimerSec(session, NOW);
  const second = resumeTimerSec(session, NOW + 30_000);
  assert.equal(first, 100);
  assert.equal(second, 70);
  assert.ok(second < first, "таймер пошёл назад после reload");
  assert.notEqual(second, 120, "серия перезапустилась с полного таймера");
});

test("часы клиента, убежавшие вперёд, не обнуляют живую серию", () => {
  const startedAt = new Date(NOW + 60_000).toISOString();
  const session = { timer_sec: 90, started_at: startedAt, status: "in_progress" };
  assert.equal(resumeTimerSec(session, NOW), 90, "остаток обрезается сверху timer_sec");
});

test("старый воркер без remaining_sec и без started_at — полный таймер", () => {
  assert.equal(resumeTimerSec({ timer_sec: 45 }, NOW), 45);
  assert.equal(resumeTimerSec({ timer_sec: 0 }, NOW), 0);
  assert.equal(resumeTimerSec({}, NOW), 0);
});

test("подписи и статусы восстановления", () => {
  assert.equal(remainingLabel({ remaining_sec: 0 }), "время истекло");
  assert.equal(remainingLabel({ remaining_sec: 45 }), "ещё 45 с");
  assert.equal(remainingLabel({ remaining_sec: 90 }), "ещё 2 мин");
  assert.equal(remainingLabel({ remaining_sec: null }), null);

  assert.equal(isResumable({ status: "in_progress" }), true);
  assert.equal(isResumable({ status: "finished" }), false);
  assert.equal(isSessionExpired({ status: "finished", timer_sec: 90 }, NOW), false);
});
