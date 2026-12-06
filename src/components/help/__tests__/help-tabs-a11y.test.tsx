import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

/**
 * B-216: у вкладок /help был только `role="tab"` и `aria-selected`, но не было
 * `role="tabpanel"` и `aria-controls` — скринридер объявлял кнопку вкладки и не
 * связывал её с содержимым. Тест держит связку «вкладка ↔ панель».
 */

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

import { HelpTabs } from "../HelpTabs";

function renderTabs() {
  render(
    <HelpTabs
      initialTab="faq"
      faqSection={<p>Ответ на частый вопрос</p>}
      newsSection={<p>Лента изменений</p>}
    />,
  );
}

describe("HelpTabs: вкладки связаны с панелями (B-216)", () => {
  it("у каждой вкладки есть aria-controls на существующую панель", () => {
    renderTabs();
    for (const [name, panelId] of [
      [/Справка/, "help-panel-faq"],
      [/Что нового/, "help-panel-news"],
    ] as const) {
      const tab = screen.getByRole("tab", { name });
      expect(tab).toHaveAttribute("aria-controls", panelId);
      expect(document.getElementById(panelId)).not.toBeNull();
    }
  });

  it("панель помечена role=tabpanel и ссылается на свою вкладку", () => {
    renderTabs();
    const faqPanel = document.getElementById("help-panel-faq");
    expect(faqPanel).toHaveAttribute("role", "tabpanel");
    expect(faqPanel).toHaveAttribute("aria-labelledby", "help-tab-faq");
  });

  it("неактивная панель скрыта, клик по вкладке переключает видимую", () => {
    renderTabs();
    expect(document.getElementById("help-panel-faq")).not.toHaveAttribute("hidden");
    expect(document.getElementById("help-panel-news")).toHaveAttribute("hidden");

    fireEvent.click(screen.getByRole("tab", { name: /Что нового/ }));

    expect(document.getElementById("help-panel-news")).not.toHaveAttribute("hidden");
    expect(document.getElementById("help-panel-faq")).toHaveAttribute("hidden");
  });
});
