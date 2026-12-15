import { describe, expect, it } from "vitest";

/**
 * Уровни уверенности (Том II): «узнаю / воспроизвожу / применяю».
 *
 * Правило легко сделать нечестным в обе стороны: разобранная ошибка не должна
 * навсегда портить уровень, а один угаданный ответ не должен его поднимать.
 */
import {
  APPLY_STREAK,
  CONFIDENCE_LABELS,
  confidenceCounts,
  confidenceLabel,
  confidenceOf,
  nextConfidenceFrom,
  type ConfidenceAnswer,
} from "../src/lib/confidence";

const at = (n: number) => `2026-12-${String(10 + n).padStart(2, "0")}T10:00:00Z`;
const wrong = (n: number): ConfidenceAnswer => ({ is_correct: false, answered_at: at(n) });
const right = (n: number): ConfidenceAnswer => ({ is_correct: true, answered_at: at(n) });

describe("уверенность: уровни по истории ответов", () => {
  it("нет ответов — «не пробовал»", () => {
    expect(confidenceOf([])).toBe("new");
    expect(confidenceOf(null as unknown as ConfidenceAnswer[])).toBe("new");
  });

  it("один верный ответ — воспроизводит, но не применяет", () => {
    expect(confidenceOf([right(1)])).toBe("reproduce");
  });

  it("один неверный ответ — только узнаёт", () => {
    expect(confidenceOf([wrong(1)])).toBe("recognize");
  });

  it("ошибка, потом верно — применяет (разобрался, а не угадал)", () => {
    expect(confidenceOf([wrong(1), right(2)])).toBe("apply");
    expect(CONFIDENCE_LABELS.apply).toBe("применяю");
  });

  it("неверный последний ответ опускает уровень, даже если раньше было верно", () => {
    expect(confidenceOf([right(1), wrong(2)])).toBe("recognize");
  });

  it("порядок аргументов не важен: функция сортирует по времени сама", () => {
    expect(confidenceOf([right(2), wrong(1)])).toBe("apply");
  });

  it("несколько верных подряд без ошибки — воспроизводит, осторожность осознанная", () => {
    expect(confidenceOf([right(1), right(2), right(3)])).toBe("reproduce");
    expect(APPLY_STREAK).toBe(1);
  });

  it("null-вердикт (не проверено) не считается ни верным, ни неверным", () => {
    // Последний ответ не проверен — показываем «узнаю», а не «применяю».
    expect(confidenceOf([{ is_correct: null, answered_at: at(3) }, right(1)])).toBe("recognize");
  });

  it("пустые записи не ломают расчёт", () => {
    expect(confidenceOf([{} as ConfidenceAnswer])).toBe("recognize");
    expect(confidenceLabel("new")).toBe("не пробовал");
  });
});

describe("уверенность: сводка по теме", () => {
  it("считает три уровня и решённые", () => {
    const got = confidenceCounts([
      { confidence: "recognize" }, { confidence: "reproduce" }, { confidence: "apply" }, { confidence: "apply" },
    ]);
    expect(got).toEqual({ recognition: 1, reproduction: 1, application: 2, solved: 4 });
  });

  it("нетронутые вопросы и мусор не считаются решёнными", () => {
    const got = confidenceCounts([{ confidence: "new" }, {}, { confidence: "что-то" }]);
    expect(got).toEqual({ recognition: 0, reproduction: 0, application: 0, solved: 0 });
  });

  it("пустой список — нули, а не ошибка", () => {
    expect(confidenceCounts([])).toEqual({ recognition: 0, reproduction: 0, application: 0, solved: 0 });
  });
});

describe("уверенность: запись в базу (инкрементально)", () => {
  it("первый верный ответ — воспроизводит", () => {
    expect(nextConfidenceFrom("new", true)).toBe("reproduce");
    expect(nextConfidenceFrom(null, true)).toBe("reproduce");
  });

  it("первый неверный ответ — узнаёт", () => {
    expect(nextConfidenceFrom("new", false)).toBe("recognize");
    expect(nextConfidenceFrom(null, null)).toBe("recognize");
  });

  it("верный ответ после ошибки поднимает до «применяю»", () => {
    expect(nextConfidenceFrom("recognize", true)).toBe("apply");
  });

  it("верный ответ не понижает «применяю»", () => {
    expect(nextConfidenceFrom("apply", true)).toBe("apply");
  });

  it("неверный ответ опускает любой уровень до «узнаю»", () => {
    expect(nextConfidenceFrom("apply", false)).toBe("recognize");
    expect(nextConfidenceFrom("reproduce", false)).toBe("recognize");
  });

  it("мусор вместо уровня читается как «не пробовал»", () => {
    expect(nextConfidenceFrom("что-то" as never, true)).toBe("reproduce");
  });

  it("инкрементальное правило совпадает с пересчётом истории", () => {
    // «Было верно один раз» + «верно снова без ошибки» = воспроизведение,
    // как и при пересчёте истории (несколько верных подряд).
    const history = confidenceOf([right(1), right(2)]);
    const incremental = nextConfidenceFrom(nextConfidenceFrom("new", true), true);
    expect(incremental).toBe(history);
  });
});
