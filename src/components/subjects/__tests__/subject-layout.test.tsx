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
  it("набор разделов одинаков у всех предметов — 8 из 8", () => {
    // B-169: раньше «Занятия» были только у физиологии, «Платформы» скрывались
    // без внешних ссылок — 7 / 8 / 7. Теперь состав меню не зависит от данных.
    expect(navIdsFor()).toEqual(["plan", "lessons", "tests", "materials", "practice", "portal", "attestations", "progress"]);
    expect(navIdsFor()).toHaveLength(8);
    for (const flags of [{}, { lessons: true }, { portal: true }, { lessons: true, portal: true }]) {
      expect(navIdsFor(flags), `флаги ${JSON.stringify(flags)} не должны менять состав`).toEqual(navIdsFor());
    }
  });

  it("разделы идут строго в порядке NAV_ORDER", () => {
    const positions = navIdsFor().map((id) => NAV_ORDER.indexOf(id));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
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

describe("тренажёры: канонический id и старый алиас", () => {
  it("канонический id — trainers, ?tab=trainer ведёт туда же", () => {
    expect(PRACTICE_SUBNAV.map((t) => t.id)).toContain("trainers");
    expect(GROUP_DEFAULT.practice).toBe("trainers");
    expect(normalizeTab("trainer")).toBe("trainers");
    expect(normalizeTab("cards")).toBe("trainers");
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
