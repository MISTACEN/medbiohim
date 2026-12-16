import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MasteryBadge } from "@/components/progress/MasteryBadge";

/**
 * У-806: бейдж надёжности рядом с процентом. Малая выборка — «низкая»
 * и предупреждение видно; надёжная выборка — не «низкая».
 */
describe("MasteryBadge", () => {
  it("мало данных: уровень низкая и note доступен", () => {
    render(<MasteryBadge input={{ attempts: 2, correct: 2, lastAt: "2026-12-15T10:00:00.000Z", now: "2026-12-16T10:00:00.000Z", totalQuestions: 10 }} percent={100} />);
    const badge = screen.getByTestId("mastery-badge");
    expect(badge.textContent).toContain("надёжность: низкая");
    expect(badge.getAttribute("aria-label")).toContain("Мало данных: 2 попытки");
  });

  it("достаточно данных: низкая не показывается", () => {
    render(<MasteryBadge input={{ attempts: 12, correct: 11, lastAt: "2026-12-15T10:00:00.000Z", now: "2026-12-16T10:00:00.000Z", totalQuestions: 15 }} percent={92} />);
    expect(screen.getByTestId("mastery-badge").textContent).not.toContain("низкая");
  });
});
