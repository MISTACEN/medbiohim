import { describe, expect, it } from "vitest";

import {
  guideSourceLines,
  guideVerification,
} from "@/components/trainers/guide-verification";

describe("Ф3-07: источник методички", () => {
  it("понимает сид кафедры: type/id/note", () => {
    const lines = guideSourceLines([
      {
        type: "lecture",
        id: "lec-hist-embryology",
        note: "Комплекс осевых органов: хорда, нервная трубка.",
      },
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0].label).toBe(
      "лекция · lec-hist-embryology · Комплекс осевых органов: хорда, нервная трубка.",
    );
  });

  it("понимает тип клиента: manual/page/url и делает ссылку", () => {
    const lines = guideSourceLines([
      { manual: "Методичка кафедры, занятие 4", page: 12, url: "https://example.org/manual.pdf" },
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0].label).toBe("методичка · Методичка кафедры, занятие 4 · с. 12");
    expect(lines[0].href).toBe("https://example.org/manual.pdf");
  });

  it("строку-источник показывает как есть, пустое — пропускает", () => {
    expect(guideSourceLines(["Гистология, атлас Быкова"]).map((line) => line.label)).toEqual([
      "Гистология, атлас Быкова",
    ]);
    expect(guideSourceLines([])).toEqual([]);
    expect(guideSourceLines(null)).toEqual([]);
    expect(guideSourceLines([{ note: "   " }])).toEqual([]);
    // Ссылка только https/http: javascript: из БД не должен стать ссылкой.
    expect(guideSourceLines([{ text: "файл", url: "javascript:alert(1)" }])[0].href).toBeUndefined();
  });
});

describe("Ф3-07: статус проверки берётся из данных", () => {
  it("без источников — «источник не указан», а не «проверено»", () => {
    const state = guideVerification({ sources: [] });
    expect(state.state).toBe("no_source");
    expect(state.label).toBe("источник не указан");
  });

  it("источник без отметки — «требует сверки»", () => {
    const state = guideVerification({
      sources: [{ type: "lecture", id: "lec-hist-embryology" }],
    });
    expect(state.state).toBe("needs_review");
    expect(state.label).toBe("требует сверки");
  });

  it("явная отметка verified/status даёт «проверено»", () => {
    expect(guideVerification({ sources: [{ type: "manual", verified: true }] }).state).toBe(
      "verified",
    );
    expect(
      guideVerification({ sources: [{ type: "manual", status: "Проверено" }] }).state,
    ).toBe("verified");
    // plan_status из карточки банка тоже считается отметкой.
    expect(
      guideVerification({ sources: [{ type: "manual" }], plan_status: "ПРОВЕРЕНО" }).state,
    ).toBe("verified");
  });

  it("прочий plan_status не выдаёт сверку за проверенную", () => {
    expect(
      guideVerification({ sources: [{ type: "manual" }], plan_status: "ПРИВЯЗАНО" }).state,
    ).toBe("needs_review");
    expect(guideVerification({ sources: [], plan_status: "ПРИВЯЗАНО" }).state).toBe("no_source");
  });
});
