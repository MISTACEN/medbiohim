/**
 * У-801 «Learning Radar»: связывать ошибку с атомарным понятием, чтобы потом
 * подсветить его в проверенном источнике и запустить целевую тренировку.
 *
 * Чистая функция без сети: на вход — ошибки с topicKey/тегами и список
 * понятий; на выходе — ранжированный список понятий для тренировки.
 */

export type RadarError = {
  questionId: string;
  topicKey?: string | null;
  tags?: readonly string[] | null;
};

export type RadarConcept = {
  id: string;
  title: string;
  topicKey?: string | null;
  /** Адрес понятия в проверенном источнике/лекции (якорь внутри страницы). */
  lectureAnchor?: string | null;
  /** Синонимы понятия: вхождение любого из них в теги ошибки связывает их. */
  synonyms?: readonly string[] | null;
};

export type RadarEntry = {
  conceptId: string;
  title: string;
  lectureAnchor: string | null;
  /** Вопросы, чьи ошибки указывают на это понятие. */
  questionIds: string[];
  /** Сколько ошибок указывает на понятие — по нему сортируем список. */
  priority: number;
};

function norm(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

function errorTopics(error: RadarError): string[] {
  const out = new Set<string>();
  const single = norm(error.topicKey);
  if (single) out.add(single);
  for (const tag of error.tags ?? []) {
    const value = norm(tag);
    if (value) out.add(value);
  }
  return [...out];
}

function conceptKeys(concept: RadarConcept): string[] {
  const out = new Set<string>();
  const topic = norm(concept.topicKey);
  if (topic) out.add(topic);
  for (const synonym of concept.synonyms ?? []) {
    const value = norm(synonym);
    if (value) out.add(value);
  }
  return [...out];
}

/**
 * Сопоставляет ошибки с понятиями: точное совпадение topicKey или вхождение
 * синонима понятия в теги ошибки. Приоритет — число ошибок на понятие;
 * при равенстве первый в списке понятий. Понятия без ошибок не возвращаются.
 */
export function radarForErrors({
  errors,
  concepts,
}: {
  errors: readonly RadarError[];
  concepts: readonly RadarConcept[];
}): RadarEntry[] {
  const byConcept = new Map<string, { concept: RadarConcept; questionIds: string[] }>();

  for (const concept of concepts ?? []) {
    const id = String(concept?.id ?? "").trim();
    if (!id) continue;
    byConcept.set(id, { concept, questionIds: [] });
  }

  for (const error of errors ?? []) {
    const questionId = String(error?.questionId ?? "").trim();
    if (!questionId) continue;
    const topics = errorTopics(error);
    if (topics.length === 0) continue;

    for (const [, entry] of byConcept) {
      const keys = conceptKeys(entry.concept);
      const hit = keys.some((key) => topics.includes(key));
      if (hit && !entry.questionIds.includes(questionId)) entry.questionIds.push(questionId);
    }
  }

  const order = new Map((concepts ?? []).map((c, index) => [String(c?.id ?? ""), index]));
  const entries: RadarEntry[] = [];
  for (const [conceptId, { concept, questionIds }] of byConcept) {
    if (questionIds.length === 0) continue;
    entries.push({
      conceptId,
      title: String(concept.title ?? "").trim() || conceptId,
      lectureAnchor: concept.lectureAnchor ? String(concept.lectureAnchor) : null,
      questionIds,
      priority: questionIds.length,
    });
  }

  entries.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return (order.get(a.conceptId) ?? 0) - (order.get(b.conceptId) ?? 0);
  });
  return entries;
}

/**
 * Ссылка на целевую тренировку: подготовка по теме с якорем на понятие.
 * `?topic=` читает страница подготовки; `concept` уточняет подсветку.
 */
export function targetedPracticeHref(topicKey: string, conceptId: string): string {
  const topic = String(topicKey ?? "").trim();
  const concept = String(conceptId ?? "").trim();
  const params = new URLSearchParams();
  if (topic) params.set("topic", topic);
  if (concept) params.set("concept", concept);
  const query = params.toString();
  return `/tests/preparation${query ? `?${query}` : ""}`;
}
