import { ok, fail, requestId } from "../../lib/response";
import { isEmptyAttempt } from "../../lib/attempt-flags";
import { requireAuth } from "../../middleware/auth";
import { UUID, invalid, safeAttempt } from "./shared";

import type { TestsRouter } from "./types";

export function registerHistoryRoutes(tests: TestsRouter) {

tests.get("/attempts", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase"), user = c.get("user");
  const testId = c.req.query("test_id");
  if (testId && !UUID.test(testId)) return invalid(c, rid, "Некорректный ID теста");
  try {
    let q = db.from("test_attempts")
      .select("id,test_id,user_id,status,score,max_score,percent,started_at,finished_at,group_id,session_id,context_version,tests(title,subject_id)")
      .eq("user_id", user.id).order("started_at", { ascending: false }).limit(50);
    if (testId) q = q.eq("test_id", testId);
    const { data, error } = await q;
    if (error) {
      const { body, status } = fail("DB_UNAVAILABLE", "История попыток временно недоступна", 503, rid);
      return c.json(body, status as 503);
    }
    const items = (data || []).map((row: any) => {
      const test = Array.isArray(row.tests) ? row.tests[0] : row.tests;
      return {
        ...safeAttempt(row),
        test_title: test?.title || "",
        subject_id: test?.subject_id || null,
        // Пустая попытка: закрыта без ответов. В истории такие не должны читаться
        // как «сдал на 0 %» (см. lib/attempt-flags).
        is_empty: isEmptyAttempt(row),
      };
    });
    return c.json(ok({ items }, rid));
  } catch {
    const { body, status } = fail("DB_UNAVAILABLE", "История попыток временно недоступна", 503, rid);
    return c.json(body, status as 503);
  }
});

tests.get("/:id/bank-progress", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase"), user = c.get("user");
  const testId = String(c.req.param("id") || "");
  const groupId = String(c.req.query("group_id") || "");
  if (!UUID.test(testId) || (groupId && !UUID.test(groupId))) return invalid(c, rid, "Некорректный ID теста или группы");
  try {
    if (groupId) {
      const { data: membership, error } = await db.from("group_memberships").select("group_id").eq("user_id", user.id).eq("group_id", groupId).eq("is_active", true).limit(1);
      if (error) throw error;
      if (!membership?.length) {
        const { body, status } = fail("FORBIDDEN", "Вы не состоите в указанной учебной группе", 403, rid);
        return c.json(body, status as 403);
      }
    }
    const { data: test, error: testError } = await db.from("tests").select("id").eq("id", testId).eq("is_published", true).is("archived_at", null).maybeSingle();
    if (testError) throw testError;
    if (!test) {
      const { body, status } = fail("NOT_FOUND", "Тест не найден", 404, rid);
      return c.json(body, status as 404);
    }
    const { data: links, error: linksError } = await db.from("test_questions").select("question_id,questions!inner(id,is_published,archived_at)").eq("test_id", testId).eq("questions.is_published", true).is("questions.archived_at", null);
    if (linksError) throw linksError;
    const questionIds = [...new Set((links || []).map((row: any) => String(row.question_id)).filter(Boolean))];
    if (!questionIds.length) return c.json(ok({ total: 0, answered: 0, correct: 0, remaining: 0, completed: true }, rid));
    const { data: results, error: resultsError } = await db.from("test_preparation_results")
      .select("question_id,is_correct,answered_at").eq("test_id", testId).eq("user_id", user.id)
      .in("question_id", questionIds).not("answered_at", "is", null).order("answered_at", { ascending: false }).limit(5000);
    if (resultsError) throw resultsError;
    const latest = new Map<string, any>();
    for (const result of results || []) if (!latest.has(String(result.question_id))) latest.set(String(result.question_id), result);
    const answered = latest.size;
    const total = questionIds.length;
    const correct = [...latest.values()].filter((result: any) => result.is_correct === true).length;
    // У-767: «только мои ошибки» — отдаём id вопросов, где последний ответ
    // неверный. Считаем на сервере: клиент не должен сам решать, что считать
    // ошибкой (перепроверки и повторные ответы обновляют вердикт).
    const wrongIds = [...latest.entries()]
      .filter(([, result]) => result.is_correct === false)
      .map(([questionId]) => questionId);
    return c.json(ok({
      total,
      answered,
      correct,
      wrong: wrongIds.length,
      wrong_ids: wrongIds,
      remaining: Math.max(0, total - answered),
      completed: answered >= total,
    }, rid));
  } catch (error) {
    console.error("[tests:bank-progress]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Прогресс банка временно недоступен", 503, rid);
    return c.json(body, status as 503);
  }
});

tests.get("/assignments", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase"), user = c.get("user");
  try {
    const { data: memberships, error: membersError } = await db
      .from("group_memberships")
      .select("group_id")
      .eq("user_id", user.id).eq("is_active", true).limit(50);
    if (membersError) throw membersError;
    const groupIds = [...new Set((memberships || []).map((row: any) => String(row.group_id)).filter(Boolean))];
    // or-фильтр с embedded test_assignment_students валил запрос с PGRST100/PGRST201
    // (неоднозначные FK test_assignments→users). Разбираем на два простых запроса
    // и сливаем в JS — образец scopedSubmissions в routes/teacher/_shared.ts.
    const select = "id,test_id,group_id,due_at,time_limit_sec,max_attempts,question_count,instructions,created_at,tests!inner(id,title,is_published,archived_at,subject_id,subjects(name))";
    const baseFilters = (q: any) => q.eq("tests.is_published", true).is("tests.archived_at", null).order("created_at", { ascending: false }).limit(50);
    // Персональные назначения: сначала ID из связи, потом сами назначения
    // (embedded-фильтр test_assignment_students.student_id без select падал PGRST108).
    const { data: personalLinks, error: personalError } = await db
      .from("test_assignment_students").select("assignment_id").eq("student_id", user.id).limit(100);
    if (personalError) throw personalError;
    const personalIds = [...new Set((personalLinks || []).map((row: any) => String(row.assignment_id)).filter((v) => /^[0-9a-f-]{36}$/i.test(v)))];
    const queries: Array<PromiseLike<{ data: any[] | null; error: any }>> = [];
    if (personalIds.length) {
      queries.push(baseFilters(db.from("test_assignments").select(select)).in("id", personalIds as string[]));
    }
    if (groupIds.length) {
      queries.push(baseFilters(db.from("test_assignments").select(select)).in("group_id", groupIds as string[]));
    }
    const responses = await Promise.all(queries);
    const byId = new Map<string, any>();
    for (const response of responses) {
      if (response.error) throw response.error;
      for (const row of response.data || []) {
        const key = String(row.id);
        if (key && !byId.has(key)) byId.set(key, row);
      }
    }
    const data = [...byId.values()];
    // Живой счёт вопросов: колонка test_assignments.question_count не
    // пересчитывается при правке состава теста (замер 25.12.2026 по прод-БД:
    // у единственного назначения question_count = null при 27 живых связях —
    // студент видел пустое число). Считаем связи test_questions с вопросами,
    // которые реально попадают в прохождение: is_published = true и
    // archived_at is null — тот же приём, что в routes/teacher/tests.ts.
    // Чанки по 20 тестов и страницы по 1000 строк: PostgREST отдаёт не больше
    // 1000 строк за запрос, иначе хвост связей молча теряется.
    // Ошибка счётчика не должна ронять список назначений: тогда тихо отдаём
    // значение колонки.
    const liveCounts = new Map<string, number>();
    try {
      const countTestIds = [...new Set((data || []).map((row: any) => String(row.test_id || "")).filter(Boolean))];
      const COUNT_CHUNK = 20;
      for (let i = 0; i < countTestIds.length; i += COUNT_CHUNK) {
        const chunk = countTestIds.slice(i, i + COUNT_CHUNK);
        let from = 0;
        for (;;) {
          const { data: links, error: linksError } = await db.from("test_questions")
            .select("test_id,questions!inner(id,is_published,archived_at)")
            .in("test_id", chunk)
            .eq("questions.is_published", true)
            .is("questions.archived_at", null)
            .range(from, from + 999);
          if (linksError) throw linksError;
          for (const link of (links || []) as any[]) {
            const key = String(link?.test_id || "");
            if (key) liveCounts.set(key, (liveCounts.get(key) || 0) + 1);
          }
          if (!links || links.length < 1000) break;
          from += 1000;
        }
      }
    } catch (countError) {
      console.error("[tests:assignments:question-count]", countError);
      liveCounts.clear();
    }
    // Имена преподавателей вторым запросом: embed users неоднозначен
    // (created_by + вторая FK) и валил весь список с PGRST201.
    const teacherIds = [...new Set((data || []).map((row: any) => String(row.tests?.created_by || (Array.isArray(row.tests) ? row.tests[0]?.created_by : null) || "")).filter(Boolean))];
    const { data: teachers } = teacherIds.length
      ? await db.from("users").select("id,full_name,display_name").in("id", teacherIds).limit(200)
      : { data: [] };
    const teacherNames = new Map((teachers || []).map((t: any) => [String(t.id), String(t.display_name || t.full_name || "Преподаватель")]));
    const items = (data || []).map((row: any) => {
      const test = Array.isArray(row.tests) ? row.tests[0] : row.tests;
      const liveCount = liveCounts.get(String(row.test_id || "")) || 0;
      return {
        id: row.id,
        test_id: row.test_id,
        title: test?.title || null,
        subject_id: test?.subject_id || null,
        subject_name: (test?.subjects ? (Array.isArray(test.subjects) ? test.subjects[0]?.name : test.subjects.name) : null) || null,
        due_at: row.due_at,
        time_limit_sec: row.time_limit_sec,
        max_attempts: row.max_attempts,
        // Живой счёт авторитетнее колонки; если связей нет или счётчик упал —
        // значение колонки как есть (null остаётся null, а не превращается в 0).
        question_count: liveCount > 0 ? liveCount : (row.question_count ?? null),
        instructions: row.instructions,
        teacher_name: teacherNames.get(String(test?.created_by || "")) || null,
        created_at: row.created_at,
      };
    });
    return c.json(ok({ items }, rid));
  } catch (assignmentsError) {
    console.error("[tests:assignments]", assignmentsError);
    const { body, status } = fail("DB_UNAVAILABLE", "Назначения временно недоступны", 503, rid);
    return c.json(body, status as 503);
  }
});
}
