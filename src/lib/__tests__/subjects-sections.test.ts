import { describe, expect, it } from "vitest";
import {
  PRIMARY_SUBJECT_SLUGS,
  SUBJECT_TAB_DICTIONARY,
  sectionSignature,
  sectionsUnified,
  subjectSections,
} from "@/lib/subjects-sections";

/**
 * У-273 — единый словарь вкладок и одна модель разделов у трёх предметов.
 */
describe("единый словарь вкладок и модель разделов (У-273)", () => {
  it("словарь: восемь разделов в одном порядке с подписями", () => {
    expect(SUBJECT_TAB_DICTIONARY.map((entry) => entry.id)).toEqual([
      "plan",
      "lessons",
      "tests",
      "materials",
      "practice",
      "portal",
      "attestations",
      "progress",
    ]);
    expect(SUBJECT_TAB_DICTIONARY.map((entry) => entry.label)).toEqual([
      "План",
      "Занятия",
      "Тесты",
      "Материалы",
      "Практика",
      "Платформы",
      "Аттестации",
      "Прогресс",
    ]);
  });

  it("у трёх предметов — одна модель разделов: тот же порядок и те же подписи", () => {
    const result = sectionsUnified();
    expect(result.unified).toBe(true);
    expect(PRIMARY_SUBJECT_SLUGS).toEqual(["physiology", "histology", "chemistry_organic_physical"]);
    for (const slug of PRIMARY_SUBJECT_SLUGS) {
      const sections = subjectSections(slug);
      expect(sectionSignature(sections)).toBe("plan:План|lessons:Занятия|tests:Тесты|materials:Материалы|practice:Практика|portal:Платформы|attestations:Аттестации|progress:Прогресс");
      expect(sections).toHaveLength(8);
    }
  });

  it("подразделы одинаковы, кроме предметной вкладки «Химия» в «Практике» у химии", () => {
    const phys = subjectSections("physiology");
    const hist = subjectSections("histology");
    const chem = subjectSections("chemistry_organic_physical");
    expect(phys.map((s) => s.subtabs)).toEqual(hist.map((s) => s.subtabs));
    const chemDiff = chem.filter((section, index) => JSON.stringify(section.subtabs) !== JSON.stringify(phys[index].subtabs));
    expect(chemDiff).toEqual([{ id: "practice", label: "Практика", subtabs: ["trainers", "labs", "chem"] }]);
  });

  it("синоним слага химии даёт ту же модель разделов", () => {
    expect(sectionSignature(subjectSections("organic_chemistry"))).toBe(
      sectionSignature(subjectSections("chemistry_organic_physical")),
    );
  });

  it("неизвестный предмет получает безопасные восемь разделов", () => {
    const sections = subjectSections("unknown-subject");
    expect(sections).toHaveLength(8);
    expect(sections.map((section) => section.id)).toEqual(SUBJECT_TAB_DICTIONARY.map((entry) => entry.id));
  });
});
