import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

import { PlanTab } from "@/components/subjects/PlanTab";

/**
 * Ф7-06: тема плана адресуется ссылкой «?tab=plan&topic=<id>».
 *
 * Обратное направление (тема → её материалы) — чип «материалы по теме» с
 * `?tab=materials&topic=<id>`; сам адрес `?topic=<id>` подсвечивает строку темы
 * и прокручивает к ней, чтобы ссылка из библиотеки не открывала план «сверху».
 */
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: ReactNode }) => <a href={href}>{children}</a>,
}));

const MODULES: any[] = [
  {
    id: "mod-1",
    title: "Модуль 1 · Эпителии",
    topics: [
      { id: "t1", title: "Эпителиальные ткани" },
      { id: "t2", title: "Кровь и лимфа" },
    ],
  },
];

function renderPlan(overrides: Partial<Parameters<typeof PlanTab>[0]> = {}) {
  const onSelectTab = vi.fn();
  render(
    <PlanTab
      // План без ленты занятий: проверяется ветка модулей, а не PlanTimeline.
      plan={null}
      resourceErrors={{}}
      planSessions={[]}
      planSummary={null}
      modules={MODULES}
      topicItems={[]}
      topicProgressById={new Map()}
      topicBusy={null}
      cycleTopicStatus={vi.fn()}
      openTopicMaterial={vi.fn()}
      onSelectTab={onSelectTab}
      onOpenLecture={vi.fn()}
      isAdmin={false}
      subjectHref="/subjects/physiology"
      {...overrides}
    />,
  );
  return { onSelectTab };
}

/** Строка темы: контейнер с id `topic-<id>`. */
function topicRow(id: string): HTMLElement {
  const node = document.getElementById(`topic-${id}`);
  expect(node).not.toBeNull();
  return node as HTMLElement;
}

const HIGHLIGHT = "primary-soft";

beforeEach(() => {
  // jsdom не реализует scrollIntoView — без заглушки useEffect падает.
  Element.prototype.scrollIntoView = vi.fn() as unknown as typeof Element.prototype.scrollIntoView;
  window.history.replaceState({}, "", "/subjects/physiology?tab=plan");
});

describe("тема плана как адресуемая строка", () => {
  it("у каждой темы есть якорь id=topic-<id> и ссылка на её материалы", () => {
    renderPlan();

    expect(topicRow("t1").id).toBe("topic-t1");
    expect(topicRow("t2").id).toBe("topic-t2");

    const links = screen.getAllByRole("link", { name: "материалы по теме" });
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/subjects/physiology?tab=materials&topic=t1",
      "/subjects/physiology?tab=materials&topic=t2",
    ]);
  });

  it("?topic=<id> подсвечивает строку и прокручивает к ней", () => {
    window.history.replaceState({}, "", "/subjects/physiology?tab=plan&topic=t2");
    renderPlan();

    expect(topicRow("t2").className).toContain(HIGHLIGHT);
    expect(topicRow("t1").className).not.toContain(HIGHLIGHT);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it("без параметра подсветки нет и прокрутка не выполняется", () => {
    renderPlan();

    expect(topicRow("t1").className).not.toContain(HIGHLIGHT);
    expect(topicRow("t2").className).not.toContain(HIGHLIGHT);
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it("?topic=<неизвестный id> ничего не ломает и не подсвечивает чужие строки", () => {
    window.history.replaceState({}, "", "/subjects/physiology?tab=plan&topic=ghost");
    renderPlan();

    expect(topicRow("t1").className).not.toContain(HIGHLIGHT);
    expect(topicRow("t2").className).not.toContain(HIGHLIGHT);
    expect(screen.getAllByRole("link", { name: "материалы по теме" })).toHaveLength(2);
  });
});
