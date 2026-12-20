import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

/**
 * «Микро-сессия» (У-753): прогресс дня, серия закрытых сессий, смена размера
 * (3/5/10) и выключение. Проверяется то, что видит студент, и то, что уходит
 * на сервер: PATCH несёт только изменённое поле, а ошибка не теряет данные.
 */

const apiMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", () => ({
  api: (...args: unknown[]) => apiMock(...args),
}));

// next/link в jsdom не рендерит href без роутера — подменяем обычной ссылкой.
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import {
  MinuteSessionCard,
  MICRO_SESSION_API,
  MICRO_SESSION_HREF,
  type MicroSessionData,
} from "@/components/study/MinuteSessionCard";

const ok = (data: unknown) => ({ ok: true as const, data, requestId: "test" });

function state(overrides: Partial<MicroSessionData> = {}): MicroSessionData {
  return {
    date: "2026-12-19",
    timezone: "UTC",
    enabled: true,
    size: 5,
    options: [3, 5, 10],
    today: { target: 5, answered: 2, remaining: 3, percent: 40, completed: false },
    streak: { current: 2, longest: 4, today_completed: false, last_completed: "2026-12-18", completed_days: 5 },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("MinuteSessionCard", () => {
  it("до готовности данных — скелетон с резервом высоты и aria-busy, без запроса", () => {
    const { container } = render(<MinuteSessionCard loading />);

    const skeleton = container.querySelector('[aria-busy="true"]');
    expect(skeleton).not.toBeNull();
    expect(skeleton).toHaveClass("min-h-[308px]");
    expect(apiMock).not.toHaveBeenCalled();
  });

  it("показывает прогресс дня, серию и ведёт начинать сессию", async () => {
    apiMock.mockResolvedValue(ok(state()));
    render(<MinuteSessionCard />);

    expect(await screen.findByText("Сегодня: 2 из 5")).toBeInTheDocument();
    expect(screen.getByText("Осталось 3 вопроса")).toBeInTheDocument();
    expect(screen.getByText("2 дня")).toBeInTheDocument();
    expect(screen.getByText("5 вопросов в день")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Микро-сессия: 2 из 5" })).toHaveAttribute("aria-valuenow", "40");
    expect(screen.getByRole("link", { name: "Продолжить микро-сессию" })).toHaveAttribute("href", MICRO_SESSION_HREF);
    expect(apiMock).toHaveBeenCalledWith(MICRO_SESSION_API);
  });

  it("закрытая сессия: «выполнено», полная полоска и «Повторить ещё»", async () => {
    apiMock.mockResolvedValue(
      ok(state({
        today: { target: 5, answered: 5, remaining: 0, percent: 100, completed: true },
        streak: { current: 3, longest: 4, today_completed: true, last_completed: "2026-12-19", completed_days: 6 },
      })),
    );
    render(<MinuteSessionCard />);

    expect(await screen.findByText("Микро-сессия на сегодня закрыта")).toBeInTheDocument();
    expect(screen.getByText("3 дня")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Микро-сессия: 5 из 5" })).toHaveAttribute("aria-valuenow", "100");
    expect(screen.getByRole("link", { name: "Повторить ещё" })).toBeInTheDocument();
    expect(screen.queryByText(/Осталось/)).not.toBeInTheDocument();
  });

  it("смена размера уходит PATCH с одним полем и сразу меняет остаток", async () => {
    apiMock
      .mockResolvedValueOnce(ok(state()))
      .mockResolvedValueOnce(ok(state({
        size: 10,
        today: { target: 10, answered: 2, remaining: 8, percent: 20, completed: false },
      })));
    render(<MinuteSessionCard />);

    fireEvent.click(await screen.findByRole("button", { name: "10" }));

    await waitFor(() => expect(apiMock).toHaveBeenCalledTimes(2));
    const [path, options] = apiMock.mock.calls[1];
    expect(path).toBe(MICRO_SESSION_API);
    expect(options.method).toBe("PATCH");
    expect(JSON.parse(options.body)).toEqual({ size: 10 });

    await waitFor(() => expect(screen.getByText("Сегодня: 2 из 10")).toBeInTheDocument());
    expect(screen.getByText("Осталось 8 вопросов")).toBeInTheDocument();
    expect(screen.getByText("10 вопросов в день")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "10" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "5" })).toHaveAttribute("aria-pressed", "false");
  });

  it("выключение сохраняется тем же PATCH и меняет текст на «выключена»", async () => {
    apiMock
      .mockResolvedValueOnce(ok(state()))
      .mockResolvedValueOnce(ok(state({ enabled: false })));
    render(<MinuteSessionCard />);

    fireEvent.click(await screen.findByRole("button", { name: "Выключить" }));

    await waitFor(() => expect(apiMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(apiMock.mock.calls[1][1].body)).toEqual({ enabled: false });
    await waitFor(() => expect(screen.getByText(/Микро-сессия выключена — включите/)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Включить" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /микро-сессию/i })).not.toBeInTheDocument();
  });

  it("ошибка сохранения показывается текстом и не меняет выбранный размер", async () => {
    apiMock
      .mockResolvedValueOnce(ok(state()))
      .mockResolvedValueOnce({
        ok: false as const,
        error: { code: "MICRO_SESSION_SAVE_ERROR", message: "Не удалось сохранить микро-сессию", status: 503 },
        requestId: "test",
      });
    render(<MinuteSessionCard />);

    fireEvent.click(await screen.findByRole("button", { name: "10" }));

    expect(await screen.findByText("Не удалось сохранить микро-сессию")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "5" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "10" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Сегодня: 2 из 5")).toBeInTheDocument();
  });

  it("ошибка загрузки: сообщение и кнопка «Повторить» перезапрашивает данные", async () => {
    apiMock
      .mockResolvedValueOnce({
        ok: false as const,
        error: { code: "MICRO_SESSION_ERROR", message: "Не удалось собрать микро-сессию", status: 503 },
        requestId: "test",
      })
      .mockResolvedValueOnce(ok(state()));
    render(<MinuteSessionCard />);

    expect(await screen.findByText("Не удалось собрать микро-сессию")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));

    expect(await screen.findByText("Сегодня: 2 из 5")).toBeInTheDocument();
    expect(apiMock).toHaveBeenCalledTimes(2);
  });
});
