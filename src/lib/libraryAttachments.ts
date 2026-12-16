/**
 * Привязка файлов библиотеки к предметам, темам и занятиям (стр. 92).
 *
 * Файл может быть отнесён к предмету (физиология), теме плана (Кровообращение)
 * и конкретному занятию (Неделя 8–9 · Сердце). Раньше привязка жила как
 * вольный текст в карточке, поэтому один и тот же предмет записывался как
 * «Физиология», «физиология» и «physiology», а тема — в трёх вариантах
 * написания, и фильтр их не собирал.
 *
 * Здесь — нормализация и валидация привязки одним модулем, без импортов:
 *  - subject: человекочитаемое имя + slug (обязательна пара или ничего);
 *  - topic/lesson: свободный текст, но нормализованный (обрезка, регистр
 *    первой буквы, схлопывание пробелов) и с ограничением длины;
 *  - ключ привязки `subject/topic/lesson` — детерминированный, одинаковый
 *    для вариантов записи, чтобы grouping и фильтр не расходились.
 *
 * Серверные таблицы не трогаются: это клиентская нормализация для карточек,
 * фильтров и будущей черновой миграции.
 */

/** Лимиты полей привязки — согласованы с лимитами БД (text с check). */
export const ATTACHMENT_SUBJECT_MAX = 120;
export const ATTACHMENT_SLUG_MAX = 80;
export const ATTACHMENT_TOPIC_MAX = 200;
export const ATTACHMENT_LESSON_MAX = 200;

export type FileAttachment = {
  /** Человекочитаемое имя предмета; null — файл без предмета. */
  subject: string | null;
  /** Slug предмета, например "physiology"; null — без предмета. */
  subjectSlug: string | null;
  /** Тема плана: «Кровообращение». null — без темы. */
  topic: string | null;
  /** Занятие: «Неделя 8–9 · Сердце». null — без занятия. */
  lesson: string | null;
};

/** Пустая привязка: файл ни к чему не привязан. */
export function emptyAttachment(): FileAttachment {
  return { subject: null, subjectSlug: null, topic: null, lesson: null };
}

/** Общая нормализация текста: пробелы, регистр, служебные символы. */
export function normalizeAttachmentText(value: unknown, max: number): string | null {
  const text = String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
  if (!text) return null;
  return text;
}

/** Slug: латиница/цифры/дефис, нижний регистр — как в subjects.slug. */
export function normalizeAttachmentSlug(value: unknown): string | null {
  const slug = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, ATTACHMENT_SLUG_MAX);
  return slug || null;
}

/** Первая буква — заглавная, если это буква: «кровообращение» → «Кровообращение». */
function titleCase(text: string): string {
  const first = text.charAt(0);
  const upper = first.toLocaleUpperCase("ru");
  return upper === first ? text : upper + text.slice(1);
}

/**
 * Нормализует сырую привязку из любого источника (форма, сервер, localStorage):
 *  - slug хранится всегда (это ключ фильтров и группировки); человекочитаемое
 *    имя предмета хранится только вместе со slug, чтобы в интерфейсе не
 *    появлялись предметы, которые нельзя выбрать фильтром;
 *  - тема/занятие: пробелы схлопываются, первая буква — заглавная;
 *  - пустые строки → null.
 */
export function normalizeAttachment(input: Partial<FileAttachment> | null | undefined): FileAttachment {
  const subject = normalizeAttachmentText(input?.subject, ATTACHMENT_SUBJECT_MAX);
  const subjectSlug = normalizeAttachmentSlug(input?.subjectSlug);
  return {
    subject: subject && subjectSlug ? subject : null,
    subjectSlug,
    topic: normalizeAttachmentText(titleCase(normalizeAttachmentText(input?.topic, ATTACHMENT_TOPIC_MAX) ?? ""), ATTACHMENT_TOPIC_MAX),
    lesson: normalizeAttachmentText(titleCase(normalizeAttachmentText(input?.lesson, ATTACHMENT_LESSON_MAX) ?? ""), ATTACHMENT_LESSON_MAX),
  };
}

/** Ключ привязки: `subjectSlug/topic/lesson` — позиции сохраняются (пустые
 * части дают пустой сегмент), регистр темы и занятия не влияет. Два файла с
 * «Физиология» и «физиология» и одной темой получают один ключ. */
export function attachmentKey(attachment: Partial<FileAttachment> | null | undefined): string {
  const normalized = normalizeAttachment(attachment);
  const parts = [
    normalized.subjectSlug ?? "",
    normalized.topic ? normalized.topic.toLowerCase() : "",
    normalized.lesson ? normalized.lesson.toLowerCase() : "",
  ];
  const key = parts.map((part) => part.replace(/\/+/g, "∕")).join("/");
  return key.replace(/^\/+|\/+$/g, "");
}

/** Файл совпадает с фильтром привязки: незаполненный фильтр не сужает. */
export type AttachmentFilter = Partial<Pick<FileAttachment, "subjectSlug" | "topic" | "lesson">>;

export function attachmentMatches(
  attachment: Partial<FileAttachment> | null | undefined,
  filter: AttachmentFilter | null | undefined,
): boolean {
  const normalized = normalizeAttachment(attachment);
  const f = filter ?? {};
  if (f.subjectSlug) {
    if (!normalized.subjectSlug || normalized.subjectSlug !== normalizeAttachmentSlug(f.subjectSlug)) return false;
  }
  if (f.topic) {
    const wanted = String(f.topic).trim().toLowerCase();
    if (!normalized.topic || !normalized.topic.toLowerCase().includes(wanted)) return false;
  }
  if (f.lesson) {
    const wanted = String(f.lesson).trim().toLowerCase();
    if (!normalized.lesson || !normalized.lesson.toLowerCase().includes(wanted)) return false;
  }
  return true;
}

/**
 * Группировка файлов по привязке: предмет → темы → занятия. Возвращает
 * отсортированное по-русски дерево только из непустых привязок; файлы без
 * предмета попадают в группу «Без предмета».
 */
export type AttachmentGroup = {
  key: string;
  subject: string;
  subjectSlug: string | null;
  topics: Array<{ key: string; topic: string; lessons: string[] }>;
  count: number;
};

export function groupByAttachment<T extends { attachment?: Partial<FileAttachment> | null; title?: string }>(
  files: readonly T[],
): AttachmentGroup[] {
  const bySubject = new Map<string, { label: string; slug: string | null; topics: Map<string, { topic: string; lessons: Set<string> }> }>();
  for (const file of files) {
    const normalized = normalizeAttachment(file?.attachment ?? null);
    const subjectLabel = normalized.subject ?? "Без предмета";
    const subjectKey = normalized.subjectSlug ?? "";
    if (!bySubject.has(subjectKey)) {
      bySubject.set(subjectKey, { label: subjectLabel, slug: normalized.subjectSlug, topics: new Map() });
    }
    const bucket = bySubject.get(subjectKey)!;
    if (!normalized.topic) continue;
    const topicKey = normalized.topic.toLowerCase();
    if (!bucket.topics.has(topicKey)) bucket.topics.set(topicKey, { topic: normalized.topic, lessons: new Set() });
    if (normalized.lesson) bucket.topics.get(topicKey)!.lessons.add(normalized.lesson);
  }

  return [...bySubject.entries()]
    .map(([key, bucket]) => {
      const topics = [...bucket.topics.values()]
        .sort((a, b) => a.topic.localeCompare(b.topic, "ru"))
        .map((entry) => ({
          key: `${key}/${entry.topic.toLowerCase()}`,
          topic: entry.topic,
          lessons: [...entry.lessons].sort((a, b) => a.localeCompare(b, "ru")),
        }));
      return {
        key: key || "none",
        subject: bucket.label,
        subjectSlug: bucket.slug,
        topics,
        count: topics.length,
      };
    })
    .sort((a, b) => a.subject.localeCompare(b.subject, "ru"));
}
