import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

/**
 * B-192: кнопка «Что изменилось / Скрыть» в журнале аудита не сообщала, что она
 * раскрывает строку разбора. Теперь у неё aria-expanded и aria-controls, а у
 * строки разбора есть соответствующий id.
 */

type Details = Record<string, { row_missing?: boolean; truncated?: boolean; fields?: unknown[] }>;

const state = vi.hoisted(() => {
  const panel: Record<string, unknown> = {
    rows: [
      {
        id: "audit-1",
        table_name: "questions",
        version_no: 3,
        created_at: "2026-12-04T10:00:00.000Z",
        actor_name: "Иван",
        source: "admin",
        row_key: { id: "11111111-2222-3333-4444-555555555555" },
        row_label: "Вопрос про эритроциты",
      },
    ],
    total: 1,
    offset: 0,
    table: "",
    setTable: vi.fn(),
    rollbackTables: [],
    loading: false,
    error: null,
    ok: null,
    details: {} as Details,
    busy: null,
    dialog: null,
    load: vi.fn(),
    openDetail: vi.fn(),
    rollback: vi.fn(),
  };
  return { panel };
});

vi.mock("@/lib/api", () => ({ hasToken: () => true }));
vi.mock("@/components/admin/panels/useAuditPanel", () => ({
  useAuditPanel: () => state.panel,
}));
vi.mock("@/components/admin/panels/AuditDiffTable", () => ({
  AuditDiffTable: () => <div data-testid="audit-diff" />,
}));

import { AuditPanel } from "@/components/admin/panels/AuditPanel";

describe("AuditPanel: раскрытие разбора", () => {
  it("кнопка «Что изменилось» связана со строкой разбора", () => {
    state.panel.details = {};
    render(<AuditPanel />);

    const button = screen.getByRole("button", { name: "Что изменилось" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveAttribute("aria-controls", "audit-detail-audit-1");
    // Строка разбора уже в DOM (скрыта), чтобы aria-controls вёл на реальный узел.
    const row = document.getElementById("audit-detail-audit-1");
    expect(row).not.toBeNull();
    expect(row).toHaveAttribute("hidden");
    expect(screen.queryByTestId("audit-diff")).toBeNull();
  });

  it("после раскрытия aria-expanded=true и разбор виден", () => {
    state.panel.details = { "audit-1": { truncated: false } };
    render(<AuditPanel />);

    const button = screen.getByRole("button", { name: "Скрыть" });
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveAttribute("aria-controls", "audit-detail-audit-1");
    expect(document.getElementById("audit-detail-audit-1")).not.toHaveAttribute("hidden");
    expect(screen.getByTestId("audit-diff")).toBeInTheDocument();
  });

  it("клик по кнопке открывает разбор через openDetail", () => {
    state.panel.details = {};
    const openDetail = state.panel.openDetail as ReturnType<typeof vi.fn>;
    openDetail.mockClear();
    render(<AuditPanel />);

    fireEvent.click(screen.getByRole("button", { name: "Что изменилось" }));
    expect(openDetail).toHaveBeenCalledTimes(1);
  });
});
