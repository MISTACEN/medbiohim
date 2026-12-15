/**
 * План на неделю от роли «методист» (Том IV).
 *
 * Это первая точка входа, которую открывает паспорт, кроме проверки ответов:
 * паспорт методиста даёт доступ к моим ошибкам и расписанию, а взамен обещает
 * план подготовки. Считаем честно и без модели: если ошибок нет — так и говорим,
 * а не выдумываем «полезные задания».
 */

export type TopicStat = {
  topicId: string;
  title: string;
  /** Сколько ответов по теме дано всего. */
  total: number;
  /** Сколько из них неверных. */
  wrong: number;
};

export type Deadline = { title: string; at: string };

/**
 * Слияние двух источников ошибок: проверенных тестов и профиля практики.
 *
 * Сейчас живой источник один (test_answers), профиль практики (user_question_states)
 * пуст, пока его не начала заполнять тренировка. Складываем по теме, чтобы план
 * не переключался на другой источник, когда второй появится, — он просто станет
 * полнее. Считаем только темы, по которым есть хотя бы один ответ.
 */
export function mergeTopicStats(...sources: TopicStat[][]): TopicStat[] {
  const byTopic = new Map<string, TopicStat>();
  for (const source of sources) {
    for (const stat of source || []) {
      if (!stat?.topicId) continue;
      const current = byTopic.get(stat.topicId);
      if (current) {
        current.total += stat.total;
        current.wrong += stat.wrong;
      } else {
        byTopic.set(stat.topicId, { topicId: stat.topicId, title: stat.title || "Тема без названия", total: stat.total, wrong: stat.wrong });
      }
    }
  }
  return [...byTopic.values()];
}

export type PlanTask = { title: string; why: string; topicId: string | null };

export type PlanDay = {
  date: string;
  weekday: string;
  kind: "study" | "repeat" | "deadline" | "rest";
  headline: string;
  tasks: PlanTask[];
};

export type WeekPlan = {
  days: PlanDay[];
  note: string;
  /** Сколько тем попало в план и сколько осталось за неделю. */
  covered: number;
  deferred: number;
};

const WEEKDAYS = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
const TASKS_PER_DAY = 2;

const iso = (date: Date): string => date.toISOString().slice(0, 10);

/**
 * Вес темы: доля ошибок важнее объёма — тема, где ошибаюсь в 6 из 10, нужнее той,
 * где 3 из 40. Тема без единого ответа — «начать», её вес между ними: она тянет
 * план вперёд, но не вытесняет то, что уже даётся с трудом.
 */
export function topicPriority(stat: TopicStat): number {
  if (stat.total <= 0) return 0.5;
  return Math.min(1, Math.max(0, stat.wrong / stat.total));
}

const whyText = (stat: TopicStat): string => {
  if (stat.total <= 0) return "по теме ещё нет ответов — начать";
  const right = stat.total - stat.wrong;
  return `неверно ${stat.wrong} из ${stat.total} (верно ${right})`;
};

const taskTitle = (stat: TopicStat): string =>
  stat.total <= 0 ? `Начать тему: ${stat.title}` : `Разобрать ошибки: ${stat.title}`;

/**
 * Расписание → дедлайны плана.
 *
 * Берём только то, к чему готовятся: коллоквиум, контрольная, зачёт, экзамен.
 * Отменённое не берём вовсе — дедлайн, которого не будет, сбивает план сильнее,
 * чем отсутствие дедлайна.
 */
export function deadlinesFromSchedule(rows: Array<Record<string, any>> | null | undefined): Deadline[] {
  const result: Deadline[] = [];
  for (const row of rows || []) {
    if (!row || row.is_cancelled) continue;
    const date = String(row.date ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const time = /^\d{2}:\d{2}/.test(String(row.start_time ?? "")) ? String(row.start_time).slice(0, 5) : "09:00";
    result.push({ title: String(row.subject_name || "Аттестация"), at: `${date}T${time}:00Z` });
  }
  return result;
}

/** Дата дедлайна, если он попадает в окно недели. */
function deadlineDay(deadline: Deadline, start: Date): number | null {
  const at = new Date(deadline.at);
  if (Number.isNaN(at.getTime())) return null;
  const day = Math.floor((at.getTime() - start.getTime()) / 86400000);
  return day >= 0 && day < 7 ? day : null;
}

/**
 * План на семь дней от `now`.
 *
 * Пять рабочих дней по два задания, суббота — повторение пройденного, воскресенье —
 * отдых. Дедлайн садится на свой день и перебивает учебные задания: переносить
 * контрольную на «когда-нибудь» бессмысленно.
 */
export function buildWeekPlan(input: { topics: TopicStat[]; deadlines?: Deadline[]; now?: Date }): WeekPlan {
  const now = input.now ?? new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const topics = (input.topics || []).filter((stat) => stat && stat.topicId);
  const ranked = [...topics].sort((a, b) => {
    const diff = topicPriority(b) - topicPriority(a);
    if (Math.abs(diff) > 1e-9) return diff;
    return b.wrong - a.wrong || a.title.localeCompare(b.title, "ru");
  });

  const deadlinesByDay = new Map<number, Deadline[]>();
  for (const deadline of input.deadlines || []) {
    const day = deadlineDay(deadline, start);
    if (day === null) continue;
    deadlinesByDay.set(day, [...(deadlinesByDay.get(day) || []), deadline]);
  }

  let cursor = 0;
  const days: PlanDay[] = [];
  for (let day = 0; day < 7; day += 1) {
    const date = new Date(start.getTime() + day * 86400000);
    const weekday = WEEKDAYS[date.getUTCDay()];
    const base = { date: iso(date), weekday };

    const due = deadlinesByDay.get(day);
    if (due?.length) {
      days.push({
        ...base,
        kind: "deadline",
        headline: due.map((item) => item.title).join(", "),
        tasks: due.map((item) => ({ title: `Сдать: ${item.title}`, why: "дедлайн из расписания", topicId: null })),
      });
      continue;
    }
    // Отдых и повторение — по дню недели, а не по номеру в недельном окне: план
    // начинается с сегодня, и «шестой день» в нём может быть понедельником.
    if (date.getUTCDay() === 0) {
      days.push({ ...base, kind: "rest", headline: "Отдых", tasks: [] });
      continue;
    }
    if (date.getUTCDay() === 6) {
      days.push({
        ...base,
        kind: "repeat",
        headline: "Повторение недели",
        tasks: ranked.slice(0, 2).map((stat) => ({ title: `Повторить: ${stat.title}`, why: "самые слабые темы недели", topicId: stat.topicId })),
      });
      continue;
    }

    const slice = ranked.slice(cursor, cursor + TASKS_PER_DAY);
    cursor += slice.length;
    days.push({
      ...base,
      kind: "study",
      headline: slice.length ? "Новые темы" : "Свободный день",
      tasks: slice.map((stat) => ({ title: taskTitle(stat), why: whyText(stat), topicId: stat.topicId })),
    });
  }

  const covered = new Set(days.flatMap((day) => day.tasks.map((task) => task.topicId)).filter(Boolean)).size;
  const note = topics.length
    ? `В плане ${covered} тем из ${ranked.length}: пять дней по два задания, суббота — повторение, воскресенье — отдых.`
    : "Нет данных для плана: ответьте хотя бы на несколько вопросов — и план появится из ваших ошибок.";
  return { days, note, covered, deferred: Math.max(0, ranked.length - covered) };
}
