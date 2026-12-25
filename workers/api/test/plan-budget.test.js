/**
 * S1-B/S1-D/S1-G/S1-H — чистые правила планировщика подготовки.
 *
 * buildPlanDays раскладывает шаги в пределах дневного бюджета минут (оценка
 *_minutes на шаг), добавляет блок программы аттестации и полный проход,
 * mergeDoneDays переносит отметки по содержанию шага, isPlanStale находит
 * протухшие дни, planIndicators считает честные индикаторы.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* обычный резолвер попробует сам */
      }
    }
    return nextResolve(specifier, context);
  },
});
test.after(() => hooks.deregister());

const planning = await import("../src/routes/study-prep/planning/days.ts");
const { buildPlanDays, mergeDoneDays, isPlanStale, planIndicators, estimateMinutes } = planning;

const TOPICS = [
  { topic_id: "t1", title: "Тема 1", mastery_pct: 30 },
  { topic_id: "t2", title: "Тема 2", mastery_pct: 85 },
  { topic_id: "t3", title: "Тема 3", mastery_pct: 10 },
  { topic_id: "t4", title: "Тема 4", mastery_pct: 90 },
];

function makeTopics(count) {
  return Array.from({ length: count }, (_, i) => ({ topic_id: `t${i + 1}`, title: `Тема ${i + 1}`, mastery_pct: 40 }));
}

test("бюджет дня: при 15 минутах в дне не больше одного разбора; перегруз — только последний день", () => {
  const days = buildPlanDays({
    topics: TOPICS,
    today: "2026-12-24",
    eventDate: "2027-01-20",
    subjectSlug: "chemistry_organic_physical",
    readiness: 50,
    dailyMinutes: 15,
  });
  const teaching = days.filter((day) => day.label.startsWith("День"));
  assert.ok(teaching.length > 1, "план разложен на несколько дней");
  teaching.forEach((day, index) => {
    const minutes = day.items.reduce((sum, item) => sum + estimateMinutes(item.kind), 0);
    assert.ok(day.items.length > 0, `день ${day.date} не пустой`);
    const isLast = index === teaching.length - 1;
    if (!isLast) assert.ok(minutes <= 15, `день ${day.date} уложился в бюджет 15 (а не ${minutes})`);
    const planItems = day.items.filter((item) => item.kind === "plan");
    assert.ok(planItems.length <= 1, `в день ${day.date} при бюджете 15 попадает один разбор, а не ${planItems.length}`);
  });
});

test("глубокие ссылки шагов: практика и тест по теме, карточки с вкладкой", () => {
  const days = buildPlanDays({
    topics: TOPICS,
    today: "2026-12-24",
    eventDate: "2027-01-20",
    subjectSlug: "chemistry_organic_physical",
    readiness: 50,
    dailyMinutes: 30,
  });
  const hrefs = days.flatMap((day) => day.items.map((item) => item.href));
  assert.ok(hrefs.some((href) => href === "/subjects/chemistry_organic_physical?tab=practice&topic=t1"), "разбор ведёт в практику темы");
  assert.ok(hrefs.some((href) => href.includes("tab=tests&topic=") && href.includes("start=1")), "тест темы запускается сразу");
  assert.ok(hrefs.includes("/cards?tab=packs"), "карточки — на вкладку паков");
  assert.ok(hrefs.includes("/cards?tab=review"), "повторения — на вкладку повторения");
});

test("программа аттестации: блок состава и полный проход с test_id", () => {
  const attestation = {
    slug: "zachet",
    title: "Зачёт по химии",
    stages_count: 3,
    tests_count: 5,
    tasks_count: 3,
    pass_score: 70,
    test_id: "test-123",
  };
  const days = buildPlanDays({
    topics: TOPICS,
    today: "2026-12-24",
    eventDate: "2027-01-20",
    subjectSlug: "chemistry_organic_physical",
    readiness: 50,
    dailyMinutes: 30,
    attestation,
  });
  const hrefs = days.flatMap((day) => day.items.map((item) => item.href));
  assert.ok(hrefs.includes("/subjects/chemistry_organic_physical/attestations/zachet"), "состав ведёт на страницу аттестации");
  assert.ok(hrefs.includes("/tests?open=test-123"), "полный проход ведёт на банк аттестации");
  const program = days.flatMap((day) => day.items).find((item) => item.kind === "attestation_stage");
  assert.match(program.title, /этапов 3/);
});

test("без тем и аттестации — маршрут из программы и диагностики, а не пустой план", () => {
  const days = buildPlanDays({
    topics: [],
    today: "2026-12-24",
    eventDate: "2027-01-20",
    subjectSlug: "chemistry_organic_physical",
    readiness: 0,
  });
  const texts = days.flatMap((day) => day.items.map((item) => item.title)).join(" | ");
  assert.match(texts, /программу предмета/);
  assert.match(texts, /диагностический тест/);
  assert.match(texts, /состав аттестации/);
});

test("mergeDoneDays переносит отметки по содержанию шага, а не по позиции", () => {
  const oldDays = [
    { date: "2026-12-24", label: "День 1", items: [{ kind: "plan", title: "Разобрать: А", href: "/a", why: "", done: true }] },
    { date: "2026-12-25", label: "День 2", items: [{ kind: "plan", title: "Разобрать: Б", href: "/b", why: "", done: false }] },
  ];
  const newDays = [
    { date: "2026-12-26", label: "День 1", items: [{ kind: "plan", title: "Разобрать: Б", href: "/b2", why: "", done: false }] },
    { date: "2026-12-27", label: "День 2", items: [{ kind: "plan", title: "Разобрать: А", href: "/a2", why: "", done: false }] },
  ];
  const merged = mergeDoneDays(oldDays, newDays);
  assert.equal(merged[1].items[0].done, true, "отметка «Разобрать: А» перенесена");
  assert.equal(merged[0].items[0].done, false, "незавершённый шаг не отмечен");
});

test("isPlanStale: прошлые даты при живом событии — да, прошедшее событие — нет", () => {
  const stale = { event_date: "2027-01-20", days: [{ date: "2026-12-01", label: "", items: [{ kind: "plan", title: "x", href: "", why: "", done: false }] }] };
  const fresh = { event_date: "2027-01-20", days: [{ date: "2027-01-18", label: "", items: [{ kind: "plan", title: "x", href: "", why: "", done: false }] }] };
  const past = { event_date: "2026-11-01", days: [{ date: "2026-10-01", label: "", items: [{ kind: "plan", title: "x", href: "", why: "", done: false }] }] };
  assert.equal(isPlanStale(stale, "2026-12-24"), true);
  assert.equal(isPlanStale(fresh, "2026-12-24"), false);
  assert.equal(isPlanStale(past, "2026-12-24"), false, "исторический план не пересобирается");
});

test("planIndicators: 4 шкалы, без попыток — null («не измерено»), а не 0", () => {
  const topics = [
    { topic_id: "t1", title: "A", mastery_pct: 80, last_attempt_at: "2026-12-01T10:00:00Z" },
    { topic_id: "t2", title: "B", mastery_pct: 30 },
    { topic_id: "t3", title: "C", mastery_pct: 90, last_attempt_at: "2026-12-22T10:00:00Z" },
  ];
  const indicators = planIndicators(topics, "2026-12-24");
  assert.deepEqual(indicators, {
    total: 3, measured: 3, viewed: 3, recognized: 2, speakable: null, durable: 1,
  }, "устойчиво — только тема с верным ответом 3+ дней назад и освоенностью ≥70");
  const empty = planIndicators(topics.map((t) => ({ ...t, mastery_pct: 0, last_attempt_at: null })), "2026-12-24");
  assert.equal(empty.viewed, null, "0 попыток — «не измерено», а не «просмотрено 0»");
  assert.equal(empty.recognized, null);
  assert.equal(empty.durable, null);
  assert.deepEqual(planIndicators([], "2026-12-24"), { total: 0, measured: 0, viewed: null, recognized: null, speakable: null, durable: null });
});

test("окно тем: зачёт берёт весь семестр до даты, промежуточная КР — после прошлой контрольной", async () => {
  const { prepReadinessForEvents } = await import("../src/routes/study-prep/planning/readiness.ts");
  const ACTIVE = "11111111-1111-4111-8111-111111111111";
  const DUP = "22222222-2222-4222-8222-222222222222";
  const tables = {
    subjects: [
      { id: DUP, slug: null, name: "Химия", is_active: false },
      { id: ACTIVE, slug: "chemistry_organic_physical", name: "Химия", is_active: true },
    ],
    curriculum_items: [
      { subject_id: ACTIVE, topic_id: "t-early", title: "Тема 1 сентября", planned_date: "2026-09-10", is_active: true, item_type: "lesson" },
      { subject_id: ACTIVE, topic_id: "t-mid", title: "Тема ноября", planned_date: "2026-11-20", is_active: true, item_type: "lesson" },
      { subject_id: ACTIVE, topic_id: "t-late", title: "Тема декабря", planned_date: "2026-12-15", is_active: true, item_type: "lesson" },
    ],
    modules: [],
    topics: [],
    schedule_entries: [{ subject_id: DUP, date: "2026-12-01", event_kind: "control_work" }],
  };
  const fake = {
    from(table) {
      let rows = [...(tables[table] || [])];
      const api = {
        select() { return api; },
        in(col, vals) { rows = rows.filter((r) => vals.includes(r[col])); return api; },
        eq(col, val) { rows = rows.filter((r) => r[col] === val); return api; },
        not(col, op, val) { rows = op === "is" && val === null ? rows.filter((r) => r[col] != null) : rows; return api; },
        lte(col, val) { rows = rows.filter((r) => r[col] != null && r[col] <= val); return api; },
        lt(col, val) { rows = rows.filter((r) => r[col] != null && r[col] < val); return api; },
        order(col, opts = {}) { rows.sort((a, b) => String(a[col]).localeCompare(String(b[col])) * (opts.ascending === false ? -1 : 1)); return api; },
        limit(n) { rows = rows.slice(0, n); return api; },
        then(resolve, reject) { return Promise.resolve({ data: rows, error: null }).then(resolve, reject); },
      };
      return api;
    },
  };
  const mkEvent = (id, kind) => ({ id, date: "2027-01-13", event_kind: kind, subject_id: DUP, subject_name: "Химия" });
  const map = await prepReadinessForEvents(fake, [mkEvent("ev-credit", "credit"), mkEvent("ev-kr", "control_work")], []);
  assert.equal(map.get("ev-credit").subject_slug, "chemistry_organic_physical", "выключенный дубль заменён активным");
  assert.deepEqual(map.get("ev-credit").topics.map((t) => t.title), ["Тема декабря", "Тема ноября", "Тема 1 сентября"], "зачёт берёт весь семестр, а не только после КР");
  assert.deepEqual(map.get("ev-kr").topics.map((t) => t.title), ["Тема декабря"], "промежуточная КР — только после прошлой контрольной 01.12");
});
