import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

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

import { AuditPanel } from "../panels/AuditPanel";

const ROW = {
  id: "audit-1",
  table_name: "questions",
  row_key: { id: "22222222-2222-4222-8222-222222222222" },
  version_no: 7,
  source: "admin_ui",
  actor_name: "Админ",
  created_at: "2026-11-01T10:00:00.000Z",
};

beforeEach(() => {
  api.adminDbAudit.mockReset().mockResolvedValue({
    ok: true,
    data: { items: [ROW], total: 1, rollback_tables: ["questions"] },
  });
  api.adminDbAuditVersion.mockReset().mockResolvedValue({ ok: true, data: { fields: [], snapshot: {}, current: null } });
  api.adminRollbackAudit.mockReset().mockResolvedValue({ ok: true, data: {} });
});

describe("откат версии требует подтверждения (B-035)", () => {
  it("клик «Откатить» открывает диалог и не отправляет запрос", async () => {
    render(<AuditPanel />);
    const trigger = await screen.findByRole("button", { name: "Откатить" });
    fireEvent.click(trigger);

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Откатить версию?")).toBeInTheDocument();
    expect(within(dialog).getByText(/Текущая будет заменена/)).toBeInTheDocument();
    expect(api.adminRollbackAudit).not.toHaveBeenCalled();
  });

  it("запрос уходит только после подтверждения в диалоге", async () => {
    render(<AuditPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Откатить" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Откатить" }));

    await waitFor(() => expect(api.adminRollbackAudit).toHaveBeenCalledTimes(1));
    expect(api.adminRollbackAudit).toHaveBeenCalledWith(ROW.id);
  });

  it("отмена закрывает диалог без запроса", async () => {
    render(<AuditPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Откатить" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Отмена" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(api.adminRollbackAudit).not.toHaveBeenCalled();
  });
});
