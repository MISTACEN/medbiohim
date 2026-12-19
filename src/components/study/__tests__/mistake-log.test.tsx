import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-752: дневник ошибок на /study.
 *
 * Проверяем то, что видит студент: список неверных ответов с вопросом, своим
 * ответом, тестом и датой; пустое состояние; ошибку с повтором; фильтры
 * (предмет/даты) уходят в запрос; «Показать ещё» добирает страницу; кнопка
 * «Повторить всё» ведёт на проверочный прогон попытки с большим числом ошибок.
 */

const apiMock = vi.fn();
vi.mock("@/lib/api", () => ({
  api: (...args: unknown[]) => apiMock(...args),
}));

import { MistakeLog, repeatAttemptId, type MistakeItem, type MistakePayload } from "@/components/study/MistakeLog";

function item(n: number, overrides: Partial<MistakeItem> = {}): MistakeItem {
  return {
    id: `ans-${n}`,
    attempt_id: "a1",
    question_id: `q-${n}`,
    question_text: `Вопрос ${n}`,
    question_type: "mcq",
    answer_text: `Неверный ответ ${n}`,
    score: 0,
    grading_status: "deterministic",
    graded_at: "2026-12-10T10:00:00.000Z",
    test_id: "t1",
    test_title: "Биохимия: контрольная",
    subject_id: "s1",
    subject_name: "Биохимия",
    attempt_started_at: null,
    attempt_finished_at: null,
    ...overrides,
  };
}

function payload(overrides: Partial<MistakePayload> = {}): MistakePayload {
  return {
    items: [
      item(1),
      item(2, { attempt_id: "a1" }),
      item(3, { attempt_id: "a2", test_id: "t2", test_title: "Гистология: зачёт", subject_id: "s2", subject_name: "Гистология" }),
    ],
    total: 5,
    limit: 20,
    offset: 0,
    has_more: true,
    subjects: [
      { id: "s1", name: "Биохимия" },
      { id: "s2", name: "Гистология" },
    ],
    ...overrides,
  };
}

const ok = (data: MistakePayload) => ({ ok: true as const, data, requestId: "test" });

beforeEach(() => {
  apiMock.mockReset();
});

describe("MistakeLog", () => {
  it("показывает загрузку, затем список ошибок и счётчик", async () => {
    apiMock.mockResolvedValue(ok(payload()));
    render(<MistakeLog />);

    expect(screen.getByRole("status").textContent).toContain("Загружаем дневник ошибок");
    expect(await screen.findByText("Вопрос 1")).toBeInTheDocument();
    expect(apiMock).toHaveBeenCalledWith("/tests/mistakes?limit=20&offset=0");
    expect(screen.getByText("Неверных ответов: 5")).toBeInTheDocument();
    expect(screen.getByText("Ваш ответ: Неверный ответ 1")).toBeInTheDocument();
    expect(screen.getAllByText("Биохимия: контрольная · Биохимия").length).toBe(2);
  });

  it("«Повторить всё» ведёт на проверочный прогон попытки с большим числом ошибок", async () => {
    apiMock.mockResolvedValue(ok(payload()));
    render(<MistakeLog />);

    const link = await screen.findByRole("link", { name: /Повторить всё/ });
    // В попытке a1 две ошибки, в a2 одна — повтор строим по a1.
    expect(link).toHaveAttribute("href", "/tests/retest/a1");
  });

  it("пустой журнал показывает честную заглушку без кнопки повтора", async () => {
    apiMock.mockResolvedValue(ok(payload({ items: [], total: 0, has_more: false, subjects: [] })));
    render(<MistakeLog />);

    expect(await screen.findByText("Ошибок пока нет — неверные ответы из тестов появятся здесь.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Повторить всё/ })).not.toBeInTheDocument();
  });

  it("ошибка запроса показывается текстом, «Повторить» перечитывает журнал", async () => {
    apiMock.mockResolvedValueOnce({
      ok: false as const,
      error: { code: "DB_UNAVAILABLE", message: "Дневник ошибок временно недоступен", status: 503 },
      requestId: "test",
    });
    apiMock.mockResolvedValueOnce(ok(payload()));
    render(<MistakeLog />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Дневник ошибок временно недоступен");
    fireEvent.click(screen.getByRole("button", { name: /Повторить/ }));

    expect(await screen.findByText("Вопрос 1")).toBeInTheDocument();
    expect(apiMock).toHaveBeenCalledTimes(2);
  });

  it("фильтры по предмету и датам уходят в запрос", async () => {
    apiMock.mockResolvedValue(ok(payload()));
    render(<MistakeLog />);
    await screen.findByText("Вопрос 1");

    fireEvent.change(screen.getByLabelText("Предмет"), { target: { value: "s2" } });
    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith("/tests/mistakes?limit=20&offset=0&subject_id=s2"),
    );

    fireEvent.change(screen.getByLabelText("Дата с"), { target: { value: "2026-12-01" } });
    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith("/tests/mistakes?limit=20&offset=0&subject_id=s2&from=2026-12-01"),
    );

    fireEvent.change(screen.getByLabelText("Дата по"), { target: { value: "2026-12-15" } });
    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith("/tests/mistakes?limit=20&offset=0&subject_id=s2&from=2026-12-01&to=2026-12-15"),
    );
  });

  it("«Показать ещё» добирает следующую страницу и скрывается в конце", async () => {
    apiMock.mockResolvedValueOnce(ok(payload()));
    apiMock.mockResolvedValueOnce(
      ok(payload({
        items: [item(4, { attempt_id: "a2" }), item(5, { attempt_id: "a2" })],
        total: 5,
        offset: 20,
        has_more: false,
      })),
    );
    render(<MistakeLog />);
    await screen.findByText("Вопрос 3");

    fireEvent.click(screen.getByRole("button", { name: "Показать ещё" }));

    expect(await screen.findByText("Вопрос 5")).toBeInTheDocument();
    expect(apiMock).toHaveBeenLastCalledWith("/tests/mistakes?limit=20&offset=3");
    expect(screen.getByText("Вопрос 1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Показать ещё" })).not.toBeInTheDocument();
  });
});

describe("repeatAttemptId", () => {
  it("выбирает попытку с наибольшим числом ошибок, при равенстве — первую", () => {
    expect(repeatAttemptId([item(1, { attempt_id: "a2" }), item(2, { attempt_id: "a1" }), item(3, { attempt_id: "a2" })])).toBe("a2");
    expect(repeatAttemptId([item(1, { attempt_id: "a2" }), item(2, { attempt_id: "a1" })])).toBe("a2");
    expect(repeatAttemptId([])).toBeNull();
  });
});
