/**
 * Пак 9, задача 61: полная подготовка по каждому коллоквиуму.
 *
 * Модуль отвечает на два вопроса без сети и без React:
 *   1) «собран ли коллоквиум целиком» — чек-лист материалов: темы, вопросы,
 *      задачи, методичка, лекции, тесты банка (`prepChecklist`);
 *   2) «что студенту делать дальше» — маршрут из четырёх измеряемых этапов
 *      (изучение → воспроизведение → практика → повторение) и прозрачная доля
 *      готовности по попыткам (`buildPrepPlan`).
 *
 * Готовность — это доля вопросов с вердиктом pass, а не «вероятность сдачи»:
 * концепция коллоквиумов запрещает обещать точную вероятность без
 * валидированной модели.
 */

export type PrepVerdict = "pass" | "partial" | "fail";

export type PrepEntry = { verdict: PrepVerdict; attempts: number; at?: number };

export type PrepProgress = Record<string, PrepEntry>;

export type PrepQuestion = { id: number; kind: "question" | "task"; topic: string; title?: string };

export type PrepTopic = { id: string; title: string };

export type PrepMaterials = {
  /** Есть ли у раздела методичка со ссылкой в библиотеку. */
  manual: boolean;
  /** Сколько уникальных лекций привязано к разделу. */
  lectures: number;
  /** Сколько тестов банка закрывают темы раздела. */
  tests: number;
};

export type PrepChecklistItem = {
  id: "topics" | "questions" | "tasks" | "manual" | "lectures" | "tests";
  label: string;
  ok: boolean;
  detail: string;
};

export type PrepStageId = "learn" | "recall" | "practice" | "review";

export type PrepStageStatus = "done" | "current" | "pending";

export type PrepStage = {
  id: PrepStageId;
  title: string;
  description: string;
  done: number;
  total: number;
  /** 0..100. */
  percent: number;
  status: PrepStageStatus;
};

export type PrepPlan = {
  checklist: PrepChecklistItem[];
  /** Все пункты чек-листа закрыты. */
  materialsReady: boolean;
  stages: PrepStage[];
  /** Доля вопросов с pass, 0..100; это не вероятность сдачи. */
  readiness: number;
  /** Темы, где pass меньше 60 % попыток. */
  weakTopicIds: string[];
  /** Первый вопрос без pass — с него продолжать. */
  nextQuestionId: number | null;
  /** Первый незакрытый этап или null, если все этапы пройдены. */
  nextStageId: PrepStageId | null;
};

/** Порог слабой темы: pass меньше 60 % попыток. */
export const WEAK_TOPIC_SHARE = 0.6;

export function prepEntryKey(kind: "question" | "task", id: number): string {
  return kind + ":" + id;
}

function percentOf(done: number, total: number): number {
  return total > 0 ? Math.round((done / total) * 100) : 0;
}

/** Чек-лист «всё ли на месте» для раздела коллоквиума. */
export function prepChecklist(input: {
  topics: readonly PrepTopic[];
  questions: readonly PrepQuestion[];
  tasks: readonly PrepQuestion[];
  materials?: Partial<PrepMaterials>;
}): PrepChecklistItem[] {
  const topics = input.topics ?? [];
  const questions = input.questions ?? [];
  const tasks = input.tasks ?? [];
  const materials = input.materials ?? {};
  const noTopic = questions.filter((question) => !String(question.topic ?? "").trim()).length;

  return [
    {
      id: "topics",
      label: "Темы раздела",
      ok: topics.length > 0,
      detail: topics.length > 0 ? topics.length + " тем" : "темы не заданы",
    },
    {
      id: "questions",
      label: "Контрольные вопросы",
      ok: questions.length > 0 && noTopic === 0,
      detail:
        questions.length === 0
          ? "вопросов нет"
          : noTopic > 0
            ? questions.length + " вопросов, без темы: " + noTopic
            : questions.length + " вопросов",
    },
    {
      id: "tasks",
      label: "Ситуационные задачи",
      ok: tasks.length > 0,
      detail: tasks.length > 0 ? tasks.length + " задач" : "задач нет",
    },
    {
      id: "manual",
      label: "Методичка раздела",
      ok: materials.manual === true,
      detail: materials.manual ? "ссылка есть" : "ссылки нет",
    },
    {
      id: "lectures",
      label: "Лекции",
      ok: (materials.lectures ?? 0) > 0,
      detail: (materials.lectures ?? 0) > 0 ? (materials.lectures ?? 0) + " лекций" : "лекции не привязаны",
    },
    {
      id: "tests",
      label: "Тесты банка",
      ok: (materials.tests ?? 0) > 0,
      detail: (materials.tests ?? 0) > 0 ? (materials.tests ?? 0) + " тестов" : "тестов нет",
    },
  ];
}

/**
 * Маршрут подготовки и доля готовности.
 *
 * Этапы идут по порядку: этап считается пройденным, когда выполнены все его
 * единицы (или единиц нет вовсе — тогда он не блокирует маршрут). Первый
 * непройденный этап получает статус current, остальные — pending.
 */
export function buildPrepPlan(input: {
  topics: readonly PrepTopic[];
  questions: readonly PrepQuestion[];
  tasks: readonly PrepQuestion[];
  materials?: Partial<PrepMaterials>;
  progress?: PrepProgress;
}): PrepPlan {
  const topics = input.topics ?? [];
  const questions = input.questions ?? [];
  const tasks = input.tasks ?? [];
  const progress = input.progress ?? {};

  const entryOf = (item: PrepQuestion): PrepEntry | undefined =>
    progress[prepEntryKey(item.kind, item.id)];

  const attemptedTopicIds = new Set<string>();
  let attemptedQuestions = 0;
  let passedQuestions = 0;
  let nextQuestionId: number | null = null;
  for (const question of questions) {
    const entry = entryOf(question);
    if (entry) {
      attemptedQuestions += 1;
      attemptedTopicIds.add(question.topic);
      if (entry.verdict === "pass") passedQuestions += 1;
    }
    if (nextQuestionId === null && entry?.verdict !== "pass") nextQuestionId = question.id;
  }

  const passedTasks = tasks.filter((task) => entryOf(task)?.verdict === "pass").length;

  const weakTopicIds: string[] = [];
  let reviewedTopics = 0;
  for (const topic of topics) {
    const scoped = questions.filter((question) => question.topic === topic.id);
    let attempted = 0;
    let passed = 0;
    for (const question of scoped) {
      const entry = entryOf(question);
      if (!entry) continue;
      attempted += 1;
      if (entry.verdict === "pass") passed += 1;
    }
    if (attempted === 0) continue;
    reviewedTopics += 1;
    if (passed / attempted < WEAK_TOPIC_SHARE) weakTopicIds.push(topic.id);
  }

  const weak = new Set(weakTopicIds);
  const raw: Array<Omit<PrepStage, "status">> = [
    {
      id: "learn",
      title: "Изучение",
      description: "Разобрать темы по методичке и лекциям: хотя бы одна попытка по теме",
      done: attemptedTopicIds.size,
      total: topics.length,
      percent: percentOf(attemptedTopicIds.size, topics.length),
    },
    {
      id: "recall",
      title: "Воспроизведение",
      description: "Ответить своими словами на все контрольные вопросы",
      done: attemptedQuestions,
      total: questions.length,
      percent: percentOf(attemptedQuestions, questions.length),
    },
    {
      id: "practice",
      title: "Практика",
      description: "Решить ситуационные задачи до вердикта pass",
      done: passedTasks,
      total: tasks.length,
      percent: percentOf(passedTasks, tasks.length),
    },
    {
      id: "review",
      title: "Повторение",
      description: "Закрыть слабые темы: pass меньше 60 % попыток",
      done: Math.max(0, reviewedTopics - weak.size),
      total: reviewedTopics,
      percent: percentOf(Math.max(0, reviewedTopics - weak.size), reviewedTopics),
    },
  ];

  let currentAssigned = false;
  const stages: PrepStage[] = raw.map((stage) => {
    const complete = stage.total === 0 ? true : stage.done >= stage.total;
    let status: PrepStageStatus;
    if (complete) status = "done";
    else if (!currentAssigned) {
      status = "current";
      currentAssigned = true;
    } else status = "pending";
    return { ...stage, status };
  });

  const checklist = prepChecklist({ topics, questions, tasks, materials: input.materials });

  return {
    checklist,
    materialsReady: checklist.every((item) => item.ok),
    stages,
    readiness: percentOf(passedQuestions, questions.length),
    weakTopicIds,
    nextQuestionId,
    nextStageId: stages.find((stage) => stage.status === "current")?.id ?? null,
  };
}
