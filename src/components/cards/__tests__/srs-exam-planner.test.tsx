import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/** У-799: «План к экзамену» — предпросмотр и пересчёт очереди. */
const preview = vi.fn();
const apply = vi.fn();
vi.mock("@/lib/api/srs-exam", () => ({
  srsExamPlanPreview: (...a: unknown[]) => preview(...a),
  srsExamPlanApply: (...a: unknown[]) => apply(...a),
}));
vi.mock("@/lib/errors", () => ({ describeApiError: () => "ошибка" }));

import { SrsExamPlanner } from "@/components/cards/SrsExamPlanner";

describe("SrsExamPlanner", () => {
  beforeEach(() => {
    preview.mockReset();
    apply.mockReset();
  });

  it("выбираем дату — видит, сколько карточек перенесётся, и применяет план", async () => {
    preview.mockResolvedValue({ ok: true, data: { date: "2026-12-26", days: 10, total: 100, to_move: 40, per_day: 4, max_per_day: 25 } });
    apply.mockResolvedValue({ ok: true, data: { date: "2026-12-26", days: 10, total: 100, to_move: 40, moved: 40, per_day: 4, max_per_day: 25 } });
    const onApplied = vi.fn();
    render(<SrsExamPlanner onApplied={onApplied} />);
    fireEvent.change(screen.getByTestId("srs-exam-date"), { target: { value: "2026-12-26" } });
    await waitFor(() => expect(screen.getByTestId("srs-exam-preview").textContent).toContain("после экзамена: 40 из 100 · в день: 4"));
    fireEvent.click(screen.getByTestId("srs-exam-apply"));
    await waitFor(() => expect(apply).toHaveBeenCalledWith("2026-12-26", undefined));
    expect(await screen.findByRole("status")).toHaveProperty("textContent", expect.stringContaining("Перенесено 40"));
    expect(onApplied).toHaveBeenCalled();
  });

  it("если переносить нечего — кнопка отключена", async () => {
    preview.mockResolvedValue({ ok: true, data: { date: "2026-12-26", days: 10, total: 10, to_move: 0, per_day: 0, max_per_day: 25 } });
    render(<SrsExamPlanner />);
    fireEvent.change(screen.getByTestId("srs-exam-date"), { target: { value: "2026-12-26" } });
    await waitFor(() => expect(screen.getByTestId("srs-exam-preview").textContent).toContain("после экзамена: 0 из 10"));
    expect((screen.getByTestId("srs-exam-apply") as HTMLButtonElement).disabled).toBe(true);
  });
});
