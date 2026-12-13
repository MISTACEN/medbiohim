import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useSwipeNav } from "@/lib/useSwipeNav";

type AnyEvent = Parameters<ReturnType<typeof useSwipeNav>["onTouchStart"]>[0];

function touchEvent(x: number, y: number, target: Element = document.body): AnyEvent {
  return {
    touches: [{ clientX: x, clientY: y }],
    changedTouches: [{ clientX: x, clientY: y }],
    target,
  } as unknown as AnyEvent;
}

function setup(overrides: Partial<Parameters<typeof useSwipeNav>[0]> = {}) {
  const onNext = vi.fn();
  const onPrev = vi.fn();
  const { result } = renderHook(() => useSwipeNav({ onNext, onPrev, ...overrides }));
  return { onNext, onPrev, swipe: result.current };
}

describe("useSwipeNav", () => {
  it("свайп влево листает вперёд, вправо — назад", () => {
    const { onNext, onPrev, swipe } = setup();

    swipe.onTouchStart(touchEvent(300, 400));
    swipe.onTouchEnd(touchEvent(180, 410));
    expect(onNext).toHaveBeenCalledTimes(1);

    swipe.onTouchStart(touchEvent(100, 400));
    swipe.onTouchEnd(touchEvent(220, 395));
    expect(onPrev).toHaveBeenCalledTimes(1);
  });

  it("короткий взмах не листает: порог 64 px", () => {
    const { onNext, swipe } = setup();
    swipe.onTouchStart(touchEvent(300, 400));
    swipe.onTouchEnd(touchEvent(260, 400));
    expect(onNext).not.toHaveBeenCalled();
  });

  it("вертикальная прокрутка не листает, даже если палец ушёл вбок", () => {
    const { onNext, swipe } = setup();
    swipe.onTouchStart(touchEvent(300, 200));
    swipe.onTouchEnd(touchEvent(220, 500));
    expect(onNext).not.toHaveBeenCalled();
  });

  it("жест, начатый на варианте ответа, не листает", () => {
    const { onNext, swipe } = setup();
    const label = document.createElement("label");
    const input = document.createElement("input");
    label.appendChild(input);
    document.body.appendChild(label);

    swipe.onTouchStart(touchEvent(300, 400, input));
    swipe.onTouchEnd(touchEvent(150, 400, input));
    expect(onNext).not.toHaveBeenCalled();
    label.remove();
  });

  it("границы списка не пробиваются", () => {
    const { onNext, onPrev, swipe } = setup({ canNext: () => false, canPrev: () => false });
    swipe.onTouchStart(touchEvent(300, 400));
    swipe.onTouchEnd(touchEvent(120, 400));
    swipe.onTouchStart(touchEvent(120, 400));
    swipe.onTouchEnd(touchEvent(300, 400));
    expect(onNext).not.toHaveBeenCalled();
    expect(onPrev).not.toHaveBeenCalled();
  });

  it("выключенный свайп молчит", () => {
    const { onNext, swipe } = setup({ enabled: false });
    swipe.onTouchStart(touchEvent(300, 400));
    swipe.onTouchEnd(touchEvent(120, 400));
    expect(onNext).not.toHaveBeenCalled();
  });
});
