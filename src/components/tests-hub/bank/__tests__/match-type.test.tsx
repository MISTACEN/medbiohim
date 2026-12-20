import { describe, expect, it } from "vitest";

import { isMatchQuestionType } from "@/components/tests-hub/bank/model";

/**
 * У-519: банк вопросов больше не держит свою копию написаний соответствия —
 * `match` / `matching` / легаси `conformity` читает реестр `@/lib/question-types`.
 */
describe("У-519: тип «соответствие» в банке вопросов — из реестра", () => {
  it("канон и легаси-написания соответствия распознаются", () => {
    for (const type of ["matching", "match", "conformity", "MATCHING", " match "]) {
      expect(isMatchQuestionType(type), type).toBe(true);
    }
  });

  it("другие типы и пустые значения — не соответствие", () => {
    for (const type of ["mcq", "multiple", "ordering", "sequence", "open", "", null, undefined]) {
      expect(isMatchQuestionType(type), String(type)).toBe(false);
    }
  });
});
