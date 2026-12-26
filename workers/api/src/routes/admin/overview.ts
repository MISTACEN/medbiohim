import { requireAuth } from "../../middleware/auth";
import { ok, requestId } from "../../lib/response";
import { createServiceClient } from "../../lib/supabase";
import { STRICT_ADMINS, error, gate, type AdminApp } from "./shared";

/**
 * Сводка консоли, проверка целостности контента и редирект /admin → /admin/overview.
 */
export function registerOverview(admin: AdminApp) {
  admin.get("/", requireAuth, async (c) => {
    const url = new URL(c.req.url);
    url.pathname = url.pathname.replace(/\/?$/, "") + "/overview";
    return admin.fetch(new Request(url.toString(), c.req.raw), c.env);
  });

  admin.get("/overview", requireAuth, async (c) => {
    const rid = requestId(), db = c.get("supabase");
    // Сводка Admin-консоли — только администратор: преподаватель и модератор
    // работают в своих пространствах и не видят платформенные счётчики.
    if (!await gate(c, STRICT_ADMINS)) return;
    try {
      const [groups, subjects, tests, questions, scheduleEntries, site, announcements] = await Promise.all([
        db.from("groups").select("id", { count: "exact", head: true }).eq("is_active", true),
        db.from("subjects").select("id", { count: "exact", head: true }).eq("is_active", true),
        // Архивные и черновые тесты/вопросы в счётчики сводки не входят: плитки
        // «Тесты»/«Вопросы» — размер живого банка (pack-315, pack-339).
        db.from("tests").select("id", { count: "exact", head: true }).is("archived_at", null).eq("is_published", true),
        db.from("questions").select("id", { count: "exact", head: true }).is("archived_at", null).eq("is_published", true),
        db.from("schedule_entries").select("id", { count: "exact", head: true }),
        db.from("site_content").select("key,payload").eq("key", "site").maybeSingle(),
        db.from("site_content").select("payload").eq("key", "announcements").maybeSingle()
      ]);
      if (groups.error || subjects.error || tests.error || questions.error) return error(c, rid, 503, "DB_UNAVAILABLE", "Центр управления временно недоступен");
      // Ключи совпадают с подписями дашборда: раньше плитки «Объявления» и «Занятия»
      // молчали, потому что во внешнем интерфейсе не было под такие имена данных.
      const announcementPayload = announcements.data?.payload;
      const counts = {
        groups: groups.count || 0,
        subjects: subjects.count || 0,
        tests: tests.count || 0,
        questions: questions.count || 0,
        schedule: scheduleEntries.count || 0,
        announcements: Array.isArray(announcementPayload) ? announcementPayload.length : 0,
        atlas_submissions: 0,
      };
      // Очередь «Свои препараты → атлас» — best effort: у `user_preparations`
      // RLS по владельцу, поэтому счётчик читается service-ключом.
      const service = createServiceClient(c.env);
      const pendingSubmissions = service
        ? await service.from("user_preparations").select("id", { count: "exact", head: true }).eq("submission_status", "pending")
        : null;
      if (pendingSubmissions?.error) console.warn("[admin:overview:submissions]", pendingSubmissions.error.message);
      counts.atlas_submissions = pendingSubmissions?.count || 0;

      // Дополнительные счётчики — best effort: из-за них сводка не должна падать.
      const partial = Boolean(scheduleEntries.error || announcements.error || site.error || pendingSubmissions?.error);
      return c.json(ok({ site: site.data?.payload || {}, counts, source: "supabase", partial }, rid));
    } catch (dbError) { console.error("[admin]", dbError); return error(c, rid, 503, "DB_UNAVAILABLE", "Центр управления временно недоступен"); }
  });

/**
 * Читает таблицу целиком страницами по 1000.
 *
 * PostgREST отдаёт не больше 1000 строк за запрос, поэтому `limit(5000)` фактически
 * читал 1000 — проверка контента объявляла сиротами все связи за срезом (P-177).
 * `order` обязателен: без него `range()` может переставлять строки между страницами.
 */
async function readAll(
  db: any,
  table: string,
  columns: string,
  order: string,
  filter?: (query: any) => any,
) {
  const SIZE = 1000;
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += SIZE) {
    let query = db.from(table).select(columns).order(order, { ascending: true }).range(from, from + SIZE - 1);
    if (filter) query = filter(query);
    const { data, error } = await query;
    if (error) return { data: null as Record<string, unknown>[] | null, error };
    const page = (data || []) as Record<string, unknown>[];
    rows.push(...page);
    if (page.length < SIZE) break;
  }
  return { data: rows, error: null };
}

  admin.get("/content/validate", requireAuth, async (c) => {
    const rid = requestId();
    if (!await gate(c, STRICT_ADMINS)) return;
    // SEC-002: проверка читает эталон answer из exam_questions; после снятия
    // колоночных грантов у authenticated нужен service-клиент.
    const db = createServiceClient(c.env) ?? c.get("supabase");
    try {
      const [tests, questions, links, exam] = await Promise.all([
        readAll(db, "tests", "id,title,is_published,archived_at", "id"),
        readAll(db, "questions", "id,is_published,archived_at", "id"),
        readAll(db, "test_questions", "test_id,question_id", "question_id"),
        readAll(db, "exam_questions", "id,text,answer,subject_slug,type,is_published", "id", (q) => q.eq("is_published", true))
      ]);
      if (tests.error || questions.error || links.error || exam.error) return error(c, rid, 503, "VALIDATION_FAILED", "Не удалось проверить данные");
      const testIds = new Set((tests.data || []).map((x: any) => String(x.id)));
      const questionIds = new Set((questions.data || []).map((x: any) => String(x.id)));
      // pack-335: связь с черновиком (или архивом) не делает тест «с вопросами» —
      // counts[tid] считается только по живым вопросам, поэтому опубликованный
      // тест, у которого все вопросы черновые, попадает в published_test_without_questions.
      const liveQuestionIds = new Set(
        (questions.data || []).filter((x: any) => x.is_published === true && x.archived_at == null).map((x: any) => String(x.id)),
      );
      // pack-339: черновые живые вопросы (is_published === false, archived_at == null) —
      // отдельный счёт по тестам, чтобы validate показывал черновые связи в опубликованных.
      const draftQuestionIds = new Set(
        (questions.data || []).filter((x: any) => x.is_published === false && x.archived_at == null).map((x: any) => String(x.id)),
      );
      const counts: Record<string, number> = {};
      const draftCounts: Record<string, number> = {};
      const issues: any[] = [];
      for (const link of links.data || []) {
        const tid = String((link as any).test_id), qid = String((link as any).question_id);
        if (liveQuestionIds.has(qid)) counts[tid] = (counts[tid] || 0) + 1;
        if (draftQuestionIds.has(qid)) draftCounts[tid] = (draftCounts[tid] || 0) + 1;
        if (!testIds.has(tid)) issues.push({ type: "orphan_test_link", test_id: tid, question_id: qid });
        if (!questionIds.has(qid)) issues.push({ type: "orphan_question_link", test_id: tid, question_id: qid });
      }
      for (const test of tests.data || []) if ((test as any).is_published && !(test as any).archived_at && !(counts[String((test as any).id)] > 0)) issues.push({ type: "published_test_without_questions", id: (test as any).id, title: (test as any).title || "" });
      // pack-339: черновой вопрос в опубликованном живом тесте — одно замечание на тест,
      // draft_links = число связей с черновыми живыми вопросами. Архивные вопросы сюда не
      // идут (они и так невидимы), черновые/архивные тесты — тоже.
      for (const test of tests.data || []) {
        const t = test as any;
        if (!t.is_published || t.archived_at) continue;
        const draftLinks = draftCounts[String(t.id)] || 0;
        if (draftLinks > 0) issues.push({ type: "draft_question_in_published_test", test_id: t.id, title: t.title || "", draft_links: draftLinks });
      }
      // У-519b: список ["mc","mcq","case"] — это НЕ таксономия типов вопросов из канона
      // (workers/api/src/lib/legacy-ports/question-format.js): там "case" — открытый тип,
      // а "mc"/"mcq" — закрытые. Здесь проверяется только узкий исторический набор типов
      // exam_questions, у которых обязателен эталон; расширение до CLOSED_TYPES дало бы
      // ложные «без ответа» на чужих типах банка. Оставляем как есть.
      for (const question of exam.data || []) if (!String((question as any).answer || "").trim() && ["mc","mcq","case"].includes(String((question as any).type || ""))) issues.push({ type: "published_exam_question_without_answer", id: (question as any).id, subject_slug: (question as any).subject_slug || null });
      return c.json(ok({ ok: issues.length === 0, issues: issues.slice(0, 500), count: issues.length, checked: { tests: tests.data?.length || 0, questions: questions.data?.length || 0, test_questions: links.data?.length || 0, exam_questions: exam.data?.length || 0 } }, rid));
    } catch (dbError) { console.error("[admin]", dbError); return error(c, rid, 503, "VALIDATION_FAILED", "Не удалось проверить данные"); }
  });
}
