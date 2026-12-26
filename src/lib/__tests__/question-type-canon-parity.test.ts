import { describe, expect, it } from "vitest";

import { QUESTION_TYPES } from "@/lib/question-types";
import { normalizeQuestion } from "../../../workers/api/src/lib/legacy-ports/question-format.js";

/**
 * Паритет реестра типов и серверного канона (пак 5, стр. 52).
 *
 * `is_closed` в ответе API приходит из `normalizeQuestion` (question-format.js),
 * а не из клиентского реестра. Если канон не знает написания типа, вопрос
 * открытого типа с вариантами становится закрытым (и наоборот) — студент
 * получает не тот ввод и не ту проверку. Тест держит матрицу «вид реестра =
 * is_closed сервера при вариантах» и все легаси-написания.
 */
function serverClosed(type: string, withOptions: boolean): boolean {
  const payload: Record<string, unknown> = { type, text: "Проба", answer: "1" };
  if (withOptions) payload.options = ["Альфа", "Бета"];
  return normalizeQuestion(payload).is_closed === true;
}

describe("канон типов вопросов: реестр и сервер не расходятся", () => {
  it("для каждого типа id реестра серверная закрытость совпадает с видом", () => {
    for (const descriptor of QUESTION_TYPES) {
      const expected = descriptor.kind === "closed";
      expect(serverClosed(descriptor.id, true), `${descriptor.id} (${descriptor.kind})`).toBe(expected);
    }
  });

  it("каждое легаси-написание читается сервером так же, как канонический id", () => {
    for (const descriptor of QUESTION_TYPES) {
      const expected = descriptor.kind === "closed";
      for (const alias of descriptor.aliases) {
        expect(serverClosed(alias, true), `${alias} → ${descriptor.id}`).toBe(expected);
      }
    }
  });

  it("открытый тип с вариантами остаётся открытым — это была дыра до правки канона", () => {
    for (const type of ["open_text", "short_text", "clinical_case", "structure_formula", "formula", "task", "main"]) {
      expect(serverClosed(type, true), type).toBe(false);
    }
  });
});
