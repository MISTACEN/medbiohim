/**
 * У-663. Unit-тесты на чистые модели (пирамида, слой 3).
 *
 * Без React, без jsdom, без сети: только функции, которые можно проверить
 * таблицей «вход → выход». Именно они чаще всего тихо ломаются при
 * рефакторинге, потому что покрыты только косвенно через страницы.
 *
 * Покрыто: subject manifest (слаги/дубли), cache keys (TTL + отпечаток),
 * schedule view (дни, ярлыки, стабильность плана).
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  canonicalSlug,
  colloquiumSubjectsFromManifest,
  resolveActiveSubjectRow,
  splitSubjectRowsByCanonical,
  subjectManifest,
} from "../src/lib/subjects-manifest.ts";
import {
  createTtlCache,
  isStale,
  planFingerprint,
} from "../src/lib/study/plan-cache.ts";
import {
  addDays,
  buildStudyPlan,
  dayLabel,
  toIso,
} from "../src/lib/study/plan.ts";

test("subject manifest: канонические слаги и алиасы", () => {
  assert.equal(canonicalSlug("chemistry_organic_physical"), "organic_chemistry");
  assert.equal(canonicalSlug("histology_cytology"), "histology");
  assert.equal(canonicalSlug("  Physiology "), "physiology");
  assert.equal(canonicalSlug(""), "");

  assert.equal(subjectManifest("physiology").name, "Физиология");
  assert.equal(subjectManifest("histology_cytology").name, "Гистология, цитология");
  // Неизвестный слаг не бросает и возвращает безопасный манифест.
  const unknown = subjectManifest("нет-такого-предмета");
  assert.equal(unknown.slug, "нет-такого-предмета");
  assert.ok(unknown.groups.includes("plan") && unknown.groups.includes("practice"));
  assert.equal(unknown.practice.kind, "none");
  assert.equal(unknown.plan.source, "none");
});

test("subject manifest: дубли строк схлопываются в активную", () => {
  const physiology = [
    { id: "1", slug: "physiology", is_active: false, module_count: 5 },
    { id: "2", slug: "physiology", is_active: true, module_count: 2 },
  ];
  // Активная строка важнее «богатой» неактивной.
  assert.equal(resolveActiveSubjectRow(physiology)?.id, "2");
  assert.equal(resolveActiveSubjectRow([]), null);

  // Если активных нет — выбирается строка с большим числом модулей.
  assert.equal(
    resolveActiveSubjectRow([
      { id: "3", slug: "physiology", is_active: false, module_count: 1 },
      { id: "4", slug: "physiology", is_active: false, module_count: 6 },
    ])?.id,
    "4",
  );

  const rows = [...physiology, { id: "5", slug: "chemistry_organic_physical", is_active: true, module_count: 7 }];
  const resolved = splitSubjectRowsByCanonical(rows);
  assert.deepEqual(resolved.map((row) => row.id).sort(), ["2", "5"]);
});

test("subject manifest: коллоквиумы только у предметов с флагом", () => {
  const subjects = colloquiumSubjectsFromManifest();
  assert.ok(subjects.includes("physiology"));
  assert.ok(!subjects.includes("english"));
});

test("cache keys: TTL и отпечаток плана", () => {
  const now = 1_000_000;
  assert.equal(isStale(null, now), true);
  assert.equal(isStale(now, now), false);
  assert.equal(isStale(now - 61_000, now), true);
  assert.equal(isStale(now - 61_000, now, 100_000), false);

  assert.equal(planFingerprint(null), "");
  assert.equal(
    planFingerprint({ generated_at: "a", since: "b", source_attempt_id: "c" }),
    "a|b|c",
  );
  assert.equal(planFingerprint({ generated_at: "a" }), "a||");
  assert.equal(planFingerprint({ generated_at: "a" }), planFingerprint({ generated_at: "a" }));

  const cache = createTtlCache(60_000);
  cache.set("key", { value: 1 });
  assert.deepEqual(cache.get("key")?.data, { value: 1 });
  assert.equal(cache.get("missing"), null);

  const expired = createTtlCache(0);
  expired.set("key", { value: 2 }, 1_000);
  assert.equal(expired.get("key", 1_001), null, "запись с TTL=0 должна считаться протухшей");
});

test("schedule view: даты и ярлыки не зависят от часов машины", () => {
  assert.equal(toIso(new Date("2026-12-09T12:00:00Z")), "2026-12-09");
  assert.equal(addDays("2026-12-09", 1), "2026-12-10");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(dayLabel("2026-12-09", "2026-12-09"), "09.12, ср — сегодня");
  assert.equal(dayLabel("2026-12-10", "2026-12-09"), "10.12, чт — завтра");
  assert.equal(dayLabel("2026-12-20", "2026-12-09"), "20.12, вс");
});

test("schedule view: план детерминирован и не ставит задачи в прошлое", () => {
  const today = new Date("2026-12-09T09:00:00");
  const input = {
    brief: [
      "ДЗ на 15.12",
      "1. Контрольная работа по физиологии",
      "2. Тесты по гистологии",
    ].join("\n"),
    today,
  };
  const first = buildStudyPlan(input);
  const second = buildStudyPlan(input);

  assert.deepEqual(first, second, "план зависит от скрытого состояния");
  assert.ok(first.days.length > 0);
  for (const day of first.days) {
    assert.ok(day.date >= "2026-12-09", `задача в прошлом: ${day.date}`);
  }
  const ids = first.days.flatMap((day) => day.items.map((item) => item.id));
  assert.equal(new Set(ids).size, ids.length, "id задач не уникальны");
  assert.ok(first.days.some((day) => day.focus.length > 0));
});
