/**
 * Загрузка фактов мастерства из реальных результатов (read-only).
 *
 * Источники: `test_attempts` (какие попытки были и когда завершены),
 * `test_answers` (верно/неверно по вопросу), `questions` (тема и текст вопроса).
 * Ничего не пишем: `user_topic_progress` остаётся отдельным кэшем для готовности.
 */
import {
  type AttemptInput,
  type AnswerEvent,
  type QuestionFact,
  type TopicStat,
  attemptSince,
  buildDrillQueue,
  buildQuestionFacts,
  isMastered,
  pickSourceAttempt,
  planActionFor,
  topicMastery,
  eventsSince,
} from "./mastery.ts";

const timeOf = (value: string | null | undefined): number => {
  const at = Date.parse(String(value || ""));
  return Number.isFinite(at) ? at : 0;
};

type SnapshotEntry = { id?: unknown };

function questionIdsOf(snapshot: unknown): string[] {
  if (!Array.isArray(snapshot)) return [];
  const ids: string[] = [];
  for (const entry of snapshot as SnapshotEntry[]) {
    const id = String((entry as any)?.id || "");
    if (id) ids.push(id);
  }
  return [...new Set(ids)];
}

export type MasteryLoadOptions = {
  subjectId?: string | null;
  limit?: number;
  now?: string;
  /** Сколько попыток истории читать: старые полные прогоны для источника не нужны. */
  attemptsLimit?: number;
  /**
   * Уже загруженные попытки (например, маршрутом /progress/mastery): если заданы,
   * loadMastery не делает повторный запрос к `test_attempts`.
   */
  attempts?: AttemptInput[];
};

export type MasterySnapshot = {
  subject_id: string | null;
  source: {
    attempt_id: string | null;
    since: string | null;
    kind: "full_test" | "latest_attempt" | "none";
    test_id: string | null;
    test_title: string | null;
    percent: number | null;
    questions: number;
  };
  summary: {
    weak_from_source: number;
    closed_since_source: number;
    remaining: number;
    unanswered_in_source: number;
    questions_tracked: number;
    attempts_considered: number;
    mastery_percent: number;
  };
  topics: TopicStat[];
  plan: Array<{ topic_id: string; title: string; why: string; action: string; percent: number; error_share: number | null; last_attempt_at: string | null }>;
  queue: Array<Record<string, unknown>>;
};

/** Попытки пользователя (при наличии subject — только тесты этого предмета). */
export async function loadAttempts(
  db: any,
  userId: string,
  options: MasteryLoadOptions = {},
): Promise<AttemptInput[]> {
  const subjectId = options.subjectId ? String(options.subjectId) : "";
  const embed = subjectId ? "tests!inner(title,subject_id,topic_id)" : "tests(title,subject_id,topic_id)";
  let query = db
    .from("test_attempts")
    .select(`id,test_id,status,percent,started_at,finished_at,question_snapshot,${embed}`)
    .eq("user_id", userId)
    .eq("status", "submitted")
    // Пустые попытки (max_score = 0) освоенности не добавляют: в них нет ни одного
    // ответа. Тянуть их в выборку — значит дать им вес в расчёте (см. attempt-flags).
    .gt("max_score", 0)
    .order("finished_at", { ascending: false })
    .limit(Math.max(1, Math.min(200, Number(options.attemptsLimit) || 60)));
  if (subjectId) query = query.eq("tests.subject_id", subjectId);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map((row: any) => {
    const test = Array.isArray(row?.tests) ? row.tests[0] : row?.tests;
    return {
      id: String(row.id),
      test_id: row.test_id ? String(row.test_id) : null,
      test_title: test?.title ? String(test.title) : null,
      subject_id: test?.subject_id ? String(test.subject_id) : null,
      topic_id: test?.topic_id ? String(test.topic_id) : null,
      status: row.status ? String(row.status) : "submitted",
      percent: row.percent == null ? null : Number(row.percent),
      started_at: row.started_at ? String(row.started_at) : null,
      finished_at: row.finished_at ? String(row.finished_at) : null,
      question_ids: questionIdsOf(row.question_snapshot),
    } satisfies AttemptInput;
  });
}

/**
 * Собирает снимок мастерства по последнему полному тесту.
 * Пустая история — не ошибка: отдаём `kind: "none"` и пустые списки.
 */
export async function loadMastery(
  db: any,
  userId: string,
  options: MasteryLoadOptions = {},
): Promise<MasterySnapshot> {
  const now = options.now || new Date().toISOString();
  const attempts = options.attempts ?? await loadAttempts(db, userId, options);
  const picked = pickSourceAttempt(attempts);
  const sourceAttempt = picked?.attempt ?? null;
  const since = attemptSince(sourceAttempt);
  const empty: MasterySnapshot = {
    subject_id: options.subjectId ? String(options.subjectId) : null,
    source: {
      attempt_id: sourceAttempt?.id ?? null,
      since,
      kind: picked?.kind ?? "none",
      test_id: sourceAttempt?.test_id ?? null,
      test_title: sourceAttempt?.test_title ?? null,
      percent: sourceAttempt?.percent ?? null,
      questions: sourceAttempt?.question_ids?.length ?? 0,
    },
    summary: {
      weak_from_source: 0,
      closed_since_source: 0,
      remaining: 0,
      unanswered_in_source: 0,
      questions_tracked: 0,
      attempts_considered: attempts.length,
      mastery_percent: 0,
    },
    topics: [],
    plan: [],
    queue: [],
  };
  if (!sourceAttempt) return empty;

  // Ответы по всем прочитанным завершённым попыткам: серия верных считается
  // с момента полного теста, а «последняя ошибка» — по всей истории.
  const attemptIds = attempts.map((attempt) => attempt.id);
  const attemptAt = new Map(attempts.map((attempt) => [attempt.id, attempt.finished_at || attempt.started_at || null]));
  const { data: answerRows, error: answersError } = await db
    .from("test_answers")
    .select("attempt_id,question_id,is_correct,graded_at")
    .in("attempt_id", attemptIds)
    .limit(5000);
  if (answersError) throw answersError;

  const events: AnswerEvent[] = [];
  for (const row of answerRows || []) {
    events.push({
      attempt_id: String(row.attempt_id),
      question_id: row.question_id ? String(row.question_id) : null,
      is_correct: typeof row.is_correct === "boolean" ? row.is_correct : null,
      at: attemptAt.get(String(row.attempt_id)) || null,
    });
  }
  const windowEvents = eventsSince(events, since);
  const windowFacts = buildQuestionFacts(windowEvents);
  const lifetimeFacts = buildQuestionFacts(events);

  // Слабые вопросы полного теста: ошибка или отсутствие ответа в снимке.
  const answeredInSource = new Set(
    (answerRows || [])
      .filter((row: any) => String(row.attempt_id) === sourceAttempt.id && row.is_correct === true)
      .map((row: any) => String(row.question_id)),
  );
  const answeredAnyInSource = new Set(
    (answerRows || [])
      .filter((row: any) => String(row.attempt_id) === sourceAttempt.id)
      .map((row: any) => String(row.question_id)),
  );
  const sourceQuestionIds = sourceAttempt.question_ids || [];
  const sourceWeak = new Set(sourceQuestionIds.filter((id) => !answeredInSource.has(id)));
  const unansweredInSource = sourceQuestionIds.filter((id) => !answeredAnyInSource.has(id)).length;

  // Метаданные вопросов: тема и текст для очереди.
  // `db` здесь — сервисный клиент (его передают progress-mastery и study-prep):
  // после колоночных грантов 20261209120000 роль `authenticated` не читает
  // questions целиком. Набор полей ограничен метаданными (id/topic/subject/
  // text/type/archived_at), id берутся только из снимков попыток самого
  // пользователя.
  //
  // Архивный или черновой (is_published=false) вопрос из расчёта не выбрасываем
  // (id — из попыток самого пользователя, тема нужна для плана), но его текст
  // в очередь не отдаём: формулировка устарела или ещё не опубликована,
  // `prompt` остаётся пустым (null), как и у вопроса без строки в базе.
  // Тема и числа мастерства не меняются.
  const questionIds = [...new Set([...sourceQuestionIds, ...windowFacts.keys()])];
  const questionRows = questionIds.length
    ? (await db.from("questions").select("id,topic_id,subject_id,text,type,is_published,archived_at").in("id", questionIds).limit(1000)).data || []
    : [];
  const questionById = new Map((questionRows as any[]).map((row) => [
    String(row.id),
    row?.archived_at || row?.is_published === false ? { ...row, text: "" } : row,
  ]));
  const topicIds = [...new Set((questionRows as any[]).map((row) => String(row.topic_id || "")).filter(Boolean))];
  const topicRows = topicIds.length
    ? (await db.from("topics").select("id,title").in("id", topicIds).limit(500)).data || []
    : [];
  const topicTitle = new Map((topicRows as any[]).map((row) => [String(row.id), String(row.title || "Тема")]));

  // Темы полного теста: только вопросы с topic_id (остальные попадут в очередь).
  const idsByTopic = new Map<string, string[]>();
  for (const id of sourceQuestionIds) {
    const topicId = String(questionById.get(id)?.topic_id || "");
    if (!topicId) continue;
    const bucket = idsByTopic.get(topicId) || [];
    bucket.push(id);
    idsByTopic.set(topicId, bucket);
  }
  const topics = [...idsByTopic.entries()].map(([topicId, ids]) =>
    topicMastery({
      topic_id: topicId,
      title: topicTitle.get(topicId) || "Тема",
      question_ids: ids,
      source_weak: sourceWeak,
      facts: windowFacts,
    }),
  );

  const plan = topics.map((stat) => {
    const decision = planActionFor(stat);
    return {
      topic_id: stat.topic_id,
      title: stat.title,
      why: decision.why,
      action: decision.action,
      percent: stat.percent,
      error_share: stat.error_share,
      last_attempt_at: stat.last_answered_at,
    };
  });

  const candidates = [...sourceWeak].map((questionId) => {
    const fact = windowFacts.get(questionId) || {
      question_id: questionId,
      answered: 0,
      correct: 0,
      wrong: 0,
      streak: 0,
      last_correct: null,
      last_answered_at: null,
      last_error_at: null,
      last_attempt_id: null,
    } satisfies QuestionFact;
    const question = questionById.get(questionId);
    return {
      question_id: questionId,
      topic_id: question?.topic_id ? String(question.topic_id) : null,
      topic_title: question?.topic_id ? topicTitle.get(String(question.topic_id)) || null : null,
      prompt: question?.text ? String(question.text).slice(0, 160) : null,
      from_source: true,
      fact,
    };
  });
  // Вопросы вне полного теста, но с ошибкой после него — тоже в отработку.
  for (const [questionId, fact] of windowFacts.entries()) {
    if (sourceWeak.has(questionId)) continue;
    if (isMastered(fact)) continue;
    const question = questionById.get(questionId);
    candidates.push({
      question_id: questionId,
      topic_id: question?.topic_id ? String(question.topic_id) : null,
      topic_title: question?.topic_id ? topicTitle.get(String(question.topic_id)) || null : null,
      prompt: question?.text ? String(question.text).slice(0, 160) : null,
      from_source: false,
      fact,
    });
  }
  const queue = buildDrillQueue(candidates, { now, limit: options.limit ?? 50 }).map((item) => {
    const lifetime = lifetimeFacts.get(item.question_id);
    return {
      question_id: item.question_id,
      topic_id: item.topic_id,
      topic_title: item.topic_title,
      prompt: item.prompt,
      from_source: item.from_source,
      last_correct: item.last_correct,
      streak: item.streak,
      correct: item.correct,
      wrong: item.wrong,
      lifetime_correct: lifetime?.correct ?? 0,
      lifetime_wrong: lifetime?.wrong ?? 0,
      last_answered_at: item.last_answered_at,
      last_error_at: item.last_error_at,
      days_since: item.days_since,
      reason: item.reason,
      priority: item.priority,
    };
  });

  let closed = 0;
  let remaining = 0;
  for (const id of sourceWeak) {
    if (isMastered(windowFacts.get(id))) closed += 1;
    else remaining += 1;
  }
  const mastery_percent = topics.length
    ? Math.round(topics.reduce((sum, stat) => sum + stat.percent, 0) / topics.length)
    : 0;

  return {
    ...empty,
    source: { ...empty.source, questions: sourceQuestionIds.length },
    summary: {
      weak_from_source: sourceWeak.size,
      closed_since_source: closed,
      remaining,
      unanswered_in_source: unansweredInSource,
      questions_tracked: windowFacts.size,
      attempts_considered: attempts.length,
      mastery_percent,
    },
    topics,
    plan,
    queue,
  };
}

/**
 * Вход в план подготовки: к темам события добавляет «почему в плане» и действие.
 * Тема без данных полного теста остаётся как была — план не выдумывает причин.
 */
export async function attachMasteryToTopics<T extends { topic_id?: string | null; title: string; mastery_pct: number }>(
  db: any,
  userId: string,
  subjectId: string | null,
  topics: T[],
): Promise<T[]> {
  if (!subjectId || !topics.length) return topics;
  let snapshot: MasterySnapshot;
  try {
    snapshot = await loadMastery(db, userId, { subjectId, limit: 0 });
  } catch (error) {
    console.warn("[mastery:plan]", error instanceof Error ? error.message : String(error));
    return topics;
  }
  if (!snapshot.topics.length) return topics;
  const byTopic = new Map(snapshot.topics.map((stat) => [stat.topic_id, stat]));
  return topics.map((topic) => {
    const stat = topic.topic_id ? byTopic.get(topic.topic_id) : undefined;
    if (!stat) return topic;
    const decision = planActionFor(stat);
    return {
      ...topic,
      mastery_pct: stat.percent,
      why: decision.why,
      action: decision.action,
      error_share: stat.error_share,
      last_attempt_at: stat.last_answered_at,
      weak_open: stat.weak_open,
    };
  });
}

