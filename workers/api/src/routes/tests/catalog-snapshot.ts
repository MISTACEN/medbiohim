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
import { cached, type CacheStore } from "../../lib/cache";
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
/** Для счётчиков и дублей достаточно текста, ответа и вариантов; флаги
 *  публикации отсекает SQL, в тело ответа их тащить незачем. */
const LINK_COLUMNS = "test_id,question_id,questions!inner(text,answer,options)";

export type CatalogSnapshot = {
  tests: any[];
  counts: Map<string, number>;
  questionSets: Map<string, Set<string>>;
  /** Сработал предохранитель MAX_CATALOG_TESTS — ответ честно помечается. */
  truncated: boolean;
  /** Откуда взят снимок: RPC-функция или постраничный запасной путь. */
  source: "rpc" | "pages";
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
async function loadTestsCatalogByPages(db: any, subjectId: string): Promise<CatalogSnapshot> {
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
    // Один проход по test_questions: и счётчики, и отпечатки вопросов. Раньше
    // был head-счёт на каждую пачку и ещё одно полное сканирование связей
    // («есть ли связи вообще»): на боевом каталоге (14 тыс. живых связей,
    // ~8 МБ текста вопросов) это давало ~40 запросов к PostgREST, и каталог
    // не укладывался в лимит времени Worker (503 DB_UNAVAILABLE за ~27 с).
    // Теперь число страниц берётся из `count` первой страницы, страницы идут
    // параллельно, а связи «вообще» ищутся только для тестов, у которых нет
    // ни одного живого вопроса (обычно таких нет вовсе).
    const fingerprints = new Map<string, string>();
    const consume = (links: any[] | null) => {
      for (const link of links || []) {
        const tid = String(link.test_id);
        counts.set(tid, (counts.get(tid) || 0) + 1);
        let set = questionSets.get(tid);
        if (!set) { set = new Set<string>(); questionSets.set(tid, set); }
        const question = Array.isArray((link as any).questions) ? (link as any).questions[0] : (link as any).questions;
        const qid = String((link as any).question_id);
        // Один вопрос встречается в нескольких тестах: отпечаток считаем один раз.
        let fingerprint = fingerprints.get(qid);
        if (fingerprint === undefined) {
          fingerprint = testQuestionFingerprint(question, qid);
          fingerprints.set(qid, fingerprint);
        }
        set.add(fingerprint);
      }
    };
    // `count: exact` на join с фильтром вопросов стоит 3–5 с на боевых данных
    // (и под RLS студента ещё дороже), поэтому число страниц определяем по
    // неполной странице: первая страница пачки — отдельно, дальше по 4
    // страницы параллельно, пока в пачке встретится короткая.
    const liveLinksQuery = (chunkIds: string[], from: number) => db.from("test_questions")
      .select(LINK_COLUMNS)
      .in("test_id", chunkIds)
      .eq("questions.is_published", true)
      .is("questions.archived_at", null)
      .order("test_id", { ascending: true })
      .order("question_id", { ascending: true })
      .range(from, from + LINK_READ_PAGE - 1);
    const readLinkChunk = async (chunkIds: string[]) => {
      const first = await liveLinksQuery(chunkIds, 0);
      if (first.error) throw first.error;
      const firstRows = (first.data || []) as any[];
      consume(firstRows);
      if (firstRows.length < LINK_READ_PAGE) return;
      for (let from = LINK_READ_PAGE; ; from += LINK_READ_PAGE * LINK_PAGE_PARALLEL) {
        const pages = await Promise.all(Array.from(
          { length: LINK_PAGE_PARALLEL },
          (_, index) => liveLinksQuery(chunkIds, from + index * LINK_READ_PAGE),
        ));
        const failed = pages.find((page) => page.error);
        if (failed) throw failed.error;
        let done = false;
        for (const page of pages) {
          const rows = (page.data || []) as any[];
          consume(rows);
          // Неполная страница — конец выборки: следующие страницы пачки пусты.
          if (rows.length < LINK_READ_PAGE) done = true;
        }
        if (done) return;
      }
    };
    // Пачки test_id читаются одновременно: у крупного предмета их 1–2, и
    // последовательный обход просто складывал их время.
    const chunks: string[][] = [];
    for (let offset = 0; offset < ids.length; offset += LINK_ID_CHUNK) {
      chunks.push(ids.slice(offset, offset + LINK_ID_CHUNK));
    }
    await Promise.all(chunks.map((chunkIds) => readLinkChunk(chunkIds)));
  }
  // Есть ли у теста связи в test_questions ВООБЩЕ (включая черновые/архивные
  // вопросы). Проверяем только тесты без живых вопросов: именно для них это
  // отличает «связи есть, но все черновые» (честный 0) от банка из методички
  // без связей (фолбэк по теме/модулю ниже). Ошибка не должна ронять каталог
  // и не должна менять поведение: фолбэк по теме/модулю остаётся доступным.
  const testsWithAnyLinks = new Set<string>();
  const zeroLiveIds = tests
    .filter((item: any) => !(counts.get(String(item.id)) || 0) && (item.topic_id || item.module_id))
    .map((item: any) => String(item.id));
  if (zeroLiveIds.length) {
    let anyLinksFailed = false;
    for (let offset = 0; offset < zeroLiveIds.length && !anyLinksFailed; offset += LINK_ID_CHUNK) {
      const chunkIds = zeroLiveIds.slice(offset, offset + LINK_ID_CHUNK);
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

  return { tests, counts, questionSets, truncated, source: "pages" };
}

const CATALOG_RPC = "medbiohim_tests_catalog_snapshot";

/**
 * Снимок каталога одним RPC (database/migrations/20261225160000_tests_catalog_snapshot_rpc.sql).
 * На боевых данных это один ответ ~0,7 МБ вместо ~10 МБ и ~20 запросов к
 * PostgREST. Возвращает null, если функция ещё не применена или недоступна
 * этой роли, — тогда работает прежний постраничный путь.
 */
async function loadTestsCatalogFromRpc(db: any, subjectId: string): Promise<CatalogSnapshot | null> {
  if (typeof db?.rpc !== "function") return null;
  const { data, error } = await db.rpc(CATALOG_RPC, { p_subject_id: subjectId || null });
  if (error) {
    const code = String((error as any).code || "");
    const message = String((error as any).message || "");
    if (code === "PGRST202" || code === "42883" || code === "42501" ||
        /could not find the function|does not exist|permission denied/i.test(message)) {
      return null;
    }
    throw error;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const tests = Array.isArray((data as any).tests) ? (data as any).tests : [];
  const counts = new Map<string, number>(
    Object.entries(((data as any).counts || {}) as Record<string, unknown>)
      .map(([id, value]) => [id, Number(value) || 0]),
  );
  const questionSets = new Map<string, Set<string>>(
    Object.entries(((data as any).sets || {}) as Record<string, unknown>)
      .map(([id, list]) => [id, new Set(Array.isArray(list) ? list.map(String) : [])]),
  );
  return { tests, counts, questionSets, truncated: (data as any).truncated === true, source: "rpc" };
}

async function loadTestsCatalog(db: any, subjectId: string): Promise<CatalogSnapshot> {
  const fromRpc = await loadTestsCatalogFromRpc(db, subjectId);
  if (fromRpc) return fromRpc;
  return loadTestsCatalogByPages(db, subjectId);
}

/**
 * Каталог предмета живёт в кэше 60 с: это тот же порядок, что TTL клиентского
 * `apiCached`, а сам каталог меняется только импортом и публикацией тестов.
 */
const catalogCache = createTtlCache<CatalogSnapshot>({ ttlMs: 60_000, limit: 32 });

/** JSON-форма для Upstash: Map/Set в JSON не сериализуются, храним массивами. */
type CachedSnapshotPayload = {
  tests: any[];
  counts: Record<string, number>;
  questionSets: Record<string, string[]>;
  truncated: boolean;
  source: "rpc" | "pages";
};

function toPayload(snap: CatalogSnapshot): CachedSnapshotPayload {
  const counts: Record<string, number> = {};
  for (const [k, v] of snap.counts.entries()) counts[k] = v;
  const questionSets: Record<string, string[]> = {};
  for (const [k, set] of snap.questionSets.entries()) questionSets[k] = [...set];
  return { tests: snap.tests, counts, questionSets, truncated: snap.truncated, source: snap.source };
}

function fromPayload(payload: CachedSnapshotPayload): CatalogSnapshot {
  if (!payload || !Array.isArray(payload.tests) || !payload.counts || !payload.questionSets) {
    throw new Error("bad_cached_snapshot");
  }
  return {
    tests: payload.tests,
    counts: new Map(Object.entries(payload.counts).map(([k, v]) => [k, Number(v)])),
    questionSets: new Map(Object.entries(payload.questionSets).map(([k, v]) => [k, new Set(Array.isArray(v) ? v : [])])),
    truncated: Boolean(payload.truncated),
    source: payload.source === "pages" ? "pages" : "rpc",
  };
}

export async function loadTestsCatalogCached(
  db: any,
  subjectId: string,
  options: { store?: CacheStore | null; waitUntil?: (task: Promise<unknown>) => void } = {},
): Promise<CatalogSnapshot> {
  const key = subjectId || "*";
  return catalogCache.get(key, async () => {
    if (!options.store) return loadTestsCatalog(db, subjectId);
    try {
      // Второй слой — общий для всех изолятов Upstash (SWR): устаревший снимок
      // отдаётся сразу, а обновление идёт в фоне через waitUntil.
      const payload = await cached<CachedSnapshotPayload>(
        "tests:catalog-snapshot",
        { v: 1, subjectId: key },
        async () => toPayload(await loadTestsCatalog(db, subjectId)),
        { store: options.store, waitUntil: options.waitUntil },
      );
      return fromPayload(payload);
    } catch {
      // Повреждённая запись или сбой Redis не должны ронять каталог.
      return loadTestsCatalog(db, subjectId);
    }
  });
}

/**
 * Сброс кэша каталога. Нужен тестам: один процесс поднимает несколько
 * приложений с разными фейковыми БД, а кэш живёт на уровне модуля (в воркере —
 * на уровень изолята).
 */
export function resetTestsCatalogCache(): void {
  catalogCache.invalidate();
}
