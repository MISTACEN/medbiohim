/**
 * Пак 25, У-223 / У-379 — BFF `GET /api/v1/study/overview`.
 *
 * Проверяем контракт частичного отказа (T-08): упавший источник даёт `null` и
 * `partial: true`, остальные поля остаются; а также то, что маршрут смонтирован
 * в группе academic, путь есть в реестре и контракт описан.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  assembleStudyOverview,
  buildAcademicCore,
  buildLeagueCore,
  buildSrsCore,
  loadStudyOverview,
  STUDY_OVERVIEW_SOURCES,
} from "../src/lib/study-overview.ts";
import { leagueStanding } from "../src/lib/league-standings.ts";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

const sample = {
  academic: { metrics: { closed: 1, in_progress: 2, not_started: 3, debts: 1, tracked: 6 }, debts: [] },
  progress: { overall_pct: 42, homework: { total: 10, done: 4 }, tests: { attempts: 5, finished: 5, avg_score: 71 }, summary: { subjects_count: 3, topics_count: 40, completed_topics_count: 12 } },
  srs: { due: 18, learning: 7, total: 120, subjects: [] },
  league: { week_start: "2026-12-14T00:00:00.000Z", points: 34, rank: 5, total: 40, league: "Бронза", next: null },
  activity: [{ id: "e1", kind: "test_finished", subject_slug: "histology", ref_id: null, payload: {}, created_at: "2026-12-17T08:00:00.000Z" }],
};

const okLoaders = () => Object.fromEntries(STUDY_OVERVIEW_SOURCES.map((name) => [name, async () => sample[name]]));

test("все источники ответили — partial: false, поля заполнены", async () => {
  const overview = await assembleStudyOverview(okLoaders(), new Date("2026-12-17T09:00:00.000Z"));
  assert.equal(overview.partial, false);
  assert.deepEqual(overview.unavailable, []);
  assert.deepEqual(overview.errors, {});
  assert.deepEqual(overview.academic, sample.academic);
  assert.deepEqual(overview.progress, sample.progress);
  assert.deepEqual(overview.srs, sample.srs);
  assert.deepEqual(overview.league, sample.league);
  assert.deepEqual(overview.activity, sample.activity);
  assert.equal(overview.generated_at, "2026-12-17T09:00:00.000Z");
});

test("один источник упал — partial: true, null в поле, остальные живы", async () => {
  const loaders = okLoaders();
  loaders.league = async () => { throw new Error("RPC down"); };
  const overview = await assembleStudyOverview(loaders);
  assert.equal(overview.partial, true);
  assert.equal(overview.league, null);
  assert.deepEqual(overview.unavailable, ["league"]);
  assert.equal(overview.errors.league, "RPC down");
  assert.deepEqual(overview.academic, sample.academic);
  assert.deepEqual(overview.srs, sample.srs);
});

test("нет загрузчика — то же, что отказ, остальное собирается", async () => {
  const loaders = okLoaders();
  delete loaders.srs;
  const overview = await assembleStudyOverview(loaders);
  assert.equal(overview.partial, true);
  assert.equal(overview.srs, null);
  assert.deepEqual(overview.unavailable, ["srs"]);
  assert.equal(overview.errors.srs, "no_loader");
});

test("упали все — ответ всё равно не исключение, поля null", async () => {
  const failing = Object.fromEntries(STUDY_OVERVIEW_SOURCES.map((name) => [name, async () => { throw "boom"; }]));
  const overview = await assembleStudyOverview(failing);
  assert.equal(overview.partial, true);
  assert.deepEqual(overview.unavailable, [...STUDY_OVERVIEW_SOURCES]);
  for (const name of STUDY_OVERVIEW_SOURCES) {
    assert.equal(overview[name], null, name);
    assert.equal(overview.errors[name], "boom");
  }
});

test("пустой массив активности — валидный ответ, не null и не partial", async () => {
  const loaders = okLoaders();
  loaders.activity = async () => [];
  const overview = await assembleStudyOverview(loaders);
  assert.equal(overview.partial, false);
  assert.deepEqual(overview.activity, []);
});

test("академика: счётчики как metrics /academic/state, долги — только failed/retake_required", () => {
  const core = buildAcademicCore([
    { target_type: "topic", target_id: "t1", subject_id: "s1", learning_status: "completed", academic_status: "passed" },
    { target_type: "topic", target_id: "t2", subject_id: "s1", learning_status: "in_progress", academic_status: "pending" },
    { target_type: "subject", target_id: "s1", subject_id: "s1", learning_status: "not_started", academic_status: "failed" },
    { target_type: "topic", target_id: "t3", subject_id: null, learning_status: "in_progress", academic_status: "retake_required" },
  ]);
  assert.deepEqual(core.metrics, { closed: 1, in_progress: 2, not_started: 1, debts: 2, tracked: 4 });
  assert.equal(core.debts.length, 2);
  assert.deepEqual(core.debts[0], { target_type: "subject", target_id: "s1", subject_id: "s1", learning_status: "not_started", academic_status: "failed" });
  assert.equal(core.debts[1].subject_id, null);
  assert.deepEqual(buildAcademicCore([]), { metrics: { closed: 0, in_progress: 0, not_started: 0, debts: 0, tracked: 0 }, debts: [] });
});

test("SRS: due по due_at <= now, learning по reps>0 и interval<2, предметы по slug", () => {
  const now = new Date("2026-12-17T12:00:00.000Z");
  const core = buildSrsCore([
    { due_at: "2026-12-17T11:00:00.000Z", reps: 3, interval: 5, subject_slug: "histology" },
    { due_at: "2026-12-18T11:00:00.000Z", reps: 1, interval: 1, subject_slug: "histology" },
    { due_at: null, reps: 0, interval: 0, subject_slug: "chemistry" },
    { due_at: "2026-12-10T00:00:00.000Z", reps: 0, interval: 0, subject_slug: null },
  ], now);
  assert.equal(core.total, 4);
  assert.equal(core.due, 2);
  assert.equal(core.learning, 1);
  assert.deepEqual(core.subjects, [
    { subject_slug: "histology", count: 2 },
    { subject_slug: "chemistry", count: 1 },
  ]);
});

test("лига: та же шкала и следующая лига, что у /league", () => {
  const core = buildLeagueCore({ weekStart: "w", points: 70, rank: 3, total: 20 });
  assert.equal(core.league, "Серебро");
  assert.deepEqual(core.next, { name: "Золото", remaining: 70 });
  assert.deepEqual(leagueStanding(0), { league: "Бронза", next: { name: "Бронза", min: 1 } });
  assert.deepEqual(leagueStanding(500), { league: "Алмаз", next: null });
  assert.equal(buildLeagueCore({ weekStart: "w", points: Number.NaN, rank: null, total: null }).points, 0);
});

test("loadStudyOverview: отказ одной таблицы не роняет сводку", async () => {
  // Фейковый клиент: отвечает только на те таблицы, что перечислены, остальные — ошибкой.
  // user_subject_progress и user_topic_progress нарочно отсутствуют — прогресс
  // должен упасть, а академика, SRS, лига и лента собраться.
  const tables = {
    student_academic_states: [{ target_type: "topic", target_id: "t1", subject_id: "s1", learning_status: "in_progress", academic_status: "failed" }],
    test_attempts: [{ status: "submitted", percent: 60 }],
    group_memberships: [],
    srs_cards: [{ due_at: "2026-12-16T00:00:00.000Z", reps: 1, interval: 1, subject_slug: "histology" }],
    activity_events: [{ id: "e1", kind: "srs_review", subject_slug: null, ref_id: null, payload: {}, created_at: "2026-12-17T08:00:00.000Z" }],
  };
  const db = {
    from(table) {
      const rows = tables[table];
      const result = rows
        ? { data: rows, error: null }
        : { data: null, error: { message: `relation "${table}" does not exist` } };
      const chain = {
        select: () => chain,
        eq: () => chain,
        gte: () => chain,
        in: () => chain,
        order: () => chain,
        limit: () => Promise.resolve(result),
        then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
      };
      return chain;
    },
  };
  const overview = await loadStudyOverview({ db, service: null, userId: "u1", now: new Date("2026-12-17T12:00:00.000Z") });
  // Прогресс упал: его таблиц прогресса в фейке нет.
  assert.equal(overview.progress, null);
  assert.equal(overview.partial, true);
  assert.ok(overview.unavailable.includes("progress"));
  assert.match(overview.errors.progress, /user_subject_progress|user_topic_progress/);
  // Остальные источники собраны, включая лигу без service-клиента (по своим событиям).
  assert.equal(overview.academic.metrics.debts, 1);
  assert.equal(overview.srs.due, 1);
  assert.equal(overview.league.points, 2);
  assert.equal(overview.league.rank, null);
  assert.equal(overview.activity.length, 1);
  // activity_events читается дважды (лента и лига) — обе выборки из одной таблицы.
  assert.equal(overview.activity[0].kind, "srs_review");
});

test("маршрут смонтирован в группе academic, путь есть в реестре, контракт описан", async () => {
  const index = await source("../src/index.ts");
  assert.match(index, /import studyOverview from "\.\/routes\/study-overview"/);
  assert.match(index, /v1\.route\("\/study", gatedModule\("academic", studyOverview\)\)/);

  const route = await source("../src/routes/study-overview.ts");
  assert.match(route, /studyOverview\.get\("\/overview", requireAuth/);
  assert.match(route, /loadStudyOverview\(/);

  const endpoints = await source("../../../src/lib/endpoints.ts");
  assert.match(endpoints, /studyOverview: \(query\?: string\): string => withQuery\("\/study\/overview", query\)/);

  const contract = await source("../../../docs/architecture/STUDY-OVERVIEW-BFF.md");
  assert.match(contract, /partial/);
  assert.match(contract, /unavailable/);
  assert.match(contract, /GET \/api\/v1\/study\/overview/);

  const trigger = await source("../../../src/lib/study/overview-trigger.ts");
  assert.match(trigger, /OVERVIEW_TTI_BUDGET_MS = 2500/);
  assert.match(trigger, /OVERVIEW_REQUEST_THRESHOLD = 10/);
});
