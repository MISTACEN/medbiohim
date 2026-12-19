/**
 * У-749: общий ключ текста вопроса для дедупа между банками.
 *
 * Нормализация 1:1 повторяет SQL-функцию `public.medbiohim_question_text_key`
 * из миграции `database/migrations/20261219230000_question_text_key.sql`:
 *   NFKC → нижний регистр (латиница A-Z, кириллица А-ЯЁ) → ё→е →
 *   удалить всё, кроме цифр [0-9], латиницы a-z и кириллицы а-я.
 *
 * Это та же идея, что у `normalizeAnswer` в LegacyMCTests.tsx (NFKC → lower →
 * ё→е → убрать пробелы/пунктуацию), но набор выбрасываемых символов задан
 * явно — `[^0-9a-zа-я]`, чтобы JS и PostgreSQL давали одинаковую строку.
 * Менять только вместе с SQL-функцией; паритет проверяется тестом
 * `__tests__/question-key.test.ts`.
 */

export function questionTextKey(text: string): string {
  return String(text ?? "")
    .normalize("NFKC")
    // Как translate() в SQL: только ASCII A-Z и кириллица А-ЯЁ (включая Ё).
    .replace(/[A-ZА-ЯЁ]/g, (ch) => ch.toLowerCase())
    .replace(/ё/g, "е")
    .replace(/[^0-9a-zа-я]/g, "");
}
