import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * OS-HOME-LAUNCHER (инкремент 1): плитка «Быстрые действия» на главной.
 * Проверяем рендер ссылок, скрытие/возврат через «Настроить» (home_layout)
 * и то, что раскладка без плитки сохраняется и читается обратно.
 */

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { HomeDashboard } from "@/components/home/HomeDashboard";
import { QuickActionsWidget } from "@/components/home/QuickActionsWidget";
import { homeWidgets } from "@/components/home/HomeWidgets";
import {
  defaultHomeLayout,
  hiddenWidgetIds,
  loadLocalHome,
  parseLayout,
  saveLocalHome,
  type HomeLayout,
} from "@/lib/home-layout";

const HREFS = ["/study", "/tests", "/library", "/workshop", "/today"];

function Harness({ initial }: { initial: HomeLayout }) {
  const [layout, setLayout] = useState(initial);
  return (
    <HomeDashboard
      layout={layout}
      note=""
      sync="idle"
      widgets={{ quickActions: <QuickActionsWidget />, note: <p>Моя заметка</p> }}
      onChange={setLayout}
      onReset={() => setLayout(defaultHomeLayout())}
    />
  );
}

beforeEach(() => {
  localStorage.clear();
});

describe("QuickActionsWidget — «Быстрые действия»", () => {
  it("рендерит плитку со ссылками на учёбу, тесты, библиотеку, мастерскую и «сегодня»", () => {
    render(<QuickActionsWidget />);
    expect(screen.getByRole("heading", { name: "Быстрые действия" })).toBeInTheDocument();
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(links).toEqual(HREFS);
  });

  it("рендерится на главной в стандартной раскладке и скрывается через «Настроить»", () => {
    render(<Harness initial={defaultHomeLayout()} />);
    expect(screen.getByRole("heading", { name: "Быстрые действия" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Настроить" }));
    fireEvent.click(screen.getByRole("button", { name: "Убрать блок «Быстрые действия»" }));

    expect(screen.queryByRole("heading", { name: "Быстрые действия" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Учёба/ })).not.toBeInTheDocument();

    // Скрытая плитка ждёт в «Добавить блок» и возвращается обратно.
    fireEvent.click(screen.getByRole("button", { name: /Быстрые действия/ }));
    expect(screen.getByRole("heading", { name: "Быстрые действия" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Учёба/ })).toHaveAttribute("href", "/study");
  });

  it("скрытая плитка остаётся в home_layout скрытой и не теряется при сохранении", () => {
    const hidden = defaultHomeLayout().filter((widget) => widget.id !== "quickActions");
    expect(hiddenWidgetIds(hidden)).toContain("quickActions");

    saveLocalHome({ layout: hidden, note: "" }, "u-1");
    const stored = loadLocalHome("u-1");
    expect(stored?.layout.map((widget) => widget.id)).not.toContain("quickActions");

    // Раскладка с явно включённой плиткой сохраняется и читается обратно.
    const shown = defaultHomeLayout().map((widget) =>
      widget.id === "quickActions" ? { ...widget, span: "half" as const } : widget,
    );
    saveLocalHome({ layout: shown, note: "" }, "u-1");
    expect(loadLocalHome("u-1")?.layout).toContainEqual({ id: "quickActions", span: "half" });
    expect(parseLayout([{ id: "quickActions", span: "half" }])).toEqual([{ id: "quickActions", span: "half" }]);
  });

  it("homeWidgets отдаёт плитку по id quickActions", () => {
    const page = {
      summary: { date: "2026-12-21", isToday: true, rows: [] },
      summaryIsTomorrow: false,
      activeHomeworks: [],
      academic: null,
      subjects: [],
    };
    expect(homeWidgets(page as never).quickActions).toBeTruthy();
  });
});
