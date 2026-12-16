/**
 * Единый ИИ-репетитор (задача 105).
 *
 * До этого у тьютора было несколько несвязанных входов: чат, «объясни вопрос»
 * (explain), разбор вопроса (breakdown), разбор ошибки (mistake-tutor),
 * пресеты лекции, устная проверка и учебный ассистент. Каждый сам собирал
 * системный промпт и по-своему решал, подмешивать ли материалы курса.
 *
 * Этот модуль — одна точка входа `buildUnifiedTutorTurn`: поверхность
 * (question/lecture/test/library/study/free) задаёт только контекст и
 * формулировку задания, а правила тьютора, режим, область поиска источников и
 * политика «мало материалов → поиск в интернете» общие для всех.
 *
 * Модуль чистый: промпты и решения проверяются тестом без сети.
 */

import type { SourceAuthority } from "./source-conflicts";

export type TutorSurface = "question" | "lecture" | "test" | "library" | "study" | "free";

export type TutorMode = "precise" | "fast";

export type TutorRetrievalScope = "subject" | "study" | "none";

export const TUTOR_SURFACES: readonly TutorSurface[] = [
  "question",
  "lecture",
  "test",
  "library",
  "study",
  "free",
];

export const TUTOR_SURFACE_LABELS: Record<TutorSurface, string> = {
  question: "Вопрос",
  lecture: "Лекция",
  test: "Разбор теста",
  library: "Библиотека",
  study: "Учебный ассистент",
  free: "Свободный чат",
};

/** Старые имена входов → поверхности единого тьютора. */
export const LEGACY_SURFACE_ALIASES: Record<string, TutorSurface> = {
  chat: "free",
  tutor: "free",
  call: "free",
  explain: "question",
  breakdown: "question",
  question: "question",
  mistake: "test",
  mistakes: "test",
  oral: "test",
  "oral-check": "test",
  test: "test",
  preset: "lecture",
  presets: "lecture",
  lecture: "lecture",
  library: "library",
  study: "study",
  assistant: "study",
};

export const TUTOR_MODE_TEMPERATURE: Record<TutorMode, number> = {
  precise: 0.2,
  fast: 0.5,
};

/** Лимит контекста в сообщении пользователя: вопрос + варианты + пояснение. */
export const TUTOR_CONTEXT_LIMIT = 4000;

/** Меньше двух источников — «мало материалов», разрешаем поиск в интернете. */
export const TUTOR_MIN_MATERIALS = 2;

export function normalizeTutorSurface(value: unknown, fallback: TutorSurface = "free"): TutorSurface {
  const key = String(value ?? "").trim().toLowerCase();
  if ((TUTOR_SURFACES as readonly string[]).includes(key)) return key as TutorSurface;
  return LEGACY_SURFACE_ALIASES[key] ?? fallback;
}

export function normalizeTutorMode(value: unknown): TutorMode {
  return String(value ?? "").trim().toLowerCase() === "fast" ? "fast" : "precise";
}

export type TutorSourcePolicy = {
  /** Приоритет источников: материалы курса и методички выше библиотеки и интернета. */
  priority: SourceAuthority;
  /** Разрешён ли поиск в интернете (материалов курса мало). */
  allowWebSearch: boolean;
  /** Нужно ли честно сказать, что материалов мало. */
  warnMissingMaterials: boolean;
};

/**
 * Политика источников по числу найденных материалов курса.
 * `materialsCount` не передан — считаем, что материалов достаточно (не ищем
 * интернет без нужды); 0 или 1 материал — мало, поиск разрешён.
 */
export function tutorSourcePolicy(materialsCount?: number | null): TutorSourcePolicy {
  const count = typeof materialsCount === "number" && Number.isFinite(materialsCount)
    ? Math.max(0, Math.floor(materialsCount))
    : TUTOR_MIN_MATERIALS;
  const few = count < TUTOR_MIN_MATERIALS;
  return {
    priority: "course",
    allowWebSearch: few,
    warnMissingMaterials: few,
  };
}

export type UnifiedTutorInput = {
  surface?: TutorSurface | string | null;
  /** Старое имя входа (`explain`, `breakdown`, `mistake`, `preset`, `chat`…). */
  legacy?: string | null;
  mode?: TutorMode | string | null;
  contextScope?: string | null;

  subjectSlug?: string | null;
  subjectName?: string | null;
  topicKey?: string | null;
  topicTitle?: string | null;
  lectureTitle?: string | null;

  /** Свободный вопрос студента. */
  question?: string | null;
  /** Вопрос теста/билета, если разбираем конкретный вопрос. */
  questionId?: string | null;
  questionText?: string | null;
  options?: readonly string[] | null;
  studentAnswer?: string | null;
  correctAnswer?: string | null;
  explanation?: string | null;
  /** Фрагмент лекции/материала, приложенный к запросу. */
  excerpt?: string | null;

  /** Сколько материалов курса нашлось под запрос (для политики источников). */
  materialsCount?: number | null;
};

export type UnifiedTutorTurn = {
  surface: TutorSurface;
  surfaceLabel: string;
  mode: TutorMode;
  temperature: number;
  retrieval: {
    scope: TutorRetrievalScope;
    query: string;
    subjectSlug: string | null;
  };
  sources: TutorSourcePolicy;
  systemPrompt: string;
  userMessage: string;
  meta: {
    surface: TutorSurface;
    topicKey: string | null;
    questionId: string | null;
  };
};

function clean(value: unknown): string {
  return String(value ?? "").replace(/[ \t]+/g, " ").trim();
}

function clip(value: string, limit: number): string {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit - 1).trimEnd()}…`;
}

/** Общие правила тьютора — одинаковые для всех поверхностей. */
export const UNIFIED_TUTOR_RULES: readonly string[] = [
  "Ты — единый ИИ-репетитор платформы «Медбиохим» и преподаватель физиологии, биохимии и гистологии.",
  "Отвечай по-русски, для студента медицинского вуза, коротко и по делу; не выдумывай факты, цифры и названия.",
  "Оформляй ответ markdown-ом: сначала главная мысль, затем пункты или таблица (механизм, цифры, отличия).",
  "Приоритет источников: материалы курса и методички, затем библиотека, затем интернет.",
  "Если источники расходятся — покажи обе позиции, назови источник каждой и укажи приоритет курса.",
  "Ссылка на источник — номер в квадратных скобках [N] сразу после утверждения; в скобках только цифра, без слов.",
  "Если в материалах курса нет ответа — отвечай по медицинским знаниям и просто не ставь сноску.",
  "Запрещены служебные жалобы на нехватку материалов («в предоставленных фрагментах нет информации» и подобные): отвечай по существу.",
  "Разбирая тестовый вопрос, проверяй и ключ: вердикт — «Ключ верен», «В ключе ошибка: ваш ответ вернее» или «Оба ответа неверны: правильный — …».",
  "Не назначай лечение, не ставь диагноз и не давай рекомендаций пациенту.",
];

const SURFACE_INSTRUCTION: Record<TutorSurface, string> = {
  question: "Ответь на вопрос студента, опираясь на приложенный контекст предмета и темы.",
  lecture: "Объясни тему лекции так, как отвечают на экзамене: определение, механизм, ключевые термины, короткий вывод.",
  test: "Разбери тестовый вопрос: в чём ошибка студента, почему выбранный вариант — ловушка, как рассуждать правильно.",
  library:
    "Найди ответ в методичках и библиотеке: сошлись на конкретный источник названием и номером сноски; если данных мало — скажи об этом.",
  study:
    "Помоги студенту решить, что делать сегодня: используй срез учебного состояния (расписание, планы, ДЗ, слабые темы, повторение).",
  free: "Ответь на вопрос студента; если он вне предмета — скажи об этом и верни разговор к учёбе.",
};

function contextLines(input: UnifiedTutorInput): string[] {
  const lines: string[] = [];
  const subject = clean(input.subjectName) || clean(input.subjectSlug);
  if (subject) lines.push(`Предмет: ${subject}.`);
  const topicTitle = clean(input.topicTitle);
  const topicKey = clean(input.topicKey);
  if (topicTitle || topicKey) {
    lines.push(`Тема: ${topicTitle || topicKey}${topicTitle && topicKey ? ` (${topicKey})` : ""}.`);
  }
  const lecture = clean(input.lectureTitle);
  if (lecture) lines.push(`Лекция: «${lecture}».`);
  return lines;
}

function questionBlock(input: UnifiedTutorInput): string[] {
  const lines: string[] = [];
  const questionText = clean(input.questionText);
  const question = clean(input.question);
  if (questionText) lines.push(`Вопрос: ${questionText}`);
  else if (question) lines.push(`Вопрос студента: ${question}`);
  const options = (input.options ?? []).map((option) => clean(option)).filter(Boolean);
  if (options.length) {
    lines.push(`Варианты ответа: ${options.map((option, index) => `${index + 1}) ${option}`).join("; ")}`);
  }
  const studentAnswer = clean(input.studentAnswer);
  const correctAnswer = clean(input.correctAnswer);
  const explanation = clean(input.explanation);
  if (studentAnswer) lines.push(`Ответ студента: ${studentAnswer}`);
  if (correctAnswer) lines.push(`Правильный ответ: ${correctAnswer}`);
  if (explanation) lines.push(`Пояснение кафедры: ${explanation}`);
  return lines;
}

function userMessageFor(surface: TutorSurface, input: UnifiedTutorInput): string {
  const lines = [...contextLines(input), ...questionBlock(input)];
  const excerpt = clean(input.excerpt);
  if (excerpt) lines.push(`Фрагмент материала: ${excerpt}`);
  if (!lines.length) lines.push(`Тема: ${clean(input.topicTitle) || "текущая тема"}.`);
  const question = clean(input.question);
  if (question && clean(input.questionText)) lines.push(`Уточнение студента: ${question}`);
  lines.push("");
  lines.push(
    surface === "test"
      ? "Объясни, почему мой ответ неверен или верен: что именно я перепутал(а), почему вариант — ловушка, и как рассуждать. Опирайся только на данные выше."
      : SURFACE_INSTRUCTION[surface],
  );
  return clip(lines.join("\n").trim(), TUTOR_CONTEXT_LIMIT);
}

function systemPromptFor(surface: TutorSurface, input: UnifiedTutorInput, sources: TutorSourcePolicy): string {
  const subjectSlug = clean(input.subjectSlug).toLowerCase();
  const parts: string[] = [...UNIFIED_TUTOR_RULES];
  parts.push(SURFACE_INSTRUCTION[surface]);
  if (sources.allowWebSearch) {
    parts.push(
      "Материалов курса по этому вопросу мало: скажи об этом прямо и предложи найти подтверждение в официальных источниках/интернете.",
    );
  }
  if (subjectSlug) parts.push(`Текущий предмет: ${subjectSlug}.`);
  return parts.join(" ");
}

/**
 * Собирает один ход единого репетитора: контекст (предмет, тема, вопрос),
 * режим, область поиска, политику источников, системный и пользовательский
 * промпты. Все поверхности идут через эту функцию.
 */
export function buildUnifiedTutorTurn(input: UnifiedTutorInput = {}): UnifiedTutorTurn {
  const rawSurface = input.surface ?? input.legacy ?? "free";
  const surface = normalizeTutorSurface(rawSurface);
  const mode = normalizeTutorMode(input.mode);
  const subjectSlug = clean(input.subjectSlug).toLowerCase() || null;
  const isStudy = surface === "study" || String(input.contextScope ?? "").trim().toLowerCase() === "study";

  const retrievalScope: TutorRetrievalScope = isStudy ? "study" : subjectSlug ? "subject" : "none";
  const querySource =
    clean(input.questionText) ||
    clean(input.question) ||
    clean(input.topicTitle) ||
    clean(input.lectureTitle) ||
    clean(input.topicKey);
  const sources = tutorSourcePolicy(isStudy ? undefined : input.materialsCount);
  if (isStudy) {
    // Учебному ассистенту материалы курса не нужны: его источник — срез
    // учебного состояния студента.
    sources.allowWebSearch = false;
    sources.warnMissingMaterials = false;
  }

  return {
    surface,
    surfaceLabel: TUTOR_SURFACE_LABELS[surface],
    mode,
    temperature: TUTOR_MODE_TEMPERATURE[mode],
    retrieval: {
      scope: retrievalScope,
      query: clip(querySource, 500),
      subjectSlug: retrievalScope === "subject" ? subjectSlug : null,
    },
    sources,
    systemPrompt: systemPromptFor(surface, input, sources),
    userMessage: userMessageFor(surface, input),
    meta: {
      surface,
      topicKey: clean(input.topicKey) || null,
      questionId: clean(input.questionId) || null,
    },
  };
}
