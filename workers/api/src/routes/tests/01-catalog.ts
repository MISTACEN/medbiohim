import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { paginate, parsePage } from "../../lib/pagination";
import { UUID, invalid, accessibleSubjectIds, testQuestionFingerprint, normalizeChemistryItem } from "./shared";

import type { TestsRouter } from "./types";

/** Размеры страниц при чтении Supabase: PostgREST отдаёт не больше max-rows
 *  (обычно 1000) строк за запрос, поэтому таблицы читаются диапазонами. */
const CATALOG_PAGE_SIZE = 200;   // страница ответа GET /tests по умолчанию
const CATALOG_MAX_LIMIT = 500;   // потолок limit, чтобы один запрос не тянул всё
const TESTS_READ_PAGE = 500;     // строк tests за один поход в БД
const MAX_CATALOG_TESTS = 10_000; // предохранитель; срабатывание видно в `truncated`
const LINK_READ_PAGE = 900;      // связей test_questions за поход
const QUESTION_READ_PAGE = 1000; // вопросов темы/модуля за поход
/* Фильтр `.in(...)` уходит в query string, а не в тело запроса: 120 UUID —
 * это ~4,5 КБ URL. Без пачек каталог на 1000+ тестов упирался бы в лимит
 * длины URL (PostgREST/Cloudflare отвечают 414) — то есть «сняли потолок 200»
 * обменяли бы на отказ на больших предметах. */
const LINK_ID_CHUNK = 120;
const QUESTION_ID_CHUNK = 120;
/* Одновременных страниц: воркер не должен открывать десятки соединений к
 * PostgREST сразу (10 000 связей — это 12 страниц). */
const LINK_PAGE_PARALLEL = 4;
const CHEMISTRY_DOC_LIMIT = 100; // документов химии за запрос (было 20)

type CatalogSnapshot = {
  tests: any[];
  counts: Map<string, number>;
  questionSets: Map<string, Set<string>>;
  /** Сработал предохранитель MAX_CATALOG_TESTS — ответ честно помечается. */
  truncated: boolean;
};

/**
 * Читает каталог тестов целиком (тесты + счётчики вопросов + наборы вопросов
 * для поиска дублей).
 *
 * Раньше здесь стояли `.limit(200)` и `.limit(20000)`: и то, и другое резало
 * данные молча. Счётчики вопросов по теме/модулю по-прежнему считаются в
 * памяти, но страницами и без потолка; SQL-агрегат (`count(*) group by`) —
 * отдельная задача с миграцией.
 */
async function loadTestsCatalog(db: any, subjectId: string): Promise<CatalogSnapshot> {
  const tests: any[] = [];
  let truncated = false;
  for (let from = 0; ; from += TESTS_READ_PAGE) {
    if (from >= MAX_CATALOG_TESTS) { truncated = true; break; }
    let query = db.from("tests")
      .select("id,title,subject_id,module_id,topic_id,time_limit_sec,max_attempts,is_published,created_at,source_key,order_index,subjects(name,slug,course_number,semester),topics(knowledge_level)")
      .eq("is_published", true).is("archived_at", null)
      // order_index/created_at не уникальны: третичная сортировка по id делает
      // страницы детерминированными, иначе range-пагинация повторяет строки.
      .order("order_index", { ascending: true })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + TESTS_READ_PAGE - 1);
    if (subjectId) query = query.eq("subject_id", subjectId);
    const { data, error } = await query;
    if (error) throw error;
    const rows = (data || []) as any[];
    tests.push(...rows);
    if (rows.length < TESTS_READ_PAGE) break;
  }

  const counts = new Map<string, number>();
  // Состав каждого теста нужен, чтобы скрыть в меню полные дубли банков:
  // после импорта один и тот же набор публиковался под 2–3 названиями.
  const questionSets = new Map<string, Set<string>>();
  const ids = tests.map((item: any) => String(item.id || "")).filter(Boolean);
  if (ids.length) {
    // PostgREST отдаёт не больше max-rows (обычно 1000) строк за запрос, а связей
    // у предмета тысячи: без постраничного чтения последние банки выглядели как
    // «0 вопросов». Число строк считается head-запросом, страницы читаются
    // параллельно (LINK_PAGE_PARALLEL), а id — пачками (LINK_ID_CHUNK), иначе
    // `.in` с тысячами UUID не влезает в URL.
    const pageQuery = (chunkIds: string[], from: number) => db.from("test_questions")
      .select("test_id,question_id,questions!inner(id,text,answer,options,is_published,archived_at)")
      .in("test_id", chunkIds)
      .eq("questions.is_published", true)
      .is("questions.archived_at", null)
      .order("test_id", { ascending: true })
      .order("question_id", { ascending: true })
      .range(from, from + LINK_READ_PAGE - 1);
    const consume = (links: any[] | null) => {
      for (const link of links || []) {
        const tid = String(link.test_id);
        counts.set(tid, (counts.get(tid) || 0) + 1);
        let set = questionSets.get(tid);
        if (!set) { set = new Set<string>(); questionSets.set(tid, set); }
        const question = Array.isArray((link as any).questions) ? (link as any).questions[0] : (link as any).questions;
        set.add(testQuestionFingerprint(question, String((link as any).question_id)));
      }
    };
    const readLinkChunk = async (chunkIds: string[]) => {
      const { count: totalLinks, error: countError } = await db.from("test_questions")
        .select("test_id,questions!inner(id)", { count: "exact", head: true })
        .in("test_id", chunkIds)
        .eq("questions.is_published", true)
        .is("questions.archived_at", null);
      if (!countError && typeof totalLinks === "number") {
        const pageCount = Math.ceil(totalLinks / LINK_READ_PAGE);
        for (let start = 0; start < pageCount; start += LINK_PAGE_PARALLEL) {
          const pages = await Promise.all(Array.from(
            { length: Math.min(LINK_PAGE_PARALLEL, pageCount - start) },
            (_, index) => pageQuery(chunkIds, (start + index) * LINK_READ_PAGE),
          ));
          const failed = pages.find((page) => page.error);
          if (failed) throw failed.error;
          for (const page of pages) consume(page.data as any[] | null);
        }
        return;
      }
      // head-счёт не удался — прежний последовательный путь.
      for (let from = 0; ; from += LINK_READ_PAGE) {
        const { data: links, error: linkError } = await pageQuery(chunkIds, from);
        if (linkError) throw linkError;
        consume(links as any[] | null);
        if (!links || links.length < LINK_READ_PAGE) break;
      }
    };
    for (let offset = 0; offset < ids.length; offset += LINK_ID_CHUNK) {
      await readLinkChunk(ids.slice(offset, offset + LINK_ID_CHUNK));
    }
  }
  // Банки из методичек созданы без test_questions, но у них есть тема/раздел.
  // Считаем вопросы по теме теста, иначе такой банк выглядит пустым («0 вопросов»).
  const emptyScoped = tests.filter((item: any) => !(counts.get(String(item.id)) || 0) && (item.topic_id || item.module_id));
  if (emptyScoped.length) {
    const topicIds = [...new Set(emptyScoped.map((item: any) => String(item.topic_id || "")).filter((v: string) => UUID.test(v)))];
    const moduleIds = [...new Set(emptyScoped.map((item: any) => String(item.module_id || "")).filter((v: string) => UUID.test(v)))];
    const topicCounts = new Map<string, number>();
    const moduleCounts = new Map<string, number>();
    // Прежний `.limit(20000)` молча отбрасывал остаток, и questions_count у
    // банков становился меньше реального. Читаем страницами, без потолка, по
    // одному ключу за запрос и пачками id — так URL не переполняется.
    const countByScope = async (
      column: "topic_id" | "module_id",
      values: string[],
      target: Map<string, number>,
    ) => {
      for (let offset = 0; offset < values.length; offset += QUESTION_ID_CHUNK) {
        const slice = values.slice(offset, offset + QUESTION_ID_CHUNK);
        const filter = column + ".in.(" + slice.join(",") + ")";
        for (let from = 0; ; from += QUESTION_READ_PAGE) {
          const { data: scopedQuestions, error: scopedError } = await db.from("questions")
            .select(column)
            .eq("is_published", true).is("archived_at", null)
            .or(filter)
            .order("id", { ascending: true })
            .range(from, from + QUESTION_READ_PAGE - 1);
          // Счётчик необязателен: при ошибке карточка покажет 0, как и раньше.
          if (scopedError) break;
          for (const row of scopedQuestions || []) {
            const key = String((row as any)[column] || "");
            if (key) target.set(key, (target.get(key) || 0) + 1);
          }
          if (!scopedQuestions || scopedQuestions.length < QUESTION_READ_PAGE) break;
        }
      }
    };
    await countByScope("topic_id", topicIds, topicCounts);
    await countByScope("module_id", moduleIds, moduleCounts);
    for (const item of emptyScoped as any[]) {
      const fallback = topicCounts.get(String(item.topic_id || "")) || moduleCounts.get(String(item.module_id || "")) || 0;
      if (fallback) counts.set(String(item.id), fallback);
    }
  }

  return { tests, counts, questionSets, truncated };
}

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
    if (subjectSlug) {
      let subjectQuery = db.from("subjects").select("id").eq("slug", subjectSlug).eq("is_active", true);
      if (course > 0) subjectQuery = subjectQuery.eq("course_number", course);
      if (semester > 0) subjectQuery = subjectQuery.eq("semester", semester);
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
    const catalog = await loadTestsCatalog(db, subjectId);
    const scopedIds = catalog.tests.map((item: any) => String(item.subject_id || "")).filter(Boolean);
    const allowedSubjectIds = await accessibleSubjectIds(db, user.id, scopedIds);
    const items = catalog.tests.filter((item: any) => !item.subject_id || allowedSubjectIds.has(String(item.subject_id)));
    const counts = catalog.counts;
    const questionSets = catalog.questionSets;
    // Дубли: тест, который на ≥90% состоит из вопросов более крупного теста,
    // считается его копией и не показывается отдельной карточкой.
    const duplicateOf = new Map<string, string>();
    const kept: { id: string; set: Set<string> }[] = [];
    const sourceKeyById = new Map(items.map((item: any) => [String(item.id), String(item.source_key || "")]));
    const bySize = items
      .map((item: any) => String(item.id))
      // Подразделы — намеренные срезы полного теста, это не дубли.
      .filter((id: string) => !(sourceKeyById.get(id) || "").startsWith("phys_sub:"))
      .filter((id: string) => (questionSets.get(id)?.size || 0) > 0)
      .sort((a: string, b: string) => {
        const bySize = questionSets.get(b)!.size - questionSets.get(a)!.size;
        if (bySize !== 0) return bySize;
        // При равном составе оставляем канонический «Полный тест» с подразделами.
        const rank = (id: string) => ((sourceKeyById.get(id) || "").startsWith("phys_full:") ? 0 : 1);
        return rank(a) - rank(b);
      });
    for (const id of bySize) {
      const set = questionSets.get(id)!;
      // Копия — тот же набор под другим названием: ≥90% вопросов входят в
      // другой банк, и он больше лишь на 30%. Более крупные сборники (мега-микс,
      // «все закрытые тесты») и тематические срезы дублями НЕ считаются.
      const container = kept.find((k) => {
        if (k.set.size > set.size * 1.3) return false;
        let inter = 0;
        for (const q of set) if (k.set.has(q)) inter++;
        return inter / set.size >= 0.9;
      });
      if (container) duplicateOf.set(id, container.id);
      else kept.push({ id, set });
    }
    // Пагинация необязательная: без limit/offset отдаётся та же первая страница,
    // но теперь рядом с `items` всегда есть `total`/`has_more` — клиент видит,
    // что каталог длиннее страницы, вместо молчаливой обрезки.
    const page = parsePage(new URL(c.req.url).searchParams, { defaultLimit: CATALOG_PAGE_SIZE, maxLimit: CATALOG_MAX_LIMIT });
    const slice = paginate(items as any[], page);
    return c.json(ok({
      items: slice.items.map((item: any) => {
        const subject = Array.isArray(item.subjects) ? item.subjects[0] : item.subjects;
        return {
          ...item,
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
