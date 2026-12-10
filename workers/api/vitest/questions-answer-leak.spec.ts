/**
 * QA-13/QA-14: утечка эталонов через Workers API.
 *
 * Тест живёт в vite/vitest (а не `node --test`), потому что проверяет реальный
 * TypeScript-код воркера: `node --test` не разрешает импорты без расширения
 * (`./response`, `./teacher-target`) в цепочке `permissions.ts`.
 *
 * Запуск: npx vitest run workers/api/test/questions-answer-leak.test.ts
 */
import { describe, expect, test } from "vitest";
import { normalizeQuestion } from "../../../integrations/cloudflare-api/src/question-format.js";
import {
  mayIncludeQuestionAnswer,
  miniQuizCheckResult,
  publicQuestionRow,
} from "../src/lib/question-answer-output";

const USER = "00000000-0000-4000-8000-000000000001";
const QUESTION_ROW = {
  id: "00000000-0000-4000-8000-000000000002",
  type: "single",
  text: "Question",
  answer: "A",
  options: [
    { key: "A", label: "right" },
    { key: "B", label: "wrong" },
  ],
};

function roleDb(roles: unknown, error: Error | null = null) {
  return {
    from(table: string) {
      expect(table).toBe("user_roles");
      const builder: Record<string, unknown> = {
        select: () => builder,
        eq: () => builder,
        limit: () => Promise.resolve({ data: roles, error }),
      };
      return builder;
    },
  };
}

describe("include_answer=1", () => {
  test("студенту эталон не отдаётся ни одним полем", () => {
    const result = publicQuestionRow(QUESTION_ROW, false);
    const json = JSON.stringify(result);
    expect(json).not.toMatch(/"answer"\s*:/);
    expect(json).not.toMatch(/answer_display|correct_keys|"correct"\s*:/);
  });

  test("роль-гейт: студент — нет, ошибка чтения ролей — fail closed", async () => {
    expect(await mayIncludeQuestionAnswer(roleDb([{ roles: { code: "student" } }]), USER)).toBe(false);
    expect(await mayIncludeQuestionAnswer(roleDb(null, new Error("role lookup failed")), USER)).toBe(false);
  });

  test("teacher/admin получают эталон как раньше", async () => {
    expect(await mayIncludeQuestionAnswer(roleDb([{ roles: { code: "teacher" } }]), USER)).toBe(true);
    expect(await mayIncludeQuestionAnswer(roleDb([{ roles: { code: "admin" } }]), USER)).toBe(true);
    const result = publicQuestionRow(QUESTION_ROW, true);
    expect(result.answer).toBe("A");
    expect(Array.isArray(result.correct_keys)).toBe(true);
    expect(result.options.some((option: Record<string, unknown>) => option.correct)).toBe(true);
  });
});

describe("mini-quiz/check", () => {
  test("во время попытки ключи не уходят — даже при пустом выборе", () => {
    const normalized = normalizeQuestion(QUESTION_ROW, { extractTextOptions: true });
    const result = miniQuizCheckResult(false, [0], normalized, false);
    expect(result).toEqual({ is_correct: null, answer_hidden: true });
    expect(JSON.stringify(result)).not.toMatch(/correct_indexes|correct_keys|answer_display|right/);
  });

  test("вне защищённой попытки разбор сохраняется", () => {
    const normalized = normalizeQuestion(QUESTION_ROW, { extractTextOptions: true });
    const result = miniQuizCheckResult(true, [0], normalized, true) as {
      is_correct: boolean | null;
      correct_indexes: number[];
      correct_keys: string[];
      answer_display: string;
    };
    expect(result.is_correct).toBe(true);
    expect(result.correct_indexes).toEqual([0]);
    expect(result.correct_keys.length).toBeGreaterThan(0);
    expect(Boolean(result.answer_display)).toBe(true);
  });
});
