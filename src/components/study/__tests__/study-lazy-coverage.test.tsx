import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * У-222 (шаг 6 плана /study, T-06): тяжёлые разделы ниже сгиба не грузятся в
 * первом чанке. Тест-«крыса» на регресс: страница не возвращает статические
 * импорты StudySection / ExamAgent / StudyAssistant / AssignmentsSection /
 * AcademicSection, а ленивые обёртки идут через `next/dynamic` с `ssr: false`
 * и монтируются через LazyBelowFold.
 */

const read = (...parts: string[]) => readFileSync(join(process.cwd(), ...parts), "utf8");

const HEAVY = [
  { component: "StudySection", wrapper: "StudySectionLazy" },
  { component: "ExamAgent", wrapper: "ExamAgentLazy" },
  { component: "StudyAssistant", wrapper: "StudyAssistantLazy" },
  { component: "AssignmentsSection", wrapper: "AssignmentsSectionLazy" },
  { component: "AcademicSection", wrapper: "AcademicSectionLazy" },
];

describe("У-222: lazy ниже сгиба на /study", () => {
  it("страница не импортирует тяжёлые разделы статически", () => {
    const page = read("src", "app", "study", "page.tsx");
    for (const { component } of HEAVY) {
      expect(page, `${component} должен грузиться лениво`).not.toMatch(
        new RegExp(`from "@\\/components\\/(?:learning|study)\\/${component}"`),
      );
    }
    // А вот ленивые обёртки — импортируются, и через них страница их и рендерит.
    expect(page).toContain('from "@/components/study/lazy-sections"');
    for (const { wrapper } of HEAVY) expect(page, wrapper).toContain(wrapper);
  });

  it("каждая ленивая обёртка — next/dynamic с ssr: false", () => {
    const lazy = read("src", "components", "study", "lazy-sections.tsx");
    expect(lazy).toContain('import dynamic from "next/dynamic"');
    const dynamicCalls = lazy.match(/dynamic\(/g) || [];
    expect(dynamicCalls.length).toBeGreaterThanOrEqual(HEAVY.length);
    expect((lazy.match(/ssr: false/g) || []).length).toBeGreaterThanOrEqual(HEAVY.length);
    for (const { wrapper, component } of HEAVY) {
      expect(lazy, wrapper).toMatch(new RegExp(`export const ${wrapper} = dynamic\\(`));
      expect(lazy, `${wrapper} → ${component}`).toContain(`/${component}"`);
    }
  });

  it("ленивые секции стоят под LazyBelowFold, а не в первом рендере", () => {
    const page = read("src", "app", "study", "page.tsx");
    for (const { wrapper } of HEAVY) {
      const at = page.indexOf(`<${wrapper}`);
      expect(at, `${wrapper} не отрисован на странице`).toBeGreaterThan(0);
      const before = page.slice(0, at);
      expect(before.lastIndexOf("LazyBelowFold"), `${wrapper} вне LazyBelowFold`).toBeGreaterThan(before.lastIndexOf("</LazyBelowFold>"));
    }
  });

  it("подробный прогресс живёт на /progress (ProgressPage), а не на /study", () => {
    // Ф6-03: подробный прогресс переехал на /progress (ProgressPage), поэтому в
    // списке T-06 он закрыт переездом, а не ещё одним dynamic(). Старый
    // ProgressSection удалён — его виджет симуляций переехал в ProgressPage.
    const page = read("src", "app", "study", "page.tsx");
    expect(page).not.toContain("ProgressSection");
    const progressPage = read("src", "app", "progress", "page.tsx");
    expect(progressPage).toContain('from "@/components/study/ProgressPage"');
  });
});
