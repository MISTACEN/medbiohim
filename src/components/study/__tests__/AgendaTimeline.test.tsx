import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AgendaTimeline } from "@/components/study/AgendaTimeline";
import type { AgendaItem } from "@/lib/study/agenda";

/** B-021: «24 занятий» вместо «24 занятия» в сводке ленты. */
function lesson(index: number): AgendaItem {
  return {
    id: `lesson-${index}`,
    kind: "lesson",
    label: "занятие",
    title: `Занятие ${index}`,
    subject: "Гистология",
    date: `2026-12-${String((index % 20) + 1).padStart(2, "0")}`,
    time: "09:00",
    urgent: false,
  };
}

describe("AgendaTimeline: склонение счётчиков", () => {
  it("пишет «24 занятия»", () => {
    render(
      <AgendaTimeline
        agenda={Array.from({ length: 24 }, (_, i) => lesson(i))}
        loading={false}
        onPrep={vi.fn()}
      />,
    );
    expect(screen.getByText(/24 занятия/)).toBeInTheDocument();
    expect(screen.queryByText(/24 занятий/)).toBeNull();
  });

  it("пишет «1 занятие»", () => {
    render(<AgendaTimeline agenda={[lesson(0)]} loading={false} onPrep={vi.fn()} />);
    expect(screen.getByText(/1 занятие/)).toBeInTheDocument();
  });

  it("пишет «5 занятий»", () => {
    render(
      <AgendaTimeline
        agenda={Array.from({ length: 5 }, (_, i) => lesson(i))}
        loading={false}
        onPrep={vi.fn()}
      />,
    );
    expect(screen.getByText(/5 занятий/)).toBeInTheDocument();
  });
});
