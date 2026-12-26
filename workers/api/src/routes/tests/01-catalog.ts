import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { createServiceClient } from "../../lib/supabase";
import { getRedis } from "../../lib/redis";
import { visibleTestIds } from "./assignment-gate";
import { paginate, parsePage } from "../../lib/pagination";
import { UUID, invalid, accessibleSubjectIds, normalizeChemistryItem } from "./shared";
import { loadTestsCatalogCached } from "./catalog-snapshot";
import { findDuplicateTests } from "./catalog-dedupe";

import type { TestsRouter } from "./types";

/** Страница ответа GET /tests по умолчанию и потолок limit. */
const CATALOG_PAGE_SIZE = 200;
const CATALOG_MAX_LIMIT = 500;
const CHEMISTRY_DOC_LIMIT = 100; // документов химии за запрос (было 20)

export function registerCatalogRoutes(tests: TestsRouter) {

tests.get("/", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase"), user = c.get("user");
  let subjectId = c.req.query("subject_id") || "";
  const subjectSlug = String(c.req.query("subject_slug") || "").trim().toLowerCase();
  const rawCourse = c.req.query("course");
  const rawSemester = c.req.query("semester");
  const course = rawCourse ? Number(rawCourse) : 0;
  const semester = rawSemester ? Number(rawSemester) : 0;
  if (subjectId && !UUID.test(subjectId)) return invalid(c, rid, "Некорректный ID предмета");
  if ((rawCourse && (!Number.isInteger(course) || course < 1 || course > 8)) ||
      (rawSemester && (!Number.isInteger(semester) || semester < 1 || semester > 16))) {
    return invalid(c, rid, "Некорректный курс или семестр");
  }
  try {
    // subject_id из query (уже проверен UUID выше) приоритетнее slug: нерезолвленный
    // slug не должен превращать запрос с готовым id в пустой каталог.
    if (subjectSlug && !subjectId) {
      // Пустая строка того же слага раньше прятала наполненную: студент 2-го
      // семестра видел «Иностранный язык» без тестов, хотя 47 вопросов лежат в
      // строке 1-го семестра. Поэтому семестр НЕ фильтруем в запросе — он только
      // влияет на порядок строк, а пустые дубли вычищены в данных (одна активная
      // строка на slug). Курс фильтруем: он и правда разделяет предметы.
      let subjectQuery = db.from("subjects").select("id").eq("slug", subjectSlug).eq("is_active", true);
      if (course > 0) subjectQuery = subjectQuery.eq("course_number", course);
      const { data: subjects, error: subjectError } = await subjectQuery
        .order("course_number", { ascending: true }).order("semester", { ascending: true }).limit(1);
      if (subjectError) {
        const { body, status } = fail("DB_UNAVAILABLE", "Предметы тестов недоступны", 503, rid);
        return c.json(body, status as 503);
      }
      // An unresolved subject slug must never turn a scoped query into an all-tests query.
      // Форма этого ответа закреплена контрактным тестом (supabase-contract.test.js).
      if (!subjects?.[0]?.id) return c.json(ok({ items: [] }, rid));
      subjectId = String(subjects[0].id);
    }
    // Снапшот каталога не зависит от пользователя и содержит только
    // опубликованные неархивные строки (фильтры — в catalog-snapshot.ts).
    // Читаем его сервис-клиентом, когда он настроен: RLS-политика на
    // test_questions — EXISTS по tests на каждую связь, и на 14 тыс. связей
    // это лишние секунды. Доступ к предметам и назначениям ниже по-прежнему
    // проверяется пользовательским клиентом.
    const readDb = createServiceClient(c.env) ?? db;
    const snapshotStarted = Date.now();
    const store = getRedis(c.env);
    let waitUntil: ((task: Promise<unknown>) => void) | undefined;
    try {
      const ctx: any = (c as any).executionCtx;
      if (ctx && typeof ctx.waitUntil === "function") waitUntil = (task) => ctx.waitUntil(task);
    } catch { /* тестовое окружение без ExecutionContext */ }
    const catalog = await loadTestsCatalogCached(readDb, subjectId, { store, waitUntil });
    const snapshotMs = Date.now() - snapshotStarted;
    const scopedIds = catalog.tests.map((item: any) => String(item.subject_id || "")).filter(Boolean);
    const allowedSubjectIds = await accessibleSubjectIds(db, user.id, scopedIds);
    const subjectItems = catalog.tests.filter((item: any) => !item.subject_id || allowedSubjectIds.has(String(item.subject_id)));
    // Ф9-13: тест, выданный другой группе, в каталоге не появляется — иначе
    // студент видел карточку, а на открытии получал 403.
    const visibleTests = await visibleTestIds(db, user.id, subjectItems.map((item: any) => String(item.id)));
    const items = subjectItems.filter((item: any) => visibleTests.has(String(item.id)));
    const counts = catalog.counts;
    const questionSets = catalog.questionSets;
    // Дубли банков: копией считается тест, на ≥90% состоящий из вопросов
    // более крупного (см. catalog-dedupe.ts).
    const duplicateOf = findDuplicateTests(items, questionSets);
    // Пагинация необязательная: без limit/offset отдаётся та же первая страница,
    // но теперь рядом с `items` всегда есть `total`/`has_more` — клиент видит,
    // что каталог длиннее страницы, вместо молчаливой обрезки.
    const page = parsePage(new URL(c.req.url).searchParams, { defaultLimit: CATALOG_PAGE_SIZE, maxLimit: CATALOG_MAX_LIMIT });
    const slice = paginate(items as any[], page);
    c.header("x-mbh-catalog-source", catalog.source);
    c.header("x-mbh-catalog-ms", String(snapshotMs));
    return c.json(ok({
      // B-203: явная проекция вместо `...item`. Вложенные `subjects`/`topics`
      // нужны были только для сборки ответа (название, slug, курс, семестр) и
      // занимали ~18% тела: они дублировали `subject_name`/`subject_slug`/
      // `course_number`/`semester`, а `knowledge_level` из `topics` клиент
      // берёт из детальной карточки предмета, не из каталога тестов.
      items: slice.items.map((item: any) => {
        const subject = Array.isArray(item.subjects) ? item.subjects[0] : item.subjects;
        return {
          id: item.id,
          title: item.title,
          subject_id: item.subject_id ?? null,
          module_id: item.module_id ?? null,
          topic_id: item.topic_id ?? null,
          time_limit_sec: item.time_limit_sec ?? null,
          max_attempts: item.max_attempts ?? null,
          is_published: item.is_published,
          created_at: item.created_at,
          source_key: item.source_key ?? null,
          order_index: item.order_index ?? null,
          subject_name: subject?.name || "",
          subject_slug: subjectSlug || subject?.slug || null,
          course_number: course || subject?.course_number || null,
          semester: semester || subject?.semester || null,
          duration_sec: item.time_limit_sec,
          questions_count: counts.get(String(item.id)) || 0,
          duplicate_of: duplicateOf.get(String(item.id)) || null,
        };
      }),
      total: slice.page.total,
      has_more: slice.page.has_more,
      limit: slice.page.limit,
      offset: slice.page.offset,
      pagination: slice.page,
      // true — значит сработал предохранитель чтения тестов, каталог неполный.
      truncated: catalog.truncated,
    }, rid));
  } catch (catalogError) {
    console.error("[tests:catalog]", catalogError);
    const { body, status } = fail("DB_UNAVAILABLE", "Тесты недоступны", 503, rid);
    return c.json(body, status as 503);
  }
});

tests.get("/curriculum-map", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase");
  try {
    const { data, error } = await db.from("test_curriculum_map").select("*").limit(500);
    if (error) throw error;
    return c.json(ok({ items: data || [] }, rid));
  } catch {
    const { body, status } = fail("DB_UNAVAILABLE", "Карта учебного плана временно недоступна", 503, rid);
    return c.json(body, status as 503);
  }
});

tests.get("/chemistry-master", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase");
  const query = (c.req.query("q") || "").trim().toLowerCase().slice(0, 160);
  const kind = c.req.query("kind") || "";
  const formula = c.req.query("formula") || "";
  const page = Math.max(1, Number(c.req.query("page")) || 1);
  const limit = Math.min(50, Math.max(1, Number(c.req.query("limit")) || 12));
  if (kind && kind !== "test_question" && kind !== "open_task") {
    return invalid(c, rid, "Неизвестный тип задания");
  }
  try {
    // Раньше здесь стоял `.limit(20)`: всё, что старше 20-го документа, не
    // попадало в выдачу ни на одной странице, а `pagination.total` при этом
    // выглядел правдоподобно. Теперь документов читается до
    // CHEMISTRY_DOC_LIMIT, а `documents.total`/`truncated` честно говорят,
    // сколько их всего и попали ли все в выборку.
    const { data, count, error } = await db
      .from("chemistry_master_documents")
      .select("id,subject_slug,title,version,content,item_count,updated_at", { count: "exact" })
      .order("updated_at", { ascending: false })
      .limit(CHEMISTRY_DOC_LIMIT);
    if (error) throw error;

    const documents = data || [];
    const items: Record<string, unknown>[] = [];
    for (const doc of documents) {
      const content = Array.isArray((doc as any).content) ? (doc as any).content : [];
      for (const raw of content) items.push(normalizeChemistryItem(raw, doc));
    }
    const filtered = items.filter((item) => {
      if (kind && item.kind !== kind) return false;
      if (formula === "true" && !item.formula_preserved) return false;
      if (formula === "false" && item.formula_preserved) return false;
      if (query) {
        const haystack = `${item.question || ""} ${item.topic || ""}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
    const pages = Math.max(1, Math.ceil(filtered.length / limit));
    const safePage = Math.min(page, pages);
    const slice = filtered.slice((safePage - 1) * limit, safePage * limit);
    // pagination.total считает задания только в загруженных документах;
    // полное число документов — в documents.total, признак обрезки — documents.truncated.
    const documentTotal = typeof count === "number" ? count : documents.length;
    return c.json(ok({
      items: slice,
      pagination: { total: filtered.length, page: safePage, pages, limit, has_more: safePage < pages },
      documents: { loaded: documents.length, total: documentTotal, truncated: documentTotal > documents.length },
    }, rid));
  } catch {
    const { body, status } = fail("DB_UNAVAILABLE", "Каталог заданий по химии временно недоступен", 503, rid);
    return c.json(body, status as 503);
  }
});

tests.get("/chemistry-random", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase");
  const subjectSlug = (c.req.query("subject_slug") || "").trim().toLowerCase();
  const kind = c.req.query("kind") || "";
  const exclude = new Set(
    (c.req.query("exclude") || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
      .slice(0, 20),
  );
  if (kind && kind !== "test_question" && kind !== "open_task") {
    return invalid(c, rid, "Неизвестный тип задания");
  }
  try {
    // Тот же дефект, что и в chemistry-master: `.limit(20)` резал корпус ещё и
    // до фильтра по предмету. Если последние 20 документов относились к другому
    // предмету, выдача была EMPTY/ALL_SEEN. Теперь subject_slug фильтруется в
    // SQL, документов читается до CHEMISTRY_DOC_LIMIT, а неполнота видна в
    // `documents` и `has_more`.
    let documentsQuery = db
      .from("chemistry_master_documents")
      .select("id,subject_slug,title,version,content,item_count,updated_at", { count: "exact" })
      .order("updated_at", { ascending: false })
      .limit(CHEMISTRY_DOC_LIMIT);
    if (subjectSlug) documentsQuery = documentsQuery.eq("subject_slug", subjectSlug);
    const { data, count, error } = await documentsQuery;
    if (error) throw error;

    const documents = data || [];
    const items: Record<string, any>[] = [];
    for (const doc of documents) {
      if (subjectSlug && String((doc as any).subject_slug || "").toLowerCase() !== subjectSlug) continue;
      const content = Array.isArray((doc as any).content) ? (doc as any).content : [];
      for (const raw of content) {
        const item = normalizeChemistryItem(raw, doc) as Record<string, any>;
        if (!item?.question || !item?.answer) continue;
        if (kind && item.kind !== kind) continue;
        if (exclude.has(String(item.item_id || ""))) continue;
        items.push(item);
      }
    }
    const documentTotal = typeof count === "number" ? count : documents.length;
    const documentsMeta = { loaded: documents.length, total: documentTotal, truncated: documentTotal > documents.length };
    if (!items.length) {
      return c.json(ok({ item: null, reason: exclude.size ? "ALL_SEEN" : "EMPTY", documents: documentsMeta }, rid));
    }
    const item = items[Math.floor(Math.random() * items.length)];
    // pool — заданий в загруженных документах; has_more — в корпусе есть
    // документы сверх выборки, поэтому «случайное» не по всему каталогу.
    return c.json(ok({ item, pool: items.length, documents: documentsMeta, has_more: documentsMeta.truncated }, rid));
  } catch {
    const { body, status } = fail("DB_UNAVAILABLE", "Задания по химии временно недоступны", 503, rid);
    return c.json(body, status as 503);
  }
});
}
