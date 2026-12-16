import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

/**
 * У-791: «что изменили и почему» — в журнале видна причина правки (note),
 * а фильтр по ID объекта сужает историю до одного вопроса.
 */
const state = vi.hoisted(() => {
  const panel: Record<string, unknown> = {
    rows: [
      {
        id: "audit-1",
        table_name: "questions",
        version_no: 4,
        created_at: "2026-12-16T10:00:00.000Z",
        actor_name: "Иван",
        source: "admin_ui",
        note: "уточнили эталон",
        row_key: { id: "11111111-2222-3333-4444-555555555555" },
        row_label: "Вопрос про эритроциты",
      },
    ],
    total: 1,
    offset: 0,
    table: "questions",
    setTable: vi.fn(),
    rowId: "",
    setRowId: vi.fn(),
    rollbackTables: [],
    loading: false,
    error: null,
    ok: null,
    details: {} as Record<string, unknown>,
    busy: null,
    dialog: null,
    load: vi.fn(),
    openDetail: vi.fn(),
    rollback: vi.fn(),
  };
  return { panel };
});

vi.mock("@/lib/api", () => ({ hasToken: () => true }));
vi.mock("@/components/admin/panels/useAuditPanel", () => ({ useAuditPanel: () => state.panel }));
vi.mock("@/components/admin/panels/AuditDiffTable", () => ({ AuditDiffTable: () => <div data-testid="audit-diff" /> }));

import { AuditPanel } from "@/components/admin/panels/AuditPanel";

describe("AuditPanel: причина правки и история объекта (У-791)", () => {
  it("причина правки видна в строке журнала", () => {
    state.panel.details = {};
    render(<AuditPanel />);
    expect(screen.getByText(/«уточнили эталон»/)).toBeInTheDocument();
  });

  it("в разборе версии выводится «Причина правки»", () => {
    state.panel.details = {
      "audit-1": {
        version: { table_name: "questions", row_id: "11111111-2222-3333-4444-555555555555", version_no: 4, note: "уточнили эталон" },
        fields: ["answer"],
        snapshot: { answer: "1" },
        current: { answer: "2" },
        row_missing: false,
        rollback_supported: true,
      },
    };
    render(<AuditPanel />);
    expect(screen.getByTestId("audit-note").textContent).toContain("Причина правки: уточнили эталон");
  });

  it("фильтр по ID объекта отправляется в загрузку журнала", () => {
    state.panel.details = {};
    const setRowId = state.panel.setRowId as ReturnType<typeof vi.fn>;
    setRowId.mockClear();
    const load = state.panel.load as ReturnType<typeof vi.fn>;
    load.mockClear();
    render(<AuditPanel />);
    const input = screen.getByTestId("audit-row-id");
    fireEvent.change(input, { target: { value: "11111111-2222-3333-4444-555555555555" } });
    expect(setRowId).toHaveBeenCalledWith("11111111-2222-3333-4444-555555555555");
  });
});
