import { describe, expect, it } from "vitest";

import { bankKind, bankTypeLabel } from "@/components/questions/bank-kind";

/**
 * У-520: архивный банк билетов кафедры хранит неканонические типы («mc»,
 * «case», «preparation»). Разбирает их реестр `@/lib/question-types`, а не
 * локальные списки; тест фиксирует, под какой кнопкой фильтра окажется вопрос.
 */
describe("bankKind: тип из банка → ключ фильтра", () => {
  it.each([["mc"], ["mcq"], ["multiple"], ["single"], ["single_choice"]])(
    "«%s» попадает под фильтр «Тесты»",
    (type) => {
      expect(bankKind(type)).toBe("mcq");
    },
  );

  it.each([["open"], ["case"], ["preparation"], ["ticket"], ["short_answer"], ["essay"]])(
    "открытый тип «%s» попадает под фильтр «Открытые»",
    (type) => {
      expect(bankKind(type)).toBe("open");
    },
  );

  it("«theory» остаётся отдельной кнопкой фильтра", () => {
    expect(bankKind("theory")).toBe("theory");
    expect(bankKind("Theory")).toBe("theory");
  });

  it("закрытые типы не про выбор вариантов в фильтр не попадают", () => {
    expect(bankKind("matching")).toBe("");
    expect(bankKind("ordering")).toBe("");
    expect(bankKind("cloze")).toBe("");
  });

  it("пустой и неизвестный тип — без фильтра", () => {
    expect(bankKind("")).toBe("");
    expect(bankKind(null)).toBe("");
    expect(bankKind(undefined)).toBe("");
    expect(bankKind("неведомый")).toBe("");
  });
});

describe("bankTypeLabel: подпись бейджа", () => {
  it("знакомые типы подписаны по реестру", () => {
    expect(bankTypeLabel("mcq")).toBe("Тест");
    expect(bankTypeLabel("mc")).toBe("Тест");
    expect(bankTypeLabel("open")).toBe("Открытый");
    expect(bankTypeLabel("theory")).toBe("Теория");
  });

  it("неканонические типы банка тоже получают подпись", () => {
    expect(bankTypeLabel("case")).toBe("Открытый");
    expect(bankTypeLabel("preparation")).toBe("Открытый");
  });

  it("у неизвестного типа бейджа нет", () => {
    expect(bankTypeLabel("неведомый")).toBe("");
    expect(bankTypeLabel("")).toBe("");
    expect(bankTypeLabel(null)).toBe("");
  });
});
