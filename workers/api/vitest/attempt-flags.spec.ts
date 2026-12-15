import { describe, expect, it } from "vitest";

/**
 * Признак пустой попытки: закрыта без ответов — не «0 %», а «не начинал».
 */
import { isEmptyAttempt } from "../src/lib/attempt-flags";

describe("пустая попытка", () => {
  it("ноль максимума и ноль баллов — пустая (это и есть закрытая без ответов)", () => {
    expect(isEmptyAttempt({ max_score: 0, score: 0, status: "submitted" })).toBe(true);
    expect(isEmptyAttempt({ max_score: null, score: null })).toBe(true);
  });

  it("ноль баллов при ненулевом максимуме — честный провал, не пустая", () => {
    expect(isEmptyAttempt({ max_score: 3, score: 0 })).toBe(false);
  });

  it("есть баллы — не пустая", () => {
    expect(isEmptyAttempt({ max_score: 1, score: 1 })).toBe(false);
  });

  it("строки-числа из PostgREST читаются как числа, а не как строки-пустышки", () => {
    expect(isEmptyAttempt({ max_score: "0.00", score: "0.00" })).toBe(true);
    expect(isEmptyAttempt({ max_score: "2.00", score: "0.00" })).toBe(false);
  });

  it("нет строки — считаем пустой, чтобы не рисовать процент из ничего", () => {
    expect(isEmptyAttempt(null)).toBe(true);
    expect(isEmptyAttempt(undefined)).toBe(true);
  });
});
