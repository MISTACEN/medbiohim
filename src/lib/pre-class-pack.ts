/**
 * У-783 «Подборка перед занятием»: за день до занятия собрать до 20 вопросов
 * по его теме. Чистая логика без сети и без ИИ — её же переиспользует
 * `PreClassPackCard`, а страница расписания только передаёт данные.
 */

export type PreClassQuestion = {
  id: string;
  /** Тема вопроса: одиночный ключ (`topicKey`/`topic_key`) или список (`topics`). */
  topicKey?: string | null;
  topic_key?: string | null;
  topics?: readonly string[] | null;
  /** Текст вопроса — для списка в карточке (необязателен). */
  text?: string | null;
};

export type PreClassLesson = {
  /** Дата занятия в формате YYYY-MM-DD. */
  date: string;
  /** Тема/предмет занятия — идёт в заголовок. */
  subject: string;
  /** Ключи тем занятия (например, «3.5», «3.6»). */
  topicKeys?: readonly string[] | null;
};

export type PreClassPack = {
  /** Занятие в ближайшие 1–2 дня (вчера-сегодня ещё не считается). */
  due: boolean;
  /** id вопросов по теме, не больше 20, в исходном порядке банка. */
  picks: string[];
  title: string;
  /** Понятный текст, если подборка пуста (нет тем или нет вопросов). */
  emptyReason?: string;
};

export type BuildPreClassPackInput = {
  lesson: PreClassLesson;
  questions: readonly PreClassQuestion[];
  /** Текущий момент: дата/строка; по умолчанию — сейчас. */
  now?: Date | string;
  limit?: number;
};

export const PRE_CLASS_LIMIT = 20;

function toYmd(value: Date | string | undefined): string | null {
  if (value === undefined) return toYmd(new Date());
  if (typeof value === "string") {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
    if (match) return `${match[1]}-${match[2]}-${match[3]}`;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : toYmd(parsed);
  }
  if (Number.isNaN(value.getTime())) return null;
  const y = value.getFullYear();
  const m = String(value.getMonth() + 1).padStart(2, "0");
  const d = String(value.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Разница в календарных днях между двумя YYYY-MM-DD (без влияния часового пояса). */
function daysBetween(fromYmd: string, toYmdValue: string): number | null {
  const from = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromYmd);
  const to = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toYmdValue);
  if (!from || !to) return null;
  const a = Date.UTC(Number(from[1]), Number(from[2]) - 1, Number(from[3]));
  const b = Date.UTC(Number(to[1]), Number(to[2]) - 1, Number(to[3]));
  return Math.round((b - a) / 86_400_000);
}

function normalizeKey(value: unknown): string {
  return String(value ?? "").trim();
}

function questionTopics(question: PreClassQuestion): string[] {
  const out: string[] = [];
  const single = normalizeKey(question.topicKey ?? question.topic_key);
  if (single) out.push(single);
  if (Array.isArray(question.topics)) {
    for (const key of question.topics) {
      const value = normalizeKey(key);
      if (value) out.push(value);
    }
  }
  return out;
}

/**
 * Собирает подборку перед занятием.
 *
 * `due` включается, когда до занятия 1–2 календарных дня. Вопросы берутся
 * только по `topicKeys` занятия (совпадение хотя бы одного ключа), без
 * повторов id, не больше `limit` (по умолчанию 20). Порядок — как в банке.
 */
export function buildPreClassPack({
  lesson,
  questions,
  now,
  limit = PRE_CLASS_LIMIT,
}: BuildPreClassPackInput): PreClassPack {
  const subject = normalizeKey(lesson?.subject) || "занятие";
  const title = `Подготовка к занятию: ${subject}`;
  const max = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : PRE_CLASS_LIMIT;

  const today = toYmd(now);
  const lessonDay = toYmd(String(lesson?.date ?? ""));
  const diff = today && lessonDay ? daysBetween(today, lessonDay) : null;
  const due = diff !== null && diff >= 1 && diff <= 2;

  const topicKeys = new Set(
    Array.from(lesson?.topicKeys ?? []).map(normalizeKey).filter(Boolean),
  );
  if (topicKeys.size === 0) {
    return { due, picks: [], title, emptyReason: "У занятия не указаны темы — подборку собрать не из чего." };
  }

  const picks: string[] = [];
  const seen = new Set<string>();
  for (const question of questions ?? []) {
    const id = normalizeKey(question?.id);
    if (!id || seen.has(id)) continue;
    const topics = questionTopics(question);
    if (!topics.some((key) => topicKeys.has(key))) continue;
    seen.add(id);
    picks.push(id);
    if (picks.length >= max) break;
  }

  if (picks.length === 0) {
    return { due, picks, title, emptyReason: "В банке пока нет вопросов по теме этого занятия." };
  }
  return { due, picks, title };
}

/** Минимальная длина слова из темы занятия, по которому ищем совпадение. */
function topicTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/ё/g, "е")
    .split(/[^a-zа-я0-9]+/i)
    .filter((word) => word.length >= 4);
}

/**
 * Подбирает справочную тему предмета под неделю плана: в ответе lesson-plan
 * нет topic_id, поэтому сверяем слова лекции/практики/названия с названиями тем.
 * Возвращает id темы с наибольшим числом совпадающих значимых слов (≥1 слово).
 */
export function matchLessonTopic(
  lesson: { lecture?: string | null; practice?: string | null; title?: string | null } | null | undefined,
  topics: ReadonlyArray<{ id: string; title: string }>,
): string | null {
  if (!lesson) return null;
  const source = topicTokens([lesson.lecture, lesson.practice, lesson.title].filter(Boolean).join(" "));
  if (!source.length) return null;
  let bestId: string | null = null;
  let bestScore = 0;
  for (const topic of topics ?? []) {
    const id = String(topic?.id || "").trim();
    if (!id) continue;
    const titleTokens = topicTokens(String(topic.title || ""));
    const score = titleTokens.filter((word) => source.includes(word)).length;
    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }
  return bestScore >= 1 ? bestId : null;
}
