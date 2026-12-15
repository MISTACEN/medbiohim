import { describe, expect, it } from "vitest";

/**
 * Дни учёбы для серии: пустая попытка (start → finish без ответов) днём учёбы не
 * считается, иначе серию держат нажатием «начать».
 */
import { activeDaysFrom } from "../src/lib/study-daily";

describe("дни учёбы", () => {
  it("попытка с ненулевым максимумом даёт день", () => {
    const days = activeDaysFrom([{ started_at: "2026-12-15T10:00:00Z", max_score: 3 }], []);
    expect([...days]).toEqual(["2026-12-15"]);
  });

  it("пустая попытка день не даёт", () => {
    const days = activeDaysFrom([{ started_at: "2026-12-15T10:00:00Z", max_score: 0 }], []);
    expect(days.size).toBe(0);
  });

  it("нулевой максимум не отменяет день за карточки", () => {
    const days = activeDaysFrom(
      [{ started_at: "2026-12-15T10:00:00Z", max_score: 0 }],
      [{ kind: "srs_review", created_at: "2026-12-15T11:00:00Z" }],
    );
    expect([...days]).toEqual(["2026-12-15"]);
  });

  it("старая выборка без max_score считается по-прежнему", () => {
    const days = activeDaysFrom([{ started_at: "2026-12-14T10:00:00Z" }], []);
    expect([...days]).toEqual(["2026-12-14"]);
  });

  it("чужие события и пустые строки не добавляют дней", () => {
    const days = activeDaysFrom(
      [{ started_at: null, max_score: 5 }, null as any],
      [{ kind: "test_finished", created_at: "2026-12-15T10:00:00Z" }],
    );
    expect(days.size).toBe(0);
  });
});
