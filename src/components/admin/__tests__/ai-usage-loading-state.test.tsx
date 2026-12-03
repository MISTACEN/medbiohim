/**
 * B-182: на /admin/ai-usage одновременно висели «Читаем журнал…» и «Журнал пуст» —
 * пустое состояние рендерилось до первого ответа. Состояния взаимоисключающие.
 */
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ adminAiUsage: vi.fn() }));

vi.mock("@/lib/api", () => ({ hasToken: () => true }));
vi.mock("@/lib/api/admin", () => ({ adminAiUsage: api.adminAiUsage }));

import AdminAiUsagePage from "@/app/admin/ai-usage/page";

beforeEach(() => {
  api.adminAiUsage.mockReset();
});

describe("ИИ-расход: загрузка против пустоты (B-182)", () => {
  it("пока ответа нет — только «Читаем журнал…», без «Журнал пуст»", async () => {
    api.adminAiUsage.mockReturnValue(new Promise(() => {}));

    render(<AdminAiUsagePage />);

    await waitFor(() => expect(screen.getByText(/Читаем журнал…/)).toBeInTheDocument());
    expect(screen.queryByText(/Журнал пуст/)).not.toBeInTheDocument();
  });

  it("пустой ответ показывает «Журнал пуст» и убирает загрузку", async () => {
    api.adminAiUsage.mockResolvedValue({ ok: true, data: { stats: null, limits: {} } });

    render(<AdminAiUsagePage />);

    await waitFor(() => expect(screen.getByText(/Журнал пуст/)).toBeInTheDocument());
    expect(screen.queryByText(/Читаем журнал…/)).not.toBeInTheDocument();
  });

  it("ошибка не выдаётся за пустой журнал", async () => {
    api.adminAiUsage.mockResolvedValue({ ok: false, error: { code: "UPSTREAM" } });

    render(<AdminAiUsagePage />);

    await waitFor(() => expect(screen.getByText("Журнал недоступен")).toBeInTheDocument());
    expect(screen.queryByText(/Журнал пуст/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Читаем журнал…/)).not.toBeInTheDocument();
  });
});
