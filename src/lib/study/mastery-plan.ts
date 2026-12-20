/**
 * Строки «Плана отработки» на /study — из мастерства после последнего полного теста.
 *
 * Источник — `GET /progress/mastery` (workers/api/src/lib/mastery.ts): сервер уже
 * посчитал по вопросам последнего полного прогона, сколько раз студент ошибался,
 * какая серия верных набрана и что ещё открыто. Здесь только представление:
 * порядок, текст причины и действие. Второй модели мастерства не заводим и
 * ничего не пересчитываем из попыток на клиенте.
 *
 * Правило владельца: план — это трек исправления. Пока по месту нет серии
 * верных подряд, оно в плане; после серии — уходит в «Закрыто ✓». Сортировка —
 * по числу ошибок и давности, а не по порядку тем учебного плана.
 */
import { topicTestHref } from "@/lib/learning/topicLinks";
import type { MasteryStats } from "@/lib/mastery-levels";

/** Серия верных подряд, закрывающая вопрос. Зеркало серверного MASTERED_STREAK. */
export const MASTERED_STREAK = 2;

export type MasteryQueueItem = {
  question_id?: string | null;
  topic_id?: string | null;
  topic_title?: string | null;
  prompt?: string | null;
  from_source?: boolean;
  wrong?: number;
  correct?: number;
  streak?: number;
  last_correct?: boolean | null;
  last_answered_at?: string | null;
  last_error_at?: string | null;
  days_since?: number | null;
  reason?: string | null;
  priority?: number;
};

export type MasteryTopic = {
  topic_id?: string | null;
  title?: string | null;
  percent?: number | null;
  error_share?: number | null;
  answered?: number;
  correct?: number;
  wrong?: number;
  questions_in_source?: number;
  weak_open?: number;
  closed?: number;
  mastered?: number;
  last_answered_at?: string | null;
  last_error_at?: string | null;
};

/** Ответ /progress/mastery — только те поля, которые читает план. */
export type StudyMastery = {
  generated_at?: string;
  subject?: { id?: string | null; slug?: string | null; name?: string | null } | null;
  source_attempt_id?: string | null;
  since?: string | null;
  source_kind?: "full_test" | "latest_attempt" | "none" | string;
  source_test?: {
    id?: string | null;
    title?: string | null;
    percent?: number | null;
    questions?: number | null;
  } | null;
  summary?: Record<string, unknown>;
  topics?: MasteryTopic[];
  plan?: Array<{
    topic_id?: string | null;
    title?: string | null;
    why?: string | null;
    action?: string | null;
    percent?: number | null;
    error_share?: number | null;
    last_attempt_at?: string | null;
  }>;
  queue?: MasteryQueueItem[];
};

export type StudyPlanRowKind = "repair" | "closed" | "fallback";

export type StudyPlanRow = {
  key: string;
  kind: StudyPlanRowKind;
  title: string;
  reason: string;
  meta: string | null;
  href: string;
  /** Пустая строка — у закрытой строки действия нет. */
  actionLabel: string;
  errors: number;
  /** Уровень освоения вопроса (У-800) — только у строк-вопросов из очереди. */
  stats?: MasteryStats | null;
};

export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.trunc(n));
  const tail10 = abs % 10;
  const tail100 = abs % 100;
  if (tail10 === 1 && tail100 !== 11) return one;
  if (tail10 >= 2 && tail10 <= 4 && (tail100 < 12 || tail100 > 14)) return few;
  return many;
}

/** «2026-12-05T…» → «05.12.2026». Без Intl: SSR и клиент совпадают. */
export function ruDate(iso: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  if (!match) return "";
  return `${match[3]}.${match[2]}.${match[1]}`;
}

export function shortPrompt(prompt: string | null | undefined): string {
  const text = String(prompt || "").replace(/\s+/g, " ").trim();
  if (!text) return "Слабый вопрос";
  return text.length > 90 ? `${text.slice(0, 87).trimEnd()}…` : text;
}

/** Причина: сколько раз ошибался и сколько верных подряд уже есть. */
export function reasonForQuestion(item: MasteryQueueItem): string {
  const errors = Math.trunc(Number(item.wrong) || 0);
  if (errors <= 0) return "не отвечен после полного теста → отработка";
  const errorsText = `ошибся ${errors} ${plural(errors, "раз", "раза", "раз")}`;
  const streak = Math.max(0, Math.trunc(Number(item.streak) || 0));
  if (streak > 0) {
    return `${errorsText}, серия ${streak} из ${MASTERED_STREAK} → отработка`;
  }
  return `${errorsText} → отработка`;
}

/** Куда ведёт действие: тест по теме → тесты предмета → общий список тестов. */
export function actionFor(input: {
  subjectSlug?: string | null;
  topicId?: string | null;
}): { label: string; href: string } {
  if (input.subjectSlug && input.topicId) {
    return { label: "Отработать", href: topicTestHref(input.subjectSlug, input.topicId) };
  }
  if (input.subjectSlug) {
    return { label: "Прогнать тест", href: `/subjects/${encodeURIComponent(input.subjectSlug)}?tab=tests` };
  }
  return { label: "К тестам", href: "/tests" };
}

export const FALLBACK_ROW: StudyPlanRow = {
  key: "study-plan-fallback",
  kind: "fallback",
  title: "Пройди полный тест по предмету",
  reason: "он покажет, что чинить",
  meta: null,
  href: "/tests",
  actionLabel: "К тестам",
  errors: 0,
};

/**
 * Строки плана.
 *
 * Порядок: больше ошибок — выше; при равенстве — то, что дольше не трогали.
 * Закрытые места (серия верных набрана) — отдельным свёрнутым списком.
 * Нет полного теста — одна честная строка «пройди полный тест».
 */
export function buildStudyPlanRows(
  mastery: StudyMastery | null | undefined,
  options: { subjectSlug?: string | null } = {},
): { open: StudyPlanRow[]; closed: StudyPlanRow[]; fallback: boolean } {
  const slug = options.subjectSlug ?? mastery?.subject?.slug ?? null;
  const queue = Array.isArray(mastery?.queue) ? mastery.queue : [];
  const topics = Array.isArray(mastery?.topics) ? mastery.topics : [];
  const sourceKind = String(mastery?.source_kind || "none");

  const days = new Map<string, number>();
  for (const item of queue) {
    if (item?.question_id) days.set(String(item.question_id), Number(item.days_since) || 0);
  }
  const rows: StudyPlanRow[] = queue
    .filter((item) => Boolean(item && item.question_id))
    .map((item, index) => {
      const action = actionFor({ subjectSlug: slug, topicId: item.topic_id ?? null });
      const wrong = Math.max(0, Math.trunc(Number(item.wrong) || 0));
      const correct = Math.max(0, Math.trunc(Number(item.correct) || 0));
      const streak = Math.max(0, Math.trunc(Number(item.streak) || 0));
      return {
        key: String(item.question_id || `q-${index}`),
        kind: "repair" as const,
        title: shortPrompt(item.prompt),
        reason: reasonForQuestion(item),
        meta: item.topic_title || null,
        href: action.href,
        actionLabel: action.label,
        errors: Math.trunc(Number(item.wrong) || 0),
        // У-800: статистика вопроса из очереди сервера (верных/неверных/серия) —
        // из неё `LevelPill` честно считает уровень, ничего не досочиняя.
        stats: { attempts: correct + wrong, correct, streak },
      };
    })
    .sort((a, b) => {
      // Больше ошибок — выше; при равенстве — то, что дольше не трогали.
      if (b.errors !== a.errors) return b.errors - a.errors;
      return (days.get(b.key) ?? 0) - (days.get(a.key) ?? 0) || a.title.localeCompare(b.title);
    });

  const closed: StudyPlanRow[] = topics
    .filter((topic) => Number(topic.closed) > 0)
    .map((topic, index) => {
      const action = actionFor({ subjectSlug: slug, topicId: topic.topic_id ?? null });
      const total = Math.max(Number(topic.questions_in_source) || 0, Number(topic.closed) || 0);
      const count = Math.max(1, Math.trunc(Number(topic.closed) || 0));
      return {
        key: String(topic.topic_id || `topic-${index}`),
        kind: "closed" as const,
        title: `Тема: ${String(topic.title || "без названия")}`,
        reason: total
          ? `закрыто ${count} из ${total} ${plural(total, "вопроса", "вопросов", "вопросов")} ✓`
          : `закрыто ${count} ${plural(count, "вопрос", "вопроса", "вопросов")} ✓`,
        meta: null,
        href: action.href,
        actionLabel: "",
        errors: 0,
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title));

  if (!rows.length && !closed.length) {
    // Полный тест был, а слабых мест не осталось: честно показываем «закрыто»,
    // а не отправляем проходить его заново.
    if (sourceKind === "full_test") {
      const percent = Number(mastery?.source_test?.percent);
      return {
        open: [],
        closed: [{
          key: "study-plan-done",
          kind: "closed",
          title: "Слабых мест нет — полный тест пройден",
          reason: Number.isFinite(percent) ? `тест пройден на ${Math.round(percent)}% → закрыто ✓` : "ошибок нет → закрыто ✓",
          meta: null,
          href: slug ? `/subjects/${encodeURIComponent(slug)}?tab=tests` : "/tests",
          actionLabel: "",
          errors: 0,
        }],
        fallback: false,
      };
    }
    const noFull = sourceKind !== "full_test";
    return {
      open: [
        {
          ...FALLBACK_ROW,
          reason: noFull && sourceKind === "latest_attempt"
            ? "последняя попытка была не полной — полный прогон покажет все слабые места"
            : FALLBACK_ROW.reason,
          href: slug ? `/subjects/${encodeURIComponent(slug)}?tab=tests` : FALLBACK_ROW.href,
        },
      ],
      closed: [],
      fallback: true,
    };
  }

  return { open: rows, closed, fallback: false };
}
