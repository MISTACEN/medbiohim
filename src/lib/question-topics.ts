/**
 * Группировка вопросов банка по темам для «полного прохода».
 *
 * Сервер отдаёт у каждого вопроса `topic_title`, но список вопросов плоский и
 * темы в нём могут чередоваться. Полный проход показывает тему текущего
 * вопроса («тема 2 из 5») и умеет прыгать к первой неотвеченной задаче темы,
 * поэтому плоский список один раз раскладывается в группы с индексами.
 *
 * Хелпер чистый (без React и сети) — им пользуются и раннер, и карточка КР.
 */

/** Вопросы без темы собираются в одну группу и идут в конце. */
export const UNTITLED_TOPIC = "Без темы";

export type TopicGroup<T> = {
  /** Название темы как пришло с сервера (или «Без темы»). */
  title: string;
  /** Вопросы темы в порядке появления в общем списке. */
  questions: T[];
  /** Позиции вопросов темы в общем списке (для перехода и прогресса). */
  indexes: number[];
  /** Индекс первого вопроса темы в общем списке. */
  startIndex: number;
  /** Сколько вопросов в теме. */
  count: number;
};

type TopicQuestion = { topic_title?: string | null; topic_id?: string | null };

/**
 * Раскладывает вопросы на темы в порядке первого появления темы.
 * Вопросы без `topic_title` попадают в «Без темы» в конце списка.
 */
export function groupQuestionsByTopic<T extends TopicQuestion>(
  questions: readonly T[] | null | undefined,
): TopicGroup<T>[] {
  if (!Array.isArray(questions) || questions.length === 0) return [];

  const groups = new Map<string, TopicGroup<T>>();
  questions.forEach((question, index) => {
    const title = String(question?.topic_title ?? "").trim() || UNTITLED_TOPIC;
    const existing = groups.get(title);
    if (existing) {
      existing.questions.push(question);
      existing.indexes.push(index);
      existing.count += 1;
      return;
    }
    groups.set(title, { title, questions: [question], indexes: [index], startIndex: index, count: 1 });
  });

  const ordered = [...groups.values()];
  const untitled = ordered.filter((group) => group.title === UNTITLED_TOPIC);
  return [...ordered.filter((group) => group.title !== UNTITLED_TOPIC), ...untitled];
}

export type TopicPosition<T> = {
  /** 0-based индекс текущей темы; -1 — вопрос вне групп. */
  index: number;
  /** Всего тем. */
  total: number;
  group: TopicGroup<T> | null;
};

/** Какая тема соответствует вопросу с индексом `questionIndex`. */
export function topicPosition<T>(
  groups: readonly TopicGroup<T>[],
  questionIndex: number,
): TopicPosition<T> {
  const total = groups.length;
  if (!Number.isFinite(questionIndex) || questionIndex < 0) return { index: -1, total, group: null };
  for (let index = 0; index < groups.length; index += 1) {
    if (groups[index].indexes.includes(questionIndex)) {
      return { index, total, group: groups[index] };
    }
  }
  return { index: -1, total, group: null };
}

/**
 * Позиция в общем списке для перехода по теме: первый неотвеченный вопрос,
 * а если тема пройдена — её первый вопрос. -1, если тема пустая.
 */
export function firstUnansweredInTopic<T extends { id: string }>(
  group: TopicGroup<T> | null | undefined,
  isAnswered: (question: T) => boolean,
): number {
  if (!group || group.indexes.length === 0) return -1;
  const offset = group.questions.findIndex((question) => !isAnswered(question));
  return group.indexes[offset === -1 ? 0 : offset];
}

/** Сколько вопросов темы уже отвечено — для прогресса «3/12». */
export function topicAnswered<T extends { id: string }>(
  group: TopicGroup<T>,
  isAnswered: (question: T) => boolean,
): number {
  return group.questions.reduce((sum, question) => sum + (isAnswered(question) ? 1 : 0), 0);
}

/** Группа так, как её отдаёт сервер подготовки: `[{title, question_ids}]`. */
export type ServerTopicGroup = {
  topic_id?: string | null;
  title?: string | null;
  topic_title?: string | null;
  question_ids?: string[] | null;
};

/**
 * Группы с сервера → те же `TopicGroup`, что считает клиент. Возвращает null,
 * если сервер групп не прислал или ни один id не совпал с вопросами сессии:
 * тогда вызывающая сторона раскладывает список сама по `topic_title`.
 */
export function groupsFromServer<T extends { id: string }>(
  groups: readonly ServerTopicGroup[] | null | undefined,
  questions: readonly T[] | null | undefined,
): TopicGroup<T>[] | null {
  if (!Array.isArray(groups) || !groups.length) return null;
  if (!Array.isArray(questions) || !questions.length) return null;

  const byId = new Map(questions.map((question, index) => [String(question.id), index]));
  const result: TopicGroup<T>[] = [];
  for (const group of groups) {
    const rawIds = group?.question_ids;
    const ids: string[] = Array.isArray(rawIds) ? rawIds.map((id: string) => String(id)) : [];
    const indexes = ids
      .map((id) => byId.get(id))
      .filter((index): index is number => index != null)
      .sort((a: number, b: number) => a - b);
    if (!indexes.length) continue;
    const title = String(group?.title ?? group?.topic_title ?? "").trim() || UNTITLED_TOPIC;
    result.push({
      title,
      questions: indexes.map((index) => questions[index]),
      indexes,
      startIndex: indexes[0],
      count: indexes.length,
    });
  }
  return result.length ? result : null;
}
