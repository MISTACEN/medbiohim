/**
 * B-034: на /admin/questions остаётся один поиск и одна пагинация.
 *
 * Прод-симптом: поле поиска в шапке (серверный `q`) и второе внутри DataTable
 * (клиентский фильтр), плюс «Загрузить ещё» и пейджер таблицы одновременно.
 * Вторая пара сбивала с толку и искала только по уже загруженным строкам.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  adminListQuestions: vi.fn(),
  listTicketBanks: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  hasToken: () => true,
  adminListQuestions: api.adminListQuestions,
  listTicketBanks: api.listTicketBanks,
  adminCreateQuestion: vi.fn(),
  adminUpdateQuestion: vi.fn(),
  adminDeleteQuestion: vi.fn(),
}));

import AdminQuestionsPage from "@/app/admin/questions/page";

const items = [1, 2, 3].map((n) => ({
  id: `q-${n}`,
  text: `Билет ${n}`,
  subject: "Биология",
  subject_slug: "biology",
  topic: "Тема",
}));

beforeEach(() => {
  api.adminListQuestions.mockReset().mockResolvedValue({ ok: true, data: { items, total: 500 } });
  api.listTicketBanks.mockReset().mockResolvedValue({ ok: true, data: { items: [] } });
});

describe("админка билетов: один поиск и одна пагинация (B-034)", () => {
  it("в разметке ровно одно поле поиска", async () => {
    render(<AdminQuestionsPage />);
    await screen.findByText("Билет 1");
    expect(screen.getAllByPlaceholderText(/Поиск/)).toHaveLength(1);
  });

  it("листает только серверная кнопка «Загрузить ещё» (сервер отдал 3 из 500)", async () => {
    render(<AdminQuestionsPage />);
    await screen.findByText("Билет 1");
    expect(screen.getAllByRole("button", { name: /Загрузить ещё/ })).toHaveLength(1);
    expect(screen.queryByText("Вперёд")).not.toBeInTheDocument();
    expect(screen.queryByText("Назад")).not.toBeInTheDocument();
  });

  it("поиск уходит в API одним запросом с q", async () => {
    render(<AdminQuestionsPage />);
    await screen.findByText("Билет 1");
    api.adminListQuestions.mockClear();
    fireEvent.change(screen.getByPlaceholderText(/Поиск/), { target: { value: "сердце" } });
    await waitFor(() => expect(api.adminListQuestions).toHaveBeenCalled());
    const calls = api.adminListQuestions.mock.calls;
    expect(calls[calls.length - 1][0]).toMatchObject({ q: "сердце", kind: "ticket", offset: 0 });
    expect(screen.getAllByPlaceholderText(/Поиск/)).toHaveLength(1);
  });
});
