import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useVisibleInterval } from "../use-visible-interval";

/** Скрытая вкладка: jsdom отдаёт "visible" по умолчанию, поэтому подменяем. */
function setVisibility(value: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => value,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("useVisibleInterval", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setVisibility("visible");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("тики идут, пока вкладка видима", () => {
    const tick = vi.fn();
    renderHook(() => useVisibleInterval(tick, 1000));

    act(() => vi.advanceTimersByTime(3000));

    expect(tick).toHaveBeenCalledTimes(3);
  });

  it("в скрытой вкладке таймер снимается и не жжёт батарею", () => {
    const tick = vi.fn();
    renderHook(() => useVisibleInterval(tick, 1000));

    act(() => vi.advanceTimersByTime(1000));
    expect(tick).toHaveBeenCalledTimes(1);

    act(() => setVisibility("hidden"));
    act(() => vi.advanceTimersByTime(10_000));
    expect(tick).toHaveBeenCalledTimes(1);
  });

  it("при возврате догоняет пропущенное одним тиком и продолжает период", () => {
    const tick = vi.fn();
    renderHook(() => useVisibleInterval(tick, 1000));

    act(() => setVisibility("hidden"));
    act(() => vi.advanceTimersByTime(60_000));
    expect(tick).not.toHaveBeenCalled();

    act(() => setVisibility("visible"));
    expect(tick).toHaveBeenCalledTimes(1);

    act(() => vi.advanceTimersByTime(2000));
    expect(tick).toHaveBeenCalledTimes(3);
  });

  it("delayMs = null выключает интервал", () => {
    const tick = vi.fn();
    renderHook(() => useVisibleInterval(tick, null));

    act(() => vi.advanceTimersByTime(5000));

    expect(tick).not.toHaveBeenCalled();
  });

  it("размонтирование снимает таймер и слушатель", () => {
    const tick = vi.fn();
    const { unmount } = renderHook(() => useVisibleInterval(tick, 1000));

    unmount();
    act(() => vi.advanceTimersByTime(5000));

    expect(tick).not.toHaveBeenCalled();
  });

  it("берёт свежий колбэк, не перезапуская эффект", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ cb }) => useVisibleInterval(cb, 1000), {
      initialProps: { cb: first },
    });

    rerender({ cb: second });
    act(() => vi.advanceTimersByTime(1000));

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});