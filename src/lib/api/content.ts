/**
 * Контент: материалы, лекции, вопросы, тренажёры, гистология, аттестации
 * (TECH-AUDIT-PLAN-2026-10-27 §6, D5).
 */
import { api } from "./client";
import { apiCached } from "./cache";
import { endpoints } from "../endpoints";
import { trainerCardCache, trainerCardInflight } from "./files";
// Офлайн-очередь лежит вне `api/`, поэтому импорт относительный, без цикла:
// `offline` берёт транспорт из `./client`, а не из барреля `@/lib/api`.
import { submitOrQueue } from "../offline";
import { currentUserScope } from "@/lib/auth/session";

export async function listMaterials(params: Record<string, unknown> = {}, options: RequestInit = {}) {
  const q = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => { if (v != null && v !== "") q.set(String(k), String(v)); });
  return apiCached<any>(endpoints.content.materials(q.toString() || undefined), options);
}
/** Один материал с источником: нужен странице встроенного режима и читалке. */
export async function getMaterial(id: string, options: RequestInit = {}) {
  return apiCached<any>(endpoints.content.material(id), options);
}
/** Отметить материал открытым — для подсказки «что ещё не открыто» в плане темы. */
export async function markMaterialOpened(materialId: string) {
  return api<any>(endpoints.content.materialOpen(materialId), { method: "POST", body: "{}" });
}
export async function listLectures(subject?: string, options: RequestInit = {}): Promise<any> {
  const q = subject ? `subject=${encodeURIComponent(subject)}` : "";
  return apiCached(endpoints.content.lectures(q || undefined), options) as any;
}
export async function getLecture(id: string): Promise<any> { return api(endpoints.content.lecture(id)) as any; }

/** Пропуск в конспекте: before + answer + after — дословная цитата из лекции. */
export type LectureClozeItem = { before: string; answer: string; after: string; hint: string };
export type LectureCloze = {
  lecture_id: string;
  items: LectureClozeItem[];
  cached: boolean;
  available: boolean;
  provider?: string;
  model?: string;
};
/** Кэш пропусков: мгновенно, без ИИ (пустой список — конспект ещё не собран). */
export async function getLectureCloze(id: string) {
  return api<LectureCloze>(endpoints.content.lectureCloze(id));
}
/** Сборка пропусков ИИ (кэшируется на сервере; лимит 12 генераций / 10 минут). */
export async function generateLectureCloze(id: string) {
  return api<LectureCloze>(endpoints.content.lectureCloze(id), { method: "POST", body: "{}", timeoutMs: 60000 });
}
export async function getLessonPlan(params: Record<string, unknown> = {}): Promise<any> {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v != null && v !== "") q.set(k, String(v)); });
  return api(endpoints.content.lessonPlan(q.toString() || undefined)) as any;
}
export async function listQuestions(params: Record<string, unknown> = {}): Promise<any> {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v != null && v !== "") q.set(k, String(v)); });
  // Флаг — только для teacher/admin (сервер отдаёт эталон по роли). Студенческий
  // запрос эталон не получает, поэтому клиенту нечего «включать» по умолчанию.
  if (!q.has("include_answer")) q.set("include_answer", "0");
  return api(endpoints.content.questions(q.toString())) as any;
}
export async function listQuestionSubjects(): Promise<any> { return api(endpoints.content.questionsSubjects()) as any; }
export async function listQuestionTopics(subjectId: string): Promise<any> { return api(endpoints.content.questionTopics(`subject_id=${encodeURIComponent(subjectId)}`)) as any; }
export async function getQuestion(id: string): Promise<any> { return api(endpoints.content.question(id)) as any; }
/** Тренировка по теме: вопросы без эталона (эталон приходит только после ответа). */
export async function listTopicPractice(params: {
  subject_id: string;
  /** Тема; не нужна для марафона по слабым (mode="weak"). */
  topic_id?: string;
  limit?: number;
  mode?: "new" | "all" | "weak";
}) {
  const q = new URLSearchParams({ subject_id: params.subject_id });
  if (params.topic_id) q.set("topic_id", params.topic_id);
  if (params.limit) q.set("limit", String(params.limit));
  if (params.mode) q.set("mode", params.mode);
  return api<any>(endpoints.content.questionPractice(q.toString()));
}
/** Ответ в тренировке: вердикт + эталон, состояние вопроса пишется на сервере. */
export async function answerPracticeQuestion(questionId: string, payload: { selected_indexes?: number[]; text?: string }) {
  return api<any>(endpoints.content.questionAnswer(), {
    method: "POST",
    body: JSON.stringify({ question_id: questionId, ...payload }),
  });
}
export async function reportQuestion(questionId: string, category: string, message = ""): Promise<any> { return api(endpoints.content.questionReport(questionId), { method: "POST", body: JSON.stringify({ reason: category, comment: message }) }) as any; }
/** У-773: предложить исправление вопроса — какое поле и на какое значение. */
export async function suggestQuestionFix(questionId: string, payload: { field: "text" | "option" | "answer" | "explanation"; optionIndex?: number; proposed: string; comment?: string }): Promise<any> { return api(endpoints.content.questionSuggestFix(questionId), { method: "POST", body: JSON.stringify(payload) }) as any; }
export async function listQuestionComments(questionId: string) { return api<any>(endpoints.content.questionComments(questionId)); }
export async function addQuestionComment(questionId: string, body: string) { return api<any>(endpoints.content.questionComments(questionId), { method: "POST", body: JSON.stringify({ body }) }); }
export async function deleteQuestionComment(commentId: string) { return api<any>(endpoints.content.questionComment(commentId), { method: "DELETE" }); }
/** Публичный changelog контента (У-792): что добавили в банк за последние недели. */
export async function getContentChangelog(weeks = 4) {
  // Публичная сводка меняется редко: кэш 60 с (как /subjects, /tests).
  return apiCached<any>(endpoints.content.contentChangelog(`weeks=${weeks}`));
}

/** «Вопрос дня» (У-793): один вопрос банка на главной; без кэша — меняется в полночь. */
export async function getQuestionOfDay(options: RequestInit = {}) {
  return api<any>(endpoints.content.questionOfDay(), options);
}
export async function getLectureMiniQuizQuestions(questionIds: string[], subjectId: string) {
  const ids = questionIds.filter(Boolean).join(",");
  if (!ids) return { ok: true as const, data: { items: [] }, requestId: "client" };
  return api<any>(endpoints.content.miniQuiz() + `?subject_id=${encodeURIComponent(subjectId)}&ids=${encodeURIComponent(ids)}`);
}
export async function checkLectureMiniQuizAnswer(questionId: string, selectedIndexes: number[], subjectId: string) {
  return api<any>(endpoints.content.miniQuizCheck(), {
    method: "POST",
    body: JSON.stringify({ question_id: questionId, selected_indexes: selectedIndexes, subject_id: subjectId })
  });
}
export async function getTrainerFeed(subject = "histology", specialty = "mbh", limit = 30, offset = 0) {
  const q = new URLSearchParams({ subject, specialty, limit: String(limit), offset: String(offset) });
  return api<any>(endpoints.content.trainersFeed(q.toString()));
}
/** FA6: личная статистика тренажёра — accuracy по карточке/теме и очередь ошибок. */
export async function getTrainerStats(options: RequestInit = {}) { return api<any>(endpoints.content.trainerFeedStats(), options); }

export async function getTrainerFeedCard(id: string) {
  const idKey = String(id);
  const userScope = currentUserScope();
  const cacheKey = userScope === null ? null : `${userScope}|${idKey}`;
  if (cacheKey) {
    const cached = trainerCardCache.get(cacheKey);
    if (cached) return { ok: true as const, data: { item: cached }, requestId: "cache" };
    const pending = trainerCardInflight.get(cacheKey);
    if (pending) return pending;
  }
  const promise = api<any>(endpoints.content.trainerFeedCard(idKey)).then((result) => {
    if (cacheKey && currentUserScope() === userScope && result.ok && result.data?.item) trainerCardCache.set(cacheKey, result.data.item);
    return result;
  }).finally(() => { if (cacheKey) trainerCardInflight.delete(cacheKey); });
  if (cacheKey) trainerCardInflight.set(cacheKey, promise);
  return promise;
}
/**
 * Ответ карточки тренажёра. Без сети уходит в офлайн-очередь и повторяется
 * позже с тем же `client_id`, поэтому повтор не создаёт второй ответ.
 */
export async function answerTrainerCard(payload: any) {
  return submitOrQueue<any>(endpoints.content.trainerFeedAnswer(), payload);
}

// ---- Attestations (colloquium / exam / credit / test / control) ----
export async function listAttestations(subjectSlug?: string, type?: string) {
  const q = new URLSearchParams();
  if (subjectSlug) q.set("subject_slug", subjectSlug);
  if (type) q.set("type", type);
  return api<any>(endpoints.content.attestations(q.toString() || undefined));
}
export async function getAttestation(subjectSlug: string, slug: string) { return api<any>(endpoints.content.attestation(subjectSlug, slug)); }
/** Ф3-02: подписи снимка с координатами — чтение открыто, запись admin/teacher. */
export async function getCaptionPoints(cardKey: string) {
  return api<any>(endpoints.diagnosticum.captionPoints(cardKey));
}
/** Заменяет набор подписей снимка целиком: новые точки, сдвинутые координаты, удалённые. */
export async function saveCaptionPoints(
  cardKey: string,
  points: Array<{ caption_text: string; x: number; y: number }>,
) {
  return api<any>(endpoints.diagnosticum.captionPoints(cardKey), {
    method: "PUT",
    body: JSON.stringify({ points }),
  });
}


/** «Задача до объяснения»: вопросы-крючки темы (без эталона). */
export async function listTopicHooks(topicId: string) {
  const q = new URLSearchParams({ topic_id: topicId });
  return api<any>(endpoints.content.questionHooks(q.toString()));
}


/** Уровни уверенности по теме: узнавание / воспроизведение / применение. */
export async function listTopicConfidence(topicId: string) {
  const q = new URLSearchParams({ topic_id: topicId });
  return api<any>(endpoints.content.questionConfidence(q.toString()));
}
