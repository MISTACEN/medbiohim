import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SubjectPracticePanels } from "@/components/subjects/SubjectPracticePanels";
import type { SubjectController } from "@/components/subjects/useSubjectPage";

/**
 * У-111 / B-228: ссылки на тесты на вкладке «Прогресс» предмета упирались в
 * нижнюю навигацию. Контракт: секция прогресса обёрнута в page-above-nav
 * (запас под фиксированное меню), а ссылки-строки не ниже 44 px.
 */
function fakePage() {
  return {
    tab: "progress",
    slug: "physiology",
    subject: { id: "s-1", name: "Физиология" },
    subjectId: "s-1",
    histology: false,
    selectTab: () => {},
    tests: [
      { id: "t-1", title: "Тест крови", questions_count: 20 },
      { id: "t-2", title: "Тест сердца", questions_count: 15 },
    ],
    materials: [{ id: "m-1" }],
    progress: null,
    planSummary: null,
  } as unknown as SubjectController;
}

describe("У-111: вкладка «Прогресс» над нижней навигацией", () => {
  it("секция прогресса имеет page-above-nav, ссылки тестов — 44 px", () => {
    render(<SubjectPracticePanels page={fakePage()} />);

    const heading = screen.getByRole("heading", { name: "Прогресс" });
    const wrapper = heading.closest(".page-above-nav");
    expect(wrapper).toBeTruthy();

    const links = screen.getAllByRole("link").filter((a) => a.getAttribute("href")?.startsWith("/tests/preparation/"));
    expect(links).toHaveLength(2);
    for (const link of links) {
      const cls = link.className.split(/\s+/);
      expect(cls).toEqual(expect.arrayContaining(["inline-flex", "min-h-11"]));
    }
  });
});
