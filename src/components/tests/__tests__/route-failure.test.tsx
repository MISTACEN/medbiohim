import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RouteFailure, describeRouteFailure } from "@/components/tests/RouteFailure";

/**
 * B-108: отказ при загрузке страницы практики/тестов даёт русский заголовок,
 * объяснение и действие. Технический код (401/403/404, «HTTP 403») в текст
 * для студента не попадает.
 */

afterEach(() => {
  vi.restoreAllMocks();
});

describe("B-108: экран отказа маршрута", () => {
  it("403 — «Нет доступа» с повтором, без технического кода", () => {
    const info = describeRouteFailure({ code: "FORBIDDEN", message: "HTTP 403" });
    expect(info.title).toBe("Нет доступа к разделу");
    expect(info.action).toBe("retry");
    expect(info.message).not.toMatch(/HTTP|403/);
  });

  it("404 — «Материал не найден» и возврат к списку, без «Повторить»", () => {
    const info = describeRouteFailure({ code: "NOT_FOUND" });
    expect(info.title).toBe("Материал не найден");
    expect(info.action).toBe("back");

    const { container } = render(<RouteFailure info={info} onRetry={vi.fn()} scope="tests/test" />);
    expect(screen.getByRole("link", { name: "К тестам" })).toBeInTheDocument();
    expect(container.querySelectorAll("button")).toHaveLength(0);
  });

  it("401 — предлагает войти заново", () => {
    const info = describeRouteFailure({ code: "UNAUTHORIZED" });
    expect(info.action).toBe("login");
    render(<RouteFailure info={info} scope="tests/test" />);
    expect(screen.getByRole("link", { name: "Войти" })).toHaveAttribute("href", "/login");
  });

  it("кнопка «Повторить» вызывает повтор и пишет код в консоль", () => {
    const onRetry = vi.fn();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const info = describeRouteFailure({ code: "FORBIDDEN" });

    render(<RouteFailure info={info} onRetry={onRetry} scope="tests/bank" />);
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("[route:tests/bank]", "FORBIDDEN", "Нет доступа к разделу");
  });
});
