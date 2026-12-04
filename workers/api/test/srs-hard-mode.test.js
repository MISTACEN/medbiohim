/**
 * Режим «трудные карточки»: выборка по ease, срывам и просрочке.
 *
 * Логика живёт в `src/routes/srs/hard.ts` без Hono/Supabase, поэтому тест
 * импортирует её напрямую (Node снимает типы) — проверяется настоящий код,
 * который использует `/srs/due?mode=hard`, а не его пересказ.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  HARD_EASE_THRESHOLD,
  HARD_OVERDUE_DAYS,
  hardStats,
  isHardCard,
  selectHardCards,
} from "../src/routes/srs/hard.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const read = (relative) => readFile(path.join(ROOT, relative), "utf8");

const NOW = Math.round(Date.parse("2026-12-05T10:00:00Z") / 1000);
const at = (daysFromNow) => new Date((NOW + daysFromNow * 86_400) * 1000).toISOString();
const card = (overrides = {}) => ({
  ease: 2.5,
  interval: 10,
  reps: 3,
  lapses: 0,
  due_at: at(3),
  reviewed_at: at(-10),
  ...overrides,
});

test("srs hard: ease ниже порога — трудная, нормальный ease — нет", () => {
  assert.equal(HARD_EASE_THRESHOLD, 2);
  assert.equal(isHardCard(card({ ease: 1.5 }), NOW), true, "ease 1.5 попадает в выборку");
  assert.equal(isHardCard(card({ ease: 1.99 }), NOW), true);
  assert.equal(isHardCard(card({ ease: 2 }), NOW), false, "порог включительно — уже обычная");
  assert.equal(isHardCard(card({ ease: 2.5 }), NOW), false, "ease 2.5 — обычная карточка");
  assert.equal(isHardCard(card({ ease: "1.7" }), NOW), true, "строковый ease из Supabase тоже читается");
});

test("srs hard: срыв после повтора и lapses", () => {
  // «Снова» сбрасывает reps в 0, но reviewed_at остался — это срыв, не новинка.
  assert.equal(isHardCard(card({ reps: 0 }), NOW), true);
  assert.equal(isHardCard(card({ lapses: 1 }), NOW), true);
  // Новая карточка (ни разу не повторялась) трудной не считается.
  assert.equal(isHardCard(card({ reps: 0, reviewed_at: null }), NOW), false);
});

test("srs hard: давняя просрочка", () => {
  assert.equal(HARD_OVERDUE_DAYS, 14);
  assert.equal(isHardCard(card({ due_at: at(-(HARD_OVERDUE_DAYS + 1)) }), NOW), true);
  assert.equal(isHardCard(card({ due_at: at(-3) }), NOW), false, "недельная просрочка — ещё обычная");
  assert.equal(isHardCard(card({ due_at: at(5) }), NOW), false);
});

test("srs hard: пустая колода и счётчик «N из M»", () => {
  assert.deepEqual(selectHardCards([], NOW), []);
  assert.deepEqual(hardStats([], NOW), { count: 0, total: 0 });

  const rows = [
    card({ id: "hard-ease", ease: 1.5 }),
    card({ id: "hard-lapse", lapses: 2 }),
    card({ id: "regular", ease: 2.5 }),
  ];
  assert.deepEqual(selectHardCards(rows, NOW).map((row) => row.id), ["hard-ease", "hard-lapse"]);
  assert.deepEqual(hardStats(rows, NOW), { count: 2, total: 3 });
});

test("srs hard: /srs/due отдаёт режим и счётчик, клиент передаёт mode=hard", async () => {
  const due = await read("workers/api/src/routes/srs/05-due.ts");
  assert.ok(due.includes('c.req.query("mode") === "hard"'), "маршрут читает ?mode=hard");
  assert.ok(due.includes("selectHardCards(rows, now)"), "выборка идёт через общую функцию");
  assert.ok(due.includes("hardStats(rows, now)"), "счётчик «трудных N из M»");
  assert.ok(due.includes('mode: hardMode ? "hard" : "regular"'), "клиент видит активный режим");
  assert.match(due, /const selected = hardMode \? selectHardCards/, "обычная очередь не фильтруется по трудности");

  const api = await read("src/lib/features-api.ts");
  assert.ok(api.includes('p.set("mode", mode)'), "клиентский srsDue умеет mode=hard");
  assert.ok(api.includes("hard?: SrsHardStats"), "ответ типизирован счётчиком");
});
