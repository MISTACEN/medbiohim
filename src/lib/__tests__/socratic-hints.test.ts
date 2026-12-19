import { describe, expect, it } from "vitest";
import {
  MAX_HINT_STEPS,
  canShowHint,
  detectQuestionKind,
  hintForStep,
  type SocraticQuestionInput,
} from "../socratic-hints";

const single: SocraticQuestionInput & { answer?: string } = {
  text: "Какой гормон снижает уровень глюкозы крови?",
  options: ["Глюкагон", "Инсулин", "Кортизол"],
  answer: "2",
};

const multiple: SocraticQuestionInput & { answer?: string } = {
  text: "Выберите все верные утверждения о фазах потенциала действия",
  options: ["Деполяризация", "Плато", "Реполяризация"],
  answer: "1,2",
};

const ordering: SocraticQuestionInput & { answer?: string } = {
  text: "Расположите в правильной последовательности фазы сердечного цикла",
  options: ["Систола предсердий", "Систола желудочков", "Диастола"],
  answer: "1,2,3",
};

const match: SocraticQuestionInput & { answer?: string } = {
  text: "Установите соответствие между гормоном и его действием",
  options: [],
  match: {
    left: ["Инсулин", "Глюкагон"],
    right: ["Снижает глюкозу", "Повышает глюкозу"],
  },
  answer: "А-1; Б-2",
};

describe("socratic-hints: шаги", () => {
  it("разрешает только два шага подсказок", () => {
    expect(MAX_HINT_STEPS).toBe(2);
    expect(canShowHint(0)).toBe(false);
    expect(canShowHint(1)).toBe(true);
    expect(canShowHint(2)).toBe(true);
    expect(canShowHint(3)).toBe(false);
  });

  it("для каждого типа задания даёт непустые разные подсказки на шаги 1 и 2", () => {
    for (const question of [single, multiple, ordering, match]) {
      const first = hintForStep(question, 1);
      const second = hintForStep(question, 2);
      expect(first.trim().length).toBeGreaterThan(20);
      expect(second.trim().length).toBeGreaterThan(20);
      expect(first).not.toBe(second);
      expect(hintForStep(question, 3)).toBe("");
    }
  });

  it("определяет тип задания по полям вопроса", () => {
    expect(detectQuestionKind(single)).toBe("single");
    expect(detectQuestionKind(multiple)).toBe("multiple");
    expect(detectQuestionKind(ordering)).toBe("ordering");
    expect(detectQuestionKind(match)).toBe("match");
  });
});

describe("socratic-hints: эталон не раскрывается", () => {
  it("подсказка не содержит текста верного варианта, номера ответа и цифр", () => {
    for (const step of [1, 2] as const) {
      const hint = hintForStep(single, step);
      // Верный вариант в ключе — «2» / «Инсулин»: ни то, ни другое не утекает.
      expect(hint).not.toContain("Инсулин");
      expect(hint).not.toContain("Правильный ответ");
      expect(hint).not.toMatch(/[0-9]/);
    }
  });

  it("текст подсказки не зависит от поля answer", () => {
    const withOne: SocraticQuestionInput & { answer?: string } = { ...single, answer: "1" };
    const withThree: SocraticQuestionInput & { answer?: string } = { ...single, answer: "3" };
    const first = hintForStep(withOne, 1);
    const second = hintForStep(withThree, 1);
    expect(first).toBe(second);
    expect(hintForStep(single, 1)).toBe(first);
    expect(hintForStep(single, 1)).not.toBe(hintForStep(single, 2));
  });
});
