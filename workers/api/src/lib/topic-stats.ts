/**
 * Сводка ошибок по темам — общий источник для плана методиста и подсказки паспорта.
 *
 * Два источника: проверенные тесты (`test_answers`) и профиль практики
 * (`user_question_states`, статус `completed` = верно). Пять выборок вместо join'а —
 * так проще читать, тестировать и переживать сбой любого звена.
 */
import type { TopicStat } from "./week-plan";
import { mergeTopicStats } from "./week-plan";

type Row = Record<string, any>;

async function topicStatsFromAnswers(db: any, userId: string): Promise<TopicStat[]> {
  const { data: attempts } = await db
    .from("test_attempts")
    .select("id")
    .eq("user_id", userId)
    .order("finished_at", { ascending: false })
    .limit(400);
  const attemptIds = ((attempts || []) as Row[]).map((row) => row.id).filter(Boolean);
  if (!attemptIds.length) return [];

  const { data: answers } = await db
    .from("test_answers")
    .select("question_id,is_correct")
    .in("attempt_id", attemptIds);
  const byQuestion = new Map<string, { total: number; wrong: number }>();
  for (const answer of (answers || []) as Row[]) {
    if (!answer?.question_id) continue;
    const current = byQuestion.get(String(answer.question_id)) || { total: 0, wrong: 0 };
    current.total += 1;
    if (answer.is_correct === false) current.wrong += 1;
    byQuestion.set(String(answer.question_id), current);
  }
  if (!byQuestion.size) return [];

  // Живые опубликованные вопросы: черновик не должен сдвигать счёт темы (pack-349).
  const { data: questions } = await db
    .from("questions")
    .select("id,topic_id")
    .in("id", [...byQuestion.keys()])
    .eq("is_published", true);
  const topicByQuestion = new Map<string, string>();
  for (const question of (questions || []) as Row[]) {
    if (question?.topic_id) topicByQuestion.set(String(question.id), String(question.topic_id));
  }
  const topicIds = [...new Set(topicByQuestion.values())];
  const { data: topics } = topicIds.length
    ? await db.from("topics").select("id,title").in("id", topicIds)
    : { data: [] as Row[] };
  const titleByTopic = new Map<string, string>();
  for (const topic of (topics || []) as Row[]) titleByTopic.set(String(topic.id), String(topic.title || "Тема без названия"));

  const byTopic = new Map<string, TopicStat>();
  for (const [questionId, counts] of byQuestion) {
    const topicId = topicByQuestion.get(questionId);
    if (!topicId) continue;
    const current = byTopic.get(topicId) || { topicId, title: titleByTopic.get(topicId) || "Тема без названия", total: 0, wrong: 0 };
    current.total += counts.total;
    current.wrong += counts.wrong;
    byTopic.set(topicId, current);
  }
  return [...byTopic.values()];
}

async function topicStatsFromStates(db: any, userId: string): Promise<TopicStat[]> {
  const { data: states } = await db
    .from("user_question_states")
    .select("question_id,status")
    .eq("user_id", userId)
    .limit(2000);
  const rows = (states || []) as Array<{ question_id: string; status: string }>;
  if (!rows.length) return [];

  const ids = [...new Set(rows.map((row) => String(row.question_id)).filter(Boolean))].slice(0, 500);
  // Живые опубликованные вопросы: черновик не должен попадать в счёт темы (pack-349).
  const { data: questions } = await db
    .from("questions")
    .select("id,topic_id")
    .in("id", ids)
    .eq("is_published", true);
  const topicOf = new Map<string, string>();
  for (const question of (questions || []) as Row[]) if (question?.topic_id) topicOf.set(String(question.id), String(question.topic_id));
  const topicIds = [...new Set(topicOf.values())];
  const { data: topics } = topicIds.length
    ? await db.from("topics").select("id,title").in("id", topicIds)
    : { data: [] as Row[] };
  const titleOf = new Map<string, string>();
  for (const topic of (topics || []) as Row[]) titleOf.set(String(topic.id), String(topic.title || "Тема без названия"));

  const byTopic = new Map<string, TopicStat>();
  for (const row of rows) {
    const topicId = topicOf.get(String(row.question_id));
    if (!topicId) continue;
    const current = byTopic.get(topicId) || { topicId, title: titleOf.get(topicId) || "Тема без названия", total: 0, wrong: 0 };
    current.total += 1;
    if (String(row.status) !== "completed") current.wrong += 1;
    byTopic.set(topicId, current);
  }
  return [...byTopic.values()];
}

/** Все темы с ответами: проверенные тесты + практика, сложенные по теме. */
export async function loadTopicStats(db: any, userId: string): Promise<TopicStat[]> {
  if (!db || !userId) return [];
  const [tests, practice] = await Promise.all([
    topicStatsFromAnswers(db, userId).catch(() => [] as TopicStat[]),
    topicStatsFromStates(db, userId).catch(() => [] as TopicStat[]),
  ]);
  return mergeTopicStats(tests, practice);
}
