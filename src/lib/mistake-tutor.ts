/**
 * У-779 «AI-репетитор по ошибкам»: чистые промпты диалога «почему я ошибся».
 *
 * Модель не должна придумывать факты: в промпт кладётся только текст вопроса,
 * ответы студента и эталон с пояснением кафедры; если пояснения нет, модель
 * обязана сказать, что данных для точного вывода не хватает.
 */

export type MistakeTutorRole = "system" | "user" | "assistant";

export type MistakeTutorMessage = {
  role: MistakeTutorRole;
  content: string;
};

export type MistakeTutorInput = {
  question: string;
  myAnswer?: string | null;
  correctAnswer?: string | null;
  explanation?: string | null;
  /** Варианты ответа — если есть, модель называет ловушку среди них. */
  options?: readonly string[] | null;
  subjectName?: string | null;
};

export const MISTAKE_TUTOR_SYSTEM_PROMPT = [
  "Ты — преподаватель-репетитор MEDBIOHIM. Ты разбираешь со студентом его ошибку в тестовом вопросе.",
  "Правила:",
  "1. Опирайся только на текст вопроса, выбранный ответ, правильный ответ и пояснение кафедры из сообщения студента. Не выдумывай факты, цифры и названия, которых там нет.",
  "2. Если данных для точного вывода не хватает, прямо скажи об этом и укажи, какой информации не хватает.",
  "3. Если выбранный ответ совпадает с правильным, скажи, что ошибки нет, и не придумывай её.",
  "4. Отвечай по-русски, коротко и по делу: (1) в чём именно ошибка, (2) почему неверный вариант — ловушка, (3) как рассуждать правильно.",
  "5. Не ставь оценок, не назначай лечение и не давай рекомендаций пациенту.",
].join("\n");

function clean(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Готовые сообщения system+user для чата с ИИ.
 * Возвращает массив из двух сообщений; пустые поля заменяются понятными
 * пометками, чтобы модель не додумывала ответ студента.
 */
export function buildMistakePrompt(input: MistakeTutorInput): MistakeTutorMessage[] {
  const question = clean(input?.question) || "текст вопроса не передан";
  const myAnswer = clean(input?.myAnswer) || "не выбрано";
  const correctAnswer = clean(input?.correctAnswer) || "эталон не указан";
  const explanation = clean(input?.explanation) || "не указано";
  const options = (input?.options ?? []).map(clean).filter(Boolean);
  const subject = clean(input?.subjectName);

  const lines = [
    subject ? `Предмет: ${subject}` : null,
    `Вопрос: ${question}`,
    options.length ? `Варианты ответа: ${options.map((option, index) => `${index + 1}) ${option}`).join("; ")}` : null,
    `Мой ответ: ${myAnswer}`,
    `Правильный ответ: ${correctAnswer}`,
    `Пояснение кафедры: ${explanation}`,
    "",
    "Объясни, почему мой ответ неверен: что именно я перепутал(а), почему выбранный вариант — ловушка, и как рассуждать, чтобы выбрать правильный. Опирайся только на данные выше и не выдумывай факты.",
  ].filter((line): line is string => line !== null);

  return [
    { role: "system", content: MISTAKE_TUTOR_SYSTEM_PROMPT },
    { role: "user", content: lines.join("\n") },
  ];
}

/** Тот же промпт одной строкой — для `aiExplain`, который принимает один `prompt`. */
export function mistakePromptText(input: MistakeTutorInput): string {
  return buildMistakePrompt(input)
    .map((message) => message.content)
    .join("\n\n");
}
