/**
 * Тесты: список, попытки, подготовка, билеты, экзаменационные вопросы
 * (TECH-AUDIT-PLAN-2026-10-27 §6, D5).
 */
import { api } from "./client";
import type { ApiRequestInit } from "./client";
import { apiCached, invalidateApiCache } from "./cache";
import { filterSafe, isTestItem } from "@/lib/guards";
import { endpoints } from "../endpoints";
import type { ApiResult, ApiSuccess, TestListData } from "./types";

function buildTestsQuery(subjectId?: string, groupId?: string, subjectSlug?: string, course?: number, semester?: number) {
  const q = new URLSearchParams();
  if (subjectId) q.set("subject_id", subjectId);
  if (groupId) q.set("group_id", groupId);
  if (subjectSlug) q.set("subject_slug", subjectSlug);
  if (course != null) q.set("course", String(course));
  if (semester != null) q.set("semester", String(semester));
  return q;
}

export async function listTests(subjectId?: string, groupId?: string, subjectSlug?: string, course?: number, semester?: number, options: RequestInit = {}) {
  const q = buildTestsQuery(subjectId, groupId, subjectSlug, course, semester);
  const r = await apiCached<TestListData>(endpoints.tests.list(q.toString() || undefined), options);
  if (r?.ok && r.data) r.data = { ...r.data, items: filterSafe(r.data?.items, isTestItem) };
  return r;
}

/** Потолок `limit` и предохранитель обхода каталога (CATALOG-SHOW-ALL). */
const TESTS_PAGE_LIMIT = 500;
const TESTS_MAX_PAGES = 10;
/**
 * Таймаут каталога. Общий GET-таймаут `client.ts:139` — 12 с, а холодный
 * изолят Worker собирает снимок каталога 9–13 с: сразу после деплоя первый
 * заход на страницу каталога обрывался ошибкой «Сервер отвечает слишком долго» и
 * требовал «Повторить» (живая QA 26.12.2026, сборка `7b3b3ee8`). Для каталога
 * даём 30 с; остальные GET остаются на 12 с.
 */
const TESTS_CATALOG_TIMEOUT_MS = 30_000;

/**
 * Весь каталог тестов, а не первая страница API (CATALOG-SHOW-ALL).
 *
 * `GET /tests` без `limit/offset` отдаёт первую страницу (`CATALOG_PAGE_SIZE`
 * = 200 строк) и `has_more: true`, поэтому каталог терял остальные видимые
 * тесты. Здесь страницы листаются с `limit=500` (максимум API), `offset`
 * сдвигается на число реально полученных строк, пока сервер говорит
 * `has_more: true`; склеенные `items` один раз проходят `filterSafe`.
 * Отказ любой страницы — отказ целиком (как у `listTests`): молча усечённый
 * каталог хуже честной ошибки с кнопкой «Повторить». Предохранитель — не
 * больше 10 страниц. `listTests` не тронут: у него другие потребители.
 */
export async function listTestsAll(
  subjectId?: string,
  groupId?: string,
  subjectSlug?: string,
  course?: number,
  semester?: number,
  options: RequestInit = {},
): Promise<ApiResult<TestListData>> {
  const items: unknown[] = [];
  let first: ApiSuccess<TestListData> | null = null;
  let offset = 0;
  // Каталог — единственный GET, которому мало 12 с (см. TESTS_CATALOG_TIMEOUT_MS).
  const callOptions: ApiRequestInit = {
    ...(options as ApiRequestInit),
    timeoutMs: (options as ApiRequestInit).timeoutMs ?? TESTS_CATALOG_TIMEOUT_MS,
  };
  for (let pageNo = 0; pageNo < TESTS_MAX_PAGES; pageNo += 1) {
    const q = buildTestsQuery(subjectId, groupId, subjectSlug, course, semester);
    q.set("limit", String(TESTS_PAGE_LIMIT));
    if (offset > 0) q.set("offset", String(offset));
    const r = await apiCached<TestListData>(endpoints.tests.list(q.toString()), callOptions);
    if (!r?.ok || !r.data) return r;
    if (!first) first = r;
    const pageItems = Array.isArray(r.data.items) ? r.data.items : [];
    items.push(...pageItems);
    if (r.data.has_more !== true || pageItems.length === 0) break;
    offset += pageItems.length;
  }
  const base: ApiSuccess<TestListData> = first ?? { ok: true, data: { items: [] }, requestId: "" };
  return { ...base, data: { ...base.data, items: filterSafe(items, isTestItem) } };
}
export async function getChemistryMaster(params: Record<string, unknown> = {}, options: RequestInit = {}) {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v != null && v !== "") q.set(k, String(v)); });
  return apiCached<any>(endpoints.tests.chemistryMaster(q.toString() || undefined), options);
}
export async function getTestCurriculumMap(subjectId?: string, groupId?: string, options: RequestInit = {}) {
  const q = new URLSearchParams();
  if (subjectId) q.set("subject_id", subjectId);
  if (groupId) q.set("group_id", groupId);
  return apiCached<any>(endpoints.tests.curriculumMap(q.toString() || undefined), options);
}
export async function getTest(id: string, groupId?: string) {
  const q = groupId ? `group_id=${encodeURIComponent(groupId)}` : "";
  return api<any>(endpoints.tests.detail(id, q || undefined));
}
export async function getTestBank(id: string, groupId?: string) {
  const q = new URLSearchParams({ view: "bank" });
  if (groupId) q.set("group_id", groupId);
  return api<any>(endpoints.tests.detail(id, q.toString()));
}
/**
 * Группа вопросов банка по теме. Сервер отдаёт её в `groups` — и в детали
 * теста, и в этапе аттестации: `topic_title` совпадает с полем вопроса,
 * размер приходит как `question_count` или `count`.
 */
export type TestTopicGroup = {
  topic_id?: string | null;
  topic_title?: string | null;
  title?: string | null;
  order_index?: number | null;
  question_count?: number | null;
  count?: number | null;
  /** Состав группы: в полном проходе сервер отдаёт сами id вопросов. */
  question_ids?: string[] | null;
};

export type AssignedTest = {
  id: string;
  test_id: string;
  /** Предмет теста — нужен для блока назначений на странице предмета. */
  subject_id?: string | null;
  /** Группа назначения; null — персональное назначение. */
  group_id?: string | null;
  title: string | null;
  due_at: string | null;
  time_limit_sec: number | null;
  max_attempts: number | null;
  question_count: number | null;
  instructions: string | null;
  teacher_name: string | null;
  created_at: string;
};

/** Тесты, назначенные преподавателем (группа или персонально). */
export async function listAssignedTests() {
  return api<{ items: AssignedTest[] }>(endpoints.tests.assignments());
}
export async function listMyAttempts(subjectId?: string, groupId?: string, options: RequestInit = {}) {
  const q = new URLSearchParams();
  if (subjectId) q.set("subject_id", subjectId);
  if (groupId) q.set("group_id", groupId);
  return api<any>(endpoints.tests.myAttempts(q.toString() || undefined), options);
}

/** История попыток с фильтрами и страницами (P-88). */
export type MyAttemptsQuery = {
  subjectId?: string;
  /** ISO-дата или YYYY-MM-DD — нижняя граница `started_at`. */
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
};
export async function listMyAttemptsPage(query: MyAttemptsQuery = {}, options: RequestInit = {}) {
  const q = new URLSearchParams();
  if (query.subjectId) q.set("subject_id", query.subjectId);
  if (query.from) q.set("from", query.from);
  if (query.to) q.set("to", query.to);
  if (query.limit) q.set("limit", String(query.limit));
  if (query.offset) q.set("offset", String(query.offset));
  return api<any>(endpoints.tests.myAttempts(q.toString() || undefined), options);
}
export async function startTestAttempt(id: string, groupId?: string) {
  const result = await api<any>(endpoints.tests.attemptStart(id), { method: "POST", body: JSON.stringify(groupId ? { group_id: groupId } : {}) });
  if (result?.ok) invalidateApiCache();
  return result;
}
export async function saveTestAnswer(attemptId: string, questionId: string, answerText: string | null) {
  const result = await api<any>(endpoints.tests.attemptsAnswers(attemptId), { method: "POST", body: JSON.stringify({ question_id: questionId, answer_text: answerText }) });
  if (result?.ok) invalidateApiCache();
  return result;
}
export async function finishAttempt(id: string) {
  const result = await api<any>(endpoints.tests.attemptsFinish(id), { method: "POST", body: "{}" });
  if (result?.ok) invalidateApiCache();
  return result;
}
/** Собрать пак карточек из вопросов завершённой попытки. */
/** «Практика: для вас» — тесты по самым слабым темам. */
export type RecommendedTest = {
  test_id: string;
  title: string;
  subject_slug: string | null;
  subject_name: string | null;
  topic_id: string;
  percent: number;
  reason: string;
};
export async function getRecommendedTests(options: RequestInit = {}) {
  return api<{ items: RecommendedTest[]; reason: string }>(endpoints.tests.recommended(), options);
}

/** Случайная задача по химии с готовым ответом (для виджета на главной). */
export type ChemistryRandomItem = {
  item_id: string;
  kind: string;
  question: string;
  answer?: string | null;
  topic?: string | null;
  source?: string | null;
};
export async function getRandomChemistryTask(exclude: string[] = [], options: RequestInit = {}) {
  const query = exclude.length ? `exclude=${encodeURIComponent(exclude.slice(-20).join(","))}` : undefined;
  return api<{ item: ChemistryRandomItem | null; pool?: number; reason?: string }>(
    endpoints.tests.chemistryRandom(query),
    options,
  );
}

export async function createCardsFromAttempt(attemptId: string, questionIds?: string[], onlyWrong = false) {
  // В контрольной клиент не знает, какие ответы неверные (вердикты скрыты до
  // сдачи), поэтому «карточки по ошибкам» просим у сервера флагом.
  const body = questionIds?.length ? { question_ids: questionIds } : onlyWrong ? { only_wrong: true } : {};
  return api<{ pack_id: string; card_count: number }>(endpoints.tests.attemptCards(attemptId), {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function retryTestAnswerGrading(attemptId: string, questionId: string) {
  const result = await api<any>(endpoints.tests.attemptsAnswerRegrade(attemptId, questionId), { method: "POST", body: "{}" });
  if (result?.ok) invalidateApiCache();
  return result;
}
/**
 * Запуск сессии подготовки.
 *
 * `count: "all"` — полный проход по банку (`count=all` в ссылке): сервер берёт
 * все вопросы в детерминированном порядке по темам и возвращает `groups`.
 * Старый сервер это поле игнорирует и отдаёт весь банк по `mode=full`, поэтому
 * запрос не ломается.
 *
 * `scope: "bank"` — не только вопросы конкретного теста, а весь опубликованный
 * банк его предмета (с дедупликацией повторов текста на сервере).
 *
 * `topics` — ключи тем («1.1», «3.5»): собирательный проход по банку ограничен
 * темами контрольной, а не всем предметом. Без них scope=bank берёт всё.
 */
export async function startPreparation(
  testId: string,
  mode: "full" | "count" | "sequential" = "full",
  questionLimit?: number,
  groupId?: string,
  experience?: "prepare" | "solve" | "exam" | "control",
  range?: { from: number; to: number } | null,
  count?: number | "all",
  scope?: "bank",
  topics?: string[],
  flags?: { resumeExisting?: boolean; switchExperience?: boolean },
  /** У-818: «только мои ошибки» — сервер сам оставит вопросы с неверным последним ответом. */
  only?: "wrong",
): Promise<any> {
  const result = await api(endpoints.tests.preparationStart(testId), {
    method: "POST",
    body: JSON.stringify({
      mode,
      only,
      count,
      question_limit: questionLimit,
      group_id: groupId,
      experience,
      from: range?.from,
      to: range?.to,
      scope,
      topics: topics && topics.length ? topics : undefined,
      // B-023: сервер отвечает 409 при смене режима. resumeExisting — продолжить
      // сохранённую сессию (клиент затем переключит интерфейс на её режим),
      // switchExperience — осознанно закрыть прогресс и начать в новом режиме.
      resume_existing: flags?.resumeExisting || undefined,
      switch_experience: flags?.switchExperience || undefined,
    }),
  }) as any;
  if (result?.ok) invalidateApiCache();
  return result;
}
export async function getPreparation(sessionId: string, opts?: { oral?: boolean }): Promise<any> { return api(endpoints.tests.preparation(sessionId) + (opts?.oral ? "?oral=1" : "")) as any; }
/**
 * Сохранение ответа с защитой от потери.
 *
 * PATCH идёт с повтором при временных отказах. Если сервер так и не принял
 * (403 от защиты/RLS, 429, 5xx, обрыв сети), ответ кладётся в очередь на
 * устройстве и досылается позже — раньше студент видел «Не удалось сохранить
 * ответ», и работа терялась до перезагрузки.
 */
const PENDING_STORAGE_KEY = "mbh:pending-answers";
const RETRY_AFTER_MS = 6000;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushing = false;

export type PendingAnswer = { sessionId: string; payload: Record<string, unknown>; at: number };

export function readPendingAnswers(): PendingAnswer[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(window.localStorage.getItem(PENDING_STORAGE_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((item) => item && item.sessionId && item.payload) : [];
  } catch {
    return [];
  }
}

function writePendingAnswers(items: PendingAnswer[]) {
  if (typeof window === "undefined") return;
  try {
    if (items.length) window.localStorage.setItem(PENDING_STORAGE_KEY, JSON.stringify(items.slice(-50)));
    else window.localStorage.removeItem(PENDING_STORAGE_KEY);
  } catch {
    // localStorage переполнен или недоступен — очередь просто не переживёт перезагрузку
  }
}

function rememberPending(sessionId: string, payload: Record<string, unknown>) {
  const key = `${sessionId}:${String(payload.question_id ?? "")}`;
  const rest = readPendingAnswers().filter(
    (item) => `${item.sessionId}:${String(item.payload?.question_id ?? "")}` !== key,
  );
  writePendingAnswers([...rest, { sessionId, payload, at: Date.now() }]);
  scheduleFlush();
}

function scheduleFlush() {
  if (typeof window === "undefined" || flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushPendingAnswers();
  }, RETRY_AFTER_MS);
}

/** Досылает отложенные ответы. Возвращает число успешно отправленных. */
export async function flushPendingAnswers(): Promise<number> {
  if (typeof window === "undefined" || flushing) return 0;
  const items = readPendingAnswers();
  if (!items.length) return 0;
  flushing = true;
  const failed: PendingAnswer[] = [];
  let sent = 0;
  try {
    for (const item of items) {
      const result = await api(endpoints.tests.preparation(item.sessionId), {
        method: "PATCH",
        body: JSON.stringify(item.payload),
      });
      if (result.ok) sent += 1;
      else if (Date.now() - item.at < 1000 * 60 * 60 * 6) failed.push(item);
    }
    writePendingAnswers(failed);
    if (sent > 0) invalidateApiCache();
    if (failed.length) scheduleFlush();
  } finally {
    flushing = false;
  }
  return sent;
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void flushPendingAnswers());
}

export async function savePreparation(sessionId: string, payload: Record<string, unknown>): Promise<any> {
  // Перед новой отправкой пробуем дослать то, что зависло раньше.
  if (readPendingAnswers().length) void flushPendingAnswers();
  const result = await api(endpoints.tests.preparation(sessionId), {
    method: "PATCH",
    body: JSON.stringify(payload),
    retryTransient: true,
  });
  if (!result.ok && payload.question_id != null) rememberPending(sessionId, payload);
  if (result.ok) invalidateApiCache();
  return result;
}
export async function finishPreparation(sessionId: string): Promise<any> {
  const result = await api(endpoints.tests.preparationFinish(sessionId), { method: "POST", body: "{}" }) as any;
  if (result?.ok) invalidateApiCache();
  return result;
}
/**
 * «Отработка ошибок»: отметка прогресса после закрытия слабых вопросов полного
 * прохода. Пишется в существующий прогресс темы (user_topic_progress), новых
 * таблиц нет; ошибка сохранения не должна ломать экран отработки.
 */
export async function recordDrillProgress(testId: string, progress: { closed: number; total: number }) {
  const result = await api<any>(endpoints.tests.drill(testId), { method: "POST", body: JSON.stringify(progress) });
  if (result?.ok) invalidateApiCache();
  return result;
}

/**
 * Проверочный прогон по слабым вопросам завершённой попытки.
 *
 * Считает сервер: `before` — снимок исходной попытки, `after` — он же плюс
 * исправленное в повторе (`null`, пока повтора нет), `questions` — только
 * незачтённые вопросы с номерами исходного снимка. Клиент ничего не
 * пересчитывает, иначе «до/после» разошлось бы с тем, что показывает API.
 */
export type RetestOption = { key?: string; label?: string; correct?: boolean };
export type RetestQuestion = {
  id: string;
  /** Номер вопроса в исходном снимке попытки (1-based). */
  number: number;
  text: string;
  options: RetestOption[];
  /** Текст зачтённых вариантов; для открытого вопроса — очищенный эталон. */
  answer: string;
};
export type RetestScore = { correct: number; total: number };
export type RetestAttemptSummary = {
  attempt_id: string;
  status: string | null;
  score: number | null;
  max_score: number | null;
  percent: number | null;
  answered: number;
  fixed: number;
  still_wrong: number;
};
export type RetestPayload = {
  subject: string;
  test: { id: string; title: string };
  before: RetestScore;
  after: RetestScore | null;
  retest: RetestAttemptSummary | null;
  questions: RetestQuestion[];
};
/** POST отвечает тем же разбором плюс созданной попыткой. */
export type RetestStarted = RetestPayload & { attempt?: { id?: string } | null };

/** Разбор попытки для экрана «было / стало». */
export async function getRetest(attemptId: string, options: RequestInit = {}) {
  const q = new URLSearchParams({ attempt: attemptId });
  return api<RetestPayload>(endpoints.tests.retest(q.toString()), options);
}

/** Создать повтор только по слабым вопросам попытки; дальше — обычный проход. */
export async function startRetest(attemptId: string) {
  const result = await api<RetestStarted>(endpoints.tests.retest(), {
    method: "POST",
    body: JSON.stringify({ attempt_id: attemptId }),
  });
  if (result?.ok) invalidateApiCache();
  return result;
}
export async function preparationAiReview(sessionId: string): Promise<any> { return api(endpoints.tests.preparationAiReview(sessionId), { method: "POST", body: "{}" }) as any; }
export async function retryPreparationGrading(sessionId: string, questionId?: string): Promise<any> {
  const result = await api(endpoints.tests.preparationRetryGrading(sessionId), { method: "POST", body: JSON.stringify(questionId ? { question_id: questionId } : {}) }) as any;
  if (result?.ok) invalidateApiCache();
  return result;
}
export async function getBankProgress(testId: string, groupId?: string): Promise<any> {
  const q = groupId ? `group_id=${encodeURIComponent(groupId)}` : "";
  return api(endpoints.tests.bankProgress(testId, q || undefined)) as any;
}
export async function listExamQuestions(params: { subject: string; q?: string; topic?: string; limit?: number; offset?: number }): Promise<any> {
  const query = new URLSearchParams({ subject: params.subject });
  if (params.q) query.set("q", params.q);
  if (params.topic) query.set("topic", params.topic);
  if (params.limit != null) query.set("limit", String(params.limit));
  if (params.offset != null) query.set("offset", String(params.offset));
  return api<any>(`${endpoints.tests.examQuestions()}?${query.toString()}`);
}
export async function getExamQuestionsSummary(): Promise<any> { return apiCached(endpoints.tests.examQuestionsSummary()) as any; }
/** Полный банк вопросов с ответами для .docx: один запрос, без пагинации. */
export async function exportExamAnswers(subject: string): Promise<any> {
  return api(endpoints.tests.examAnswersExport(subject)) as any;
}
export async function generateTicket(bankId: string, count = 3, mode = "practice"): Promise<any> { return api(endpoints.tests.ticketsGenerate(), { method: "POST", body: JSON.stringify({ bank_id: bankId, count, mode }) }) as any; }
export async function listTicketBanks(..._args: any[]): Promise<any> { const options = _args[0] as RequestInit | undefined; return apiCached(endpoints.tests.ticketBanks(), options) as any; }
