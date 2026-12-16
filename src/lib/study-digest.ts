/**
 * Персональная учебная сводка (пак 11, стр. 77).
 *
 * Одна чистая функция собирает ответ на вопрос «что мне делать сегодня» из тех
 * же данных, что уже есть у главной и «Учёбы»: следующий шаг, норма дня,
 * ближайшее занятие, задания, долги, слабые темы и карточки SRS.
 *
 * Сводка ничего не запрашивает и не хранит: сеть остаётся в хуках
 * (`useHomeDashboard`, `useStudyHub`), а правило приоритета проверяется тестом.
 * Один и тот же объект можно показать и на главной, и в «Учёбе» — вместо двух
 * разных пересказов одних данных (см. navigation-map.ts, стр. 76).
 */
import { pluralRu } from "@/lib/plural";

export type DigestNextStepKind = "start" | "marathon" | "practice" | "done" | "lab";

export type DigestNextStep = {
  kind: DigestNextStepKind;
  title: string;
  href?: string | null;
  questionCount?: number | null;
};

export type DigestHomework = {
  title: string;
  dueDate?: string | null;
  subject?: string | null;
  done?: boolean;
};

export type DigestWeakTopic = {
  title: string;
  wrong?: number | null;
  subject?: string | null;
};

export type DigestNextLesson = {
  title: string;
  subject?: string | null;
  startAt?: string | null;
  /** Через сколько минут начнётся; отрицательное значение — уже идёт. */
  startsInMinutes?: number | null;
};

export type DigestDaily = {
  target: number;
  answered: number;
  done?: boolean;
  streak?: number;
};

export type StudyDigestInput = {
  /** Локальная дата студента, YYYY-MM-DD. */
  today: string;
  nextStep?: DigestNextStep | null;
  daily?: DigestDaily | null;
  nextLesson?: DigestNextLesson | null;
  homeworks?: readonly DigestHomework[] | null;
  debts?: number | null;
  weakTopics?: readonly DigestWeakTopic[] | null;
  srsDue?: number | null;
  overall?: number | null;
  krDate?: string | null;
};

export type DigestActionId =
  | "homework"
  | "lesson-soon"
  | "next-step"
  | "srs"
  | "weak-topics"
  | "debts"
  | "daily-goal"
  | "empty";

export type DigestAction = {
  id: DigestActionId;
  /** Меньше — важнее; действия отсортированы по возрастанию. */
  priority: number;
  title: string;
  detail: string;
  href: string;
  reason: string;
};

export type StudyDigest = {
  date: string;
  headline: string;
  daysToKr: number | null;
  actions: DigestAction[];
  primary: DigestAction | null;
  counts: {
    dueToday: number;
    overdue: number;
    debts: number;
    weakTopics: number;
    srsDue: number;
  };
  progress: { answered: number; target: number; done: boolean } | null;
};

/** Занятие считается «скоро», если до него не больше трёх часов. */
export const LESSON_SOON_MINUTES = 180;

/** Разница в календарных днях между датами YYYY-MM-DD; null — дата битая. */
export function daysBetween(from: string | null | undefined, to: string | null | undefined): number | null {
  const a = parseDay(from);
  const b = parseDay(to);
  if (a == null || b == null) return null;
  return Math.round((b - a) / 86_400_000);
}

function parseDay(value: string | null | undefined): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || "").trim());
  if (!match) return null;
  const time = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isFinite(time) ? time : null;
}

/** Задание просрочено: срок раньше сегодняшнего дня и оно не закрыто. */
export function isOverdue(homework: DigestHomework, today: string): boolean {
  if (homework.done) return false;
  const diff = daysBetween(homework.dueDate, today);
  return diff != null && diff > 0;
}

/** Задание на сегодня: срок совпадает с сегодняшним днём и оно не закрыто. */
export function isDueToday(homework: DigestHomework, today: string): boolean {
  if (homework.done) return false;
  const diff = daysBetween(homework.dueDate, today);
  return diff === 0;
}

/** Куда ведёт «следующий шаг» по умолчанию, если сервер не дал action_url. */
export function nextStepHref(step: DigestNextStep): string {
  const explicit = String(step.href || "").trim();
  if (explicit.startsWith("/")) return explicit;
  if (step.kind === "done") return "/tests";
  if (step.kind === "lab") return "/labs";
  return "/practice";
}

function titles(list: readonly { title: string }[], limit = 3): string {
  const shown = list.slice(0, limit).map((item) => item.title).filter(Boolean);
  const rest = list.length - shown.length;
  return rest > 0 ? `${shown.join(" · ")} и ещё ${rest}` : shown.join(" · ");
}

function actionsWord(count: number): string {
  return pluralRu(count, ["задание", "задания", "заданий"]);
}

function buildHeadline(counts: StudyDigest["counts"], hasPrimary: boolean): string {
  const parts: string[] = [];
  if (counts.overdue > 0) parts.push(`просрочено ${counts.overdue}`);
  if (counts.dueToday > 0) parts.push(`на сегодня ${counts.dueToday}`);
  if (counts.debts > 0) parts.push(`${counts.debts} ${pluralRu(counts.debts, ["долг", "долга", "долгов"])}`);
  if (counts.weakTopics > 0) parts.push(`${counts.weakTopics} ${pluralRu(counts.weakTopics, ["слабая тема", "слабые темы", "слабых тем"])}`);
  if (counts.srsDue > 0) parts.push(`${counts.srsDue} ${pluralRu(counts.srsDue, ["карточка", "карточки", "карточек"])}`);
  if (!parts.length) return hasPrimary ? "На сегодня: одно главное действие" : "На сегодня всё закрыто";
  return `На сегодня: ${parts.join(", ")}`;
}

/**
 * Собирает персональную сводку. Действия детерминированы: одинаковый вход —
 * одинаковый порядок, поэтому сводку можно сравнивать в тесте и кэшировать.
 */
export function buildStudyDigest(input: StudyDigestInput): StudyDigest {
  const today = String(input.today || "").slice(0, 10);
  const homeworks = [...(input.homeworks ?? [])];
  const overdue = homeworks.filter((item) => isOverdue(item, today));
  const dueToday = homeworks.filter((item) => isDueToday(item, today));
  const weakTopics = [...(input.weakTopics ?? [])];
  const debts = Math.max(0, Math.trunc(Number(input.debts) || 0));
  const srsDue = Math.max(0, Math.trunc(Number(input.srsDue) || 0));
  const counts = {
    dueToday: dueToday.length,
    overdue: overdue.length,
    debts,
    weakTopics: weakTopics.length,
    srsDue,
  };

  const actions: DigestAction[] = [];

  if (overdue.length || dueToday.length) {
    const bits: string[] = [];
    if (overdue.length) bits.push(`просрочено ${overdue.length}`);
    if (dueToday.length) bits.push(`на сегодня ${dueToday.length}`);
    actions.push({
      id: "homework",
      priority: overdue.length ? 10 : 20,
      title: `Домашние задания: ${bits.join(", ")}`,
      detail: titles([...overdue, ...dueToday]),
      href: "/homework",
      reason: overdue.length
        ? "Срок уже прошёл — это первое, что стоит закрыть."
        : "Срок сегодня — задание нужно сдать до конца дня.",
    });
  }

  const lesson = input.nextLesson;
  const startsIn = lesson?.startsInMinutes;
  if (lesson && startsIn != null && Number.isFinite(startsIn) && startsIn <= LESSON_SOON_MINUTES && startsIn >= -60) {
    const when = startsIn < 0 ? "занятие уже идёт" : startsIn < 60 ? `через ${Math.max(1, Math.round(startsIn))} мин.` : `через ${Math.round(startsIn / 60)} ч.`;
    actions.push({
      id: "lesson-soon",
      priority: 25,
      title: `${startsIn < 0 ? "Идёт занятие" : "Скоро занятие"}: ${lesson.title}`,
      detail: [lesson.subject, when].filter(Boolean).join(" · "),
      href: "/schedule",
      reason: "До пары меньше трёх часов — проверьте место и материалы.",
    });
  }

  const step = input.nextStep;
  if (step && step.kind !== "done") {
    actions.push({
      id: "next-step",
      priority: 30,
      title: `Следующий шаг: ${step.title}`,
      detail: step.questionCount ? `${step.questionCount} ${pluralRu(step.questionCount, ["вопрос", "вопроса", "вопросов"])} в одном заходе` : "Подобрано по вашим ответам.",
      href: nextStepHref(step),
      reason: "Сервер уже посчитал самую полезную тему по профилю ответов.",
    });
  }

  if (srsDue > 0) {
    actions.push({
      id: "srs",
      priority: 50,
      title: `Карточки к повторению: ${srsDue}`,
      detail: "Интервальное повторение держит старые темы в памяти.",
      href: "/cards",
      reason: "Срок повторения наступил сегодня.",
    });
  }

  if (weakTopics.length) {
    actions.push({
      id: "weak-topics",
      priority: 55,
      title: `Слабые темы: ${weakTopics.length}`,
      detail: titles(weakTopics),
      href: "/progress",
      reason: "Темы с наибольшим числом ошибок — разбор окупается быстрее всего.",
    });
  }

  if (debts > 0) {
    actions.push({
      id: "debts",
      priority: 70,
      title: `Академические долги: ${debts}`,
      detail: "Долг закрывается отработкой или сдачей задания.",
      href: "/study#assignments",
      reason: "Долги влияют на допуск к аттестации.",
    });
  }

  const daily = input.daily;
  if (daily && daily.target > 0 && !(daily.done ?? daily.answered >= daily.target)) {
    const left = Math.max(0, daily.target - daily.answered);
    actions.push({
      id: "daily-goal",
      priority: 80,
      title: `Норма дня: ${daily.answered} из ${daily.target}`,
      detail: `Осталось ${left} ${pluralRu(left, ["ответ", "ответа", "ответов"])}${daily.streak ? ` · серия ${daily.streak} дн.` : ""}.`,
      href: "/study#today",
      reason: "Норма дня ещё не закрыта, а серия держится на ней.",
    });
  }

  actions.sort((a, b) => a.priority - b.priority);

  // Один адрес — одна карточка: если два повода ведут в одно место, остаётся важный.
  const seen = new Set<string>();
  const deduped = actions.filter((action) => {
    if (seen.has(action.href)) return false;
    seen.add(action.href);
    return true;
  });

  if (!deduped.length) {
    deduped.push({
      id: "empty",
      priority: 100,
      title: "На сегодня всё закрыто",
      detail: "Можно повторить карточки или разобрать тему в тренажёре.",
      href: "/practice",
      reason: "Обязательного на сегодня нет — свободное повторение по желанию.",
    });
  }

  const krDays = daysBetween(today, input.krDate);
  const progress = daily
    ? {
        answered: Math.max(0, Math.trunc(Number(daily.answered) || 0)),
        target: Math.max(0, Math.trunc(Number(daily.target) || 0)),
        done: daily.done ?? (Number(daily.answered) >= Number(daily.target) && Number(daily.target) > 0),
      }
    : null;
  if (progress && progress.target === 0) progress.done = Boolean(daily?.done);

  return {
    date: today,
    headline: buildHeadline(counts, deduped.length > 0 && deduped[0].id !== "empty"),
    daysToKr: krDays != null && krDays >= 0 ? krDays : null,
    actions: deduped,
    primary: deduped[0] ?? null,
    counts,
    progress,
  };
}

/** Короткая строка для карточки: «Следующий шаг · На сегодня: 1 задание, 2 долга». */
export function digestLine(digest: StudyDigest): string {
  const primary = digest.primary;
  if (!primary) return digest.headline;
  if (primary.id === "empty") return primary.title;
  return `${primary.title} · ${digest.headline.toLowerCase()}`;
}

/** Сколько заданий осталось сдать (всего незакрытых). */
export function openHomeworkCount(input: StudyDigestInput): number {
  const today = String(input.today || "").slice(0, 10);
  return [...(input.homeworks ?? [])].filter((item) => !item.done && (isOverdue(item, today) || isDueToday(item, today))).length;
}
