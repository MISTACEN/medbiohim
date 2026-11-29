/**
 * Публичная форма вопросов билета.
 *
 * Билеты хранят вопросы в JSONB, где встречаются `answer`/`correct`; маршрут
 * отдавал их как есть любому авторизованному — эталон мог утечь в разметку
 * (P-125). Чистый модуль без зависимостей: его проверяет отдельный тест.
 */
const ANSWER_FIELDS = ["answer", "answers", "correct", "correct_answer", "solution", "key"];

export function publicTicketQuestions(questions: unknown): unknown {
  if (!Array.isArray(questions)) return questions;
  return questions.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item;
    const copy = { ...(item as Record<string, unknown>) };
    for (const field of ANSWER_FIELDS) delete copy[field];
    return copy;
  });
}
