/**
 * B-177: в колонке «Объект» журнала аудита стоял голый UUID. Теперь — имя
 * объекта, если API его отдал, иначе короткий id, а полный — в title.
 */
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { auditObjectRef, auditShortId } from "@/components/admin/panels/model";

const api = vi.hoisted(() => ({
  adminDbAudit: vi.fn(),
  adminDbAuditVersion: vi.fn(),
  adminRollbackAudit: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  hasToken: () => true,
  adminDbAudit: api.adminDbAudit,
  adminDbAuditVersion: api.adminDbAuditVersion,
  adminRollbackAudit: api.adminRollbackAudit,
}));

import { AuditPanel } from "@/components/admin/panels/AuditPanel";

const FULL_ID = "6dbc9c43-1f2a-4b7c-9d10-aa5d4c3b2e1f";

beforeEach(() => {
  api.adminDbAudit.mockReset();
  api.adminDbAuditVersion.mockReset();
  api.adminRollbackAudit.mockReset();
});

describe("журнал аудита: подпись объекта вместо UUID (B-177)", () => {
  it("короткий id обрезан, полный остаётся в title", () => {
    expect(auditShortId(FULL_ID)).toBe("6dbc9c43…");
    expect(auditObjectRef({ id: "v1", table_name: "questions", row_key: { id: FULL_ID } })).toEqual({
      label: "id 6dbc9c43…",
      title: `id ${FULL_ID}`,
    });
  });

  it("имя объекта приоритетнее id", () => {
    expect(
      auditObjectRef({ id: "v1", table_name: "tests", row_key: { id: FULL_ID }, row_label: "Тест «Кровь»" }),
    ).toEqual({ label: "Тест «Кровь»", title: `id ${FULL_ID}` });
  });

  it("в таблице нет голого UUID", async () => {
    api.adminDbAudit.mockResolvedValue({
      ok: true,
      data: {
        items: [
          { id: "v1", table_name: "tests", row_key: { id: FULL_ID }, version_no: 3, source: "admin_ui", created_at: "2026-12-01T10:00:00Z", actor_name: "Админ" },
        ],
        total: 1,
        rollback_tables: ["tests"],
      },
    });

    render(<AuditPanel />);

    const label = await screen.findByText("id 6dbc9c43…");
    expect(label).toHaveAttribute("title", `id ${FULL_ID}`);
    expect(screen.queryByText(FULL_ID)).not.toBeInTheDocument();
    expect(screen.getByRole("table")).toHaveTextContent("Тест");
  });

  it("загрузка и пустота не показываются одновременно", async () => {
    let release: (value: unknown) => void = () => {};
    api.adminDbAudit.mockReturnValue(new Promise((resolve) => { release = resolve; }));

    render(<AuditPanel />);

    await waitFor(() => expect(screen.getByText("Читаем журнал…")).toBeInTheDocument());
    expect(screen.queryByText(/Записей нет/)).not.toBeInTheDocument();

    release({ ok: true, data: { items: [], total: 0, rollback_tables: [] } });
    await waitFor(() => expect(screen.getByText(/Записей нет/)).toBeInTheDocument());
    expect(screen.queryByText("Читаем журнал…")).not.toBeInTheDocument();
  });
});
