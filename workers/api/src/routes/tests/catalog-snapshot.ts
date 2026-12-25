/**
 * Чтение каталога тестов и его TTL-кэш (вынесено из `01-catalog.ts`, чтобы файл
 * маршрутов оставался ≤ 400 строк).
 *
 * Здесь самое дорогое чтение: вся таблица `tests` предмета плюс все связи
 * `test_questions` (нужны `questions_count` и поиск дублей банков). Результат
 * не зависит от пользователя — в снапшот попадают только опубликованные
 * неархивные строки, а проверка доступа к предметам остаётся в маршруте.
 */
import { createTtlCache } from "../../lib/ttl-cache";
import { UUID, testQuestionFingerprint } from "./shared";

/** Размеры страниц при чтении Supabase: PostgREST отдаёт не больше max-rows
 *  (обычно 1000) строк за запрос, поэтому таблицы читаются диапазонами. */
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

export type CatalogSnapshot = {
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
  // Есть ли у теста связи в test_questions ВООБЩЕ (включая черновые/архивные
  // вопросы). Фолбэк по теме/модулю ниже — только для банков из методичек, у
  // которых связей нет вовсе: иначе тест, у которого все связи черновые, получал
  // бы число вопросов темы вместо честного 0, хотя `GET /tests/:id` отдаст [].
  const testsWithAnyLinks = new Set<string>();
  if (ids.length) {
    let anyLinksFailed = false;
    for (let offset = 0; offset < ids.length && !anyLinksFailed; offset += LINK_ID_CHUNK) {
      const chunkIds = ids.slice(offset, offset + LINK_ID_CHUNK);
      for (let from = 0; ; from += LINK_READ_PAGE) {
        const { data: anyLinks, error: anyLinksError } = await db.from("test_questions")
          .select("test_id")
          .in("test_id", chunkIds)
          .order("test_id", { ascending: true })
          .range(from, from + LINK_READ_PAGE - 1);
        if (anyLinksError) { anyLinksFailed = true; break; }
        const rows = (anyLinks || []) as any[];
        for (const link of rows) testsWithAnyLinks.add(String(link.test_id));
        if (rows.length < LINK_READ_PAGE) break;
      }
    }
    // Ошибка не должна ронять каталог и не должна менять поведение: как раньше,
    // фолбэк по теме/модулю остаётся доступным.
    if (anyLinksFailed) testsWithAnyLinks.clear();
  }
  // Банки из методичек созданы без test_questions, но у них есть тема/раздел.
  // Считаем вопросы по теме теста, иначе такой банк выглядит пустым («0 вопросов»).
  const emptyScoped = tests.filter((item: any) => !(counts.get(String(item.id)) || 0)
    && (item.topic_id || item.module_id)
    && !testsWithAnyLinks.has(String(item.id)));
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

/**
 * Каталог предмета живёт в кэше 60 с: это тот же порядок, что TTL клиентского
 * `apiCached`, а сам каталог меняется только импортом и публикацией тестов.
 */
const catalogCache = createTtlCache<CatalogSnapshot>({ ttlMs: 60_000, limit: 32 });

export async function loadTestsCatalogCached(db: any, subjectId: string): Promise<CatalogSnapshot> {
  return catalogCache.get(subjectId || "*", () => loadTestsCatalog(db, subjectId));
}

/**
 * Сброс кэша каталога. Нужен тестам: один процесс поднимает несколько
 * приложений с разными фейковыми БД, а кэш живёт на уровне модуля (в воркере —
 * на уровень изолята).
 */
export function resetTestsCatalogCache(): void {
  catalogCache.invalidate();
}
