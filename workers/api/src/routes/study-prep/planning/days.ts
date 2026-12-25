import { WEAK_PERCENT } from "./constants";
import type { PrepTopic, PrepItem, PrepDay } from "./types";
import { addDays, diffDays, fmtDay } from "./dates";
import { masteryWhy, studyHref } from "./topics";

/** Ссылка на вкладку предмета с параметрами (тема, автозапуск тренировки). */
function subjectTabHref(subjectSlug: string | null, tab: string, params: Record<string, string> = {}): string {
  if (!subjectSlug) return tab === "tests" || tab === "practice" ? "/tests" : "/study";
  const query = new URLSearchParams({ tab, ...params });
  return `/subjects/${encodeURIComponent(subjectSlug)}?${query.toString()}`;
}

/** Разбор темы: отработка по вопросам этой темы (а не общий список). */
function topicPracticeHref(subjectSlug: string | null, topic: PrepTopic): string {
  if (subjectSlug && topic.topic_id) return subjectTabHref(subjectSlug, "practice", { topic: topic.topic_id });
  return studyHref(subjectSlug, "plan");
}

/** Тест по теме: банки темы + автозапуск первой тренировки. */
function topicTestHref(subjectSlug: string | null, topic: PrepTopic): string {
  if (subjectSlug && topic.topic_id) return subjectTabHref(subjectSlug, "tests", { topic: topic.topic_id, start: "1" });
  return subjectSlug ? studyHref(subjectSlug, "tests") : "/tests";
}

/** Состав аттестации из site_content: что показывать в плане и куда вести. */
export type PlanAttestation = {
  slug: string;
  title: string;
  stages_count: number;
  tests_count: number;
  tasks_count: number;
  pass_score: number | null;
  test_id: string | null;
};

/** Оценка минут на шаг плана: правится в одном месте вместе с бюджетом дня. */
export function estimateMinutes(kind: string): number {
  if (kind === "srs") return 20;
  if (kind === "test") return 10;
  if (kind === "cards") return 10;
  return 15; // plan / attestation_stage и другие разборы
}

/** Дневной бюджет по умолчанию (минуты): границы совпадают с миграцией study_plans.daily_minutes. */
export const DEFAULT_DAILY_MINUTES = 30;
export function normalizeDailyMinutes(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_DAILY_MINUTES;
  return Math.min(240, Math.max(5, Math.round(n)));
}

/** Шаги темы с оценкой минут — единый список, который раскладывается по дням. */
function topicItems(subjectSlug: string | null, topic: PrepTopic): PrepItem[] {
  const items: PrepItem[] = [
    {
      kind: "plan",
      title: `Разобрать по плану: ${topic.title}`,
      href: topicPracticeHref(subjectSlug, topic),
      // Причина из фактов последнего полного теста важнее общей оценки процента.
      why: topic.why || masteryWhy(topic.mastery_pct),
      done: false,
    },
    {
      kind: "cards",
      title: `Собрать пак карточек по теме «${topic.title}»`,
      href: "/cards?tab=packs",
      why: "карточки дают активное повторение вместо перечитывания",
      done: false,
    },
  ];
  if (topic.mastery_pct < WEAK_PERCENT) {
    items.push({
      kind: "test",
      title: `Пройти тест по теме «${topic.title}»`,
      href: topicTestHref(subjectSlug, topic),
      why: `освоено ${topic.mastery_pct}% — тест покажет реальные пробелы`,
      done: false,
    });
  }
  return items;
}

/** Шаги блока аттестации: состав и полный проход по банку. */
function attestationItems(subjectSlug: string | null, attestation: PlanAttestation): PrepItem[] {
  const programHref = subjectSlug
    ? `/subjects/${encodeURIComponent(subjectSlug)}/attestations/${encodeURIComponent(attestation.slug)}`
    : "/attestations";
  const items: PrepItem[] = [
    {
      kind: "attestation_stage",
      title: `Состав аттестации «${attestation.title}»: этапов ${attestation.stages_count}, тестов ${attestation.tests_count}, задач ${attestation.tasks_count}`,
      href: programHref,
      why: attestation.pass_score
        ? `порог сдачи — ${attestation.pass_score}; программа показывает, что именно спросят`
        : "программа показывает, какие темы и форматы проверяют",
      done: false,
    },
  ];
  if (attestation.test_id) {
    items.push({
      kind: "attestation_test",
      title: "Полный проход по банку аттестации (самопроверка)",
      href: `/tests?open=${encodeURIComponent(attestation.test_id)}`,
      why: "тест в формате события: видно, что ещё не отвечается",
      done: false,
    });
  }
  return items;
}

/**
 * Раскладка шагов по дням в пределах дневного бюджета минут: темы — по
 * возрастанию освоенности, аттестационный блок — в первый учебный день.
 */
export function buildPlanDays(input: {
  topics: PrepTopic[];
  today: string;
  eventDate: string;
  subjectSlug: string | null;
  readiness: number;
  dailyMinutes?: number;
  attestation?: PlanAttestation | null;
}): PrepDay[] {
  const { topics, today, eventDate, subjectSlug, readiness } = input;
  const dailyMinutes = normalizeDailyMinutes(input.dailyMinutes ?? DEFAULT_DAILY_MINUTES);
  const days: PrepDay[] = [];
  const planHref = studyHref(subjectSlug, "plan");
  const ordered = [...topics].sort((a, b) => a.mastery_pct - b.mastery_pct || a.title.localeCompare(b.title));

  const left = diffDays(today, eventDate);
  // Финальный прогон — вечер накануне; если событие уже завтра или сегодня, прогон сегодня.
  const rehearsal = left >= 2 ? addDays(eventDate, -1) : today;
  const teachEnd = addDays(rehearsal, -1);

  const teachDays: string[] = [];
  for (let cursor = today; diffDays(cursor, teachEnd) >= 0; cursor = addDays(cursor, 1)) {
    teachDays.push(cursor);
    if (teachDays.length >= 14) break;
  }

  // Равномерно раскладываем count учебных дней по доступному горизонту.
  const spread = (count: number): string[] => {
    if (!teachDays.length || count <= 0) return [];
    const total = Math.min(count, teachDays.length);
    const slots: string[] = [];
    for (let index = 0; index < total; index += 1) {
      const position = total === 1 ? 0 : Math.round((index * (teachDays.length - 1)) / (total - 1));
      const date = teachDays[position];
      if (!slots.includes(date)) slots.push(date);
    }
    return slots;
  };

  if (ordered.length || input.attestation) {
    const queue: PrepItem[] = input.attestation ? attestationItems(subjectSlug, input.attestation) : [];
    for (const topic of ordered) queue.push(...topicItems(subjectSlug, topic));

    const totalMinutes = queue.reduce((sum, item) => sum + estimateMinutes(item.kind), 0);
    const neededDays = Math.max(1, Math.ceil(totalMinutes / dailyMinutes));
    const slots = spread(neededDays);
    if (slots.length) {
      let slotIndex = 0;
      let spent = 0;
      let items: PrepItem[] = [];
      const flush = () => {
        if (!items.length) return;
        days.push({
          date: slots[slotIndex] as string,
          label: `День ${slotIndex + 1} из ${slots.length} · ${fmtDay(slots[slotIndex] as string)}`,
          items,
        });
        slotIndex += 1;
        spent = 0;
        items = [];
      };
      for (const item of queue) {
        // Последний слот — «накопитель остатка»: план всегда полный, а
        // перегруз видно по числу шагов в последнем дне.
        const isLast = slotIndex === slots.length - 1;
        if (!isLast && spent + estimateMinutes(item.kind) > dailyMinutes) flush();
        items.push(item);
        spent += estimateMinutes(item.kind);
      }
      flush();
    }
  } else {
    // Тем события пока нет (нет строк в плане предмета или предмет-дубль):
    // вместо пустого плана даём понятный старт из трёх шагов.
    const fallback: PrepItem[] = [
      {
        kind: "plan",
        title: "Открыть программу предмета и выписать темы к событию",
        href: planHref,
        why: "в плане предмета пока нет тем с идентификаторами — начните с программы и отметьте темы события",
        done: false,
      },
      {
        kind: "test",
        title: "Пройти диагностический тест по предмету",
        href: subjectTabHref(subjectSlug, "tests"),
        why: "пока нет попыток по темам события — диагностика покажет реальные пробелы",
        done: false,
      },
      {
        kind: "plan",
        title: "Посмотреть состав аттестации: этапы, тесты и задачи",
        href: subjectTabHref(subjectSlug, "attestations"),
        why: "состав события показывает, какие темы и форматы проверяют",
        done: false,
      },
    ];
    const slots = spread(fallback.length);
    slots.forEach((date, slotIndex) => {
      days.push({
        date,
        label: `Подготовка · ${fmtDay(date)}`,
        items: [fallback[slotIndex] as PrepItem],
      });
    });
  }

  const rehearsalItems: PrepItem[] = [
    {
      kind: "srs",
      title: "Прогнать все повторения по темам события",
      href: "/cards?tab=review",
      why: "финальный прогон накануне: короткие повторения дают больше, чем новый материал",
      done: false,
    },
    {
      kind: "test",
      title: ordered.length
        ? `Пробный тест по всем темам: ${ordered.map((topic) => topic.title).slice(0, 4).join(", ")}`
        : "Пробный тест по предмету",
      href: subjectTabHref(subjectSlug, "tests"),
      why: "проверка под формат события: видно, что ещё не отвечается",
      done: false,
    },
  ];
  if (input.attestation?.test_id) {
    rehearsalItems.push({
      kind: "attestation_test",
      title: `Полный проход по банку аттестации «${input.attestation.title}»`,
      href: `/tests?open=${encodeURIComponent(input.attestation.test_id)}`,
      why: "последняя самопроверка в формате события накануне сдачи",
      done: false,
    });
  }
  if (ordered.length && readiness < WEAK_PERCENT) {
    const weakest = ordered[0];
    rehearsalItems.push({
      kind: "plan",
      title: `Перечитать конспект: ${weakest.title}`,
      href: topicPracticeHref(subjectSlug, weakest),
      why: `самая слабая тема события — ${weakest.mastery_pct}%`,
      done: false,
    });
  }
  // Событие сегодня/завтра: учебных дней нет, поэтому стартовый шаг ставим в день прогона.
  if (!ordered.length && !input.attestation && !days.length) {
    rehearsalItems.unshift({
      kind: "plan",
      title: "Открыть программу предмета и выписать темы к событию",
      href: planHref,
      why: "в плане предмета пока нет тем с идентификаторами — начните с программы",
      done: false,
    });
  }
  days.push({
    date: rehearsal,
    label: `Финальный прогон · ${fmtDay(rehearsal)}`,
    items: rehearsalItems,
  });

  return days.sort((a, b) => a.date.localeCompare(b.date));
}

/** Ключ шага для переноса отметок между пересборками: содержание, а не позиция. */
function itemKey(item: PrepItem): string {
  return `${item.kind}|${item.title}`;
}

/**
 * Переносит отметки `done` из старых дней в новые (по ключу шага).
 * Используется при пересборке протухшего плана и смене бюджета.
 */
export function mergeDoneDays(oldDays: PrepDay[], newDays: PrepDay[]): PrepDay[] {
  const done = new Set<string>();
  for (const day of oldDays) {
    for (const item of day.items ?? []) {
      if (item?.done) done.add(itemKey(item));
    }
  }
  if (!done.size) return newDays;
  return newDays.map((day) => ({
    ...day,
    items: (day.items ?? []).map((item) => (done.has(itemKey(item)) ? { ...item, done: true } : item)),
  }));
}

/**
 * Протух ли сохранённый план: при живом событии в днях остались прошлые даты
 * с незавершёнными шагами. Прошедшее событие — исторический план, не трогаем.
 */
export function isPlanStale(plan: { event_date?: string | null; days?: PrepDay[] }, today: string): boolean {
  if (!plan.days?.length) return false;
  if (plan.event_date && plan.event_date < today) return false;
  return plan.days.some((day) => day.date && day.date < today && (day.items ?? []).some((item) => !item?.done));
}

/** Четыре честных индикатора готовности: без данных — null, а не 0. */
export type PlanIndicators = {
  total: number;
  measured: number;
  viewed: number | null;
  recognized: number | null;
  speakable: number | null;
  durable: number | null;
};

/** Порог «узнаю в тесте» — освоенность темы от 50% по ответам. */
const RECOGNIZED_MIN_PCT = 50;

export function planIndicators(topics: PrepTopic[], today: string): PlanIndicators {
  const withData = (topics || []).filter((topic) => topic.topic_id);
  // Тема считается измеренной, только если по ней были ответы: last_attempt_at
  // ставится из реальных попыток, либо освоенность уже больше нуля.
  const measured = withData.filter((topic) => Boolean(topic.last_attempt_at) || topic.mastery_pct > 0);
  if (!measured.length) {
    return { total: withData.length, measured: 0, viewed: null, recognized: null, speakable: null, durable: null };
  }
  const viewed = measured.filter((topic) => topic.mastery_pct > 0).length;
  const recognized = measured.filter((topic) => topic.mastery_pct >= RECOGNIZED_MIN_PCT).length;
  const durable = measured.filter((topic) => {
    if (topic.mastery_pct < WEAK_PERCENT) return false;
    const last = topic.last_attempt_at ? String(topic.last_attempt_at).slice(0, 10) : "";
    return Boolean(last) && diffDays(last, today) >= 3;
  }).length;
  // Результаты устных ответов в план тем пока не передаются — честное «не измерено».
  return { total: withData.length, measured: measured.length, viewed, recognized, speakable: null, durable };
}
