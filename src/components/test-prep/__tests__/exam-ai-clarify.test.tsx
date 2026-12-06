import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { canClarifyWithAi } from "../view";

/**
 * B-112: «Не понял вопрос — спросить ИИ» открывался и в экзамене. Объяснение
 * формулировки — подсказка, поэтому в экзаменационном режиме кнопки нет.
 * Логика вынесена в чистую функцию, чтобы держать её тестом без рендера
 * всего экрана подготовки.
 */

describe("canClarifyWithAi (B-112)", () => {
  it("в экзамене подсказки ИИ нет", () => {
    expect(canClarifyWithAi("exam", false)).toBe(false);
  });

  it("в тренировке, решении и контрольном режиме — есть, пока ответ не проверен", () => {
    expect(canClarifyWithAi("prepare", false)).toBe(true);
    expect(canClarifyWithAi("solve", false)).toBe(true);
    expect(canClarifyWithAi("control", false)).toBe(true);
  });

  it("после проверки ответа подсказка скрыта во всех режимах", () => {
    for (const experience of ["prepare", "solve", "exam", "control"] as const) {
      expect(canClarifyWithAi(experience, true)).toBe(false);
    }
  });

  it("карточка вопроса действительно спрашивает разрешение у этой функции", () => {
    const source = readFileSync(
      join(process.cwd(), "src", "components", "test-prep", "QuestionCard.tsx"),
      "utf8",
    );
    expect(source).toContain("canClarifyWithAi(experience, !!page.checked[q.id])");
  });
});
