import { describe, expect, it } from "vitest";

import {
  ATTESTATION_SUBNAV,
  GROUP_DEFAULT,
  GROUP_OF,
  MATERIAL_SUBNAV,
  NAV_LABELS,
  NAV_ORDER,
  PRACTICE_SUBNAV,
  TEST_SUBNAV,
  navIdsFor,
  normalizeTab,
  practiceNavLabel,
} from "@/components/subjects/tabs-config";

/**
 * B-168/B-169: у каждого предмета разделы стояли по-своему — «Занятия» были
 * только у физиологии, «Лекции» — у всех, кроме физиологии, «Тренажёры»
 * назывались по-разному. Порядок и подписи теперь объявлены один раз.
 */
describe("раскладка страницы предмета", () => {
  it("базовый набор разделов идёт в одном порядке", () => {
    expect(navIdsFor()).toEqual(["plan", "tests", "materials", "practice", "attestations", "progress"]);
  });

  it("дополнительные разделы встают на своё место, а не в конец наугад", () => {
    expect(navIdsFor({ lessons: true, portal: true })).toEqual(
      ["plan", "lessons", "tests", "materials", "practice", "portal", "attestations", "progress"],
    );
    // порядок — подпоследовательность NAV_ORDER при любой комбинации флагов
    for (const flags of [{}, { lessons: true }, { portal: true }, { lessons: true, portal: true }]) {
      const ids = navIdsFor(flags);
      const positions = ids.map((id) => NAV_ORDER.indexOf(id));
      expect(positions).toEqual([...positions].sort((a, b) => a - b));
    }
  });

  it("подразделы одинаковы у всех предметов и подписаны одинаково", () => {
    expect(TEST_SUBNAV.map((t) => t.label)).toEqual(["Тесты", "База вопросов"]);
    expect(MATERIAL_SUBNAV.map((t) => t.label)).toEqual(["Лекции", "Материалы"]);
    expect(PRACTICE_SUBNAV.map((t) => t.label)).toEqual(["Тренажёры", "Лабораторные"]);
    // «Экзамен / Билеты», «Аттестации» и «Коллоквиум» — один раздел с осью kind.
    expect(ATTESTATION_SUBNAV.map((t) => t.label)).toEqual(["Аттестации"]);
  });

  it("у каждого раздела есть подпись", () => {
    for (const id of NAV_ORDER) expect(NAV_LABELS[id]).toBeTruthy();
  });

  // B-168: под словом «Практика» у гистологии тренажёр, у остальных — база вопросов.
  it("подпись практики называет её содержимое", () => {
    expect(practiceNavLabel("histology")).toBe("Практикум");
    expect(practiceNavLabel("physiology")).toBe("База вопросов");
    expect(practiceNavLabel("chemistry_organic_physical")).toBe("База вопросов");
  });
});

describe("алиасы раздела «Аттестации»", () => {
  it("старые вкладки ведут в один раздел, тип работы — в ?kind=", async () => {
    for (const old of ["exam", "colloquium", "tickets"]) {
      expect(normalizeTab(old)).toBe("attestations");
    }
    for (const alias of ["exam", "colloquium"] as const) {
      expect(GROUP_OF[alias]).toBe("attestations");
    }
    expect(GROUP_DEFAULT.attestations).toBe("attestations");
    expect(NAV_LABELS.attestations).toBe("Аттестации");
  });
});
