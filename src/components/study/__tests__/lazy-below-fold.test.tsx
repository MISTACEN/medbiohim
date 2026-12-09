import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { LazyBelowFold } from "@/components/study/LazyBelowFold";

/**
 * У-222/У-225: секция ниже сгиба не рендерится, пока до неё не дошли.
 * Тест держит два обещания: тяжёлый children не монтируется до видимости, а
 * переход по якорю и браузер без IntersectionObserver получают контент сразу.
 */

const original = globalThis.IntersectionObserver;

function stubIntersection(visible: boolean) {
  let disconnected = 0;
  class FakeObserver {
    private callback: IntersectionObserverCallback;
    constructor(callback: IntersectionObserverCallback) {
      this.callback = callback;
    }
    observe() {
      this.callback([{ isIntersecting: visible } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
    }
    disconnect() {
      disconnected += 1;
    }
    unobserve() {}
    takeRecords() {
      return [];
    }
    readonly root = null;
    readonly rootMargin = "";
    readonly thresholds = [];
  }
  globalThis.IntersectionObserver = FakeObserver as unknown as typeof IntersectionObserver;
  return () => disconnected;
}

afterEach(() => {
  globalThis.IntersectionObserver = original;
  window.history.replaceState(null, "", "/study");
});

describe("LazyBelowFold", () => {
  it("до видимости показывает заглушку, а не сам раздел", () => {
    stubIntersection(false);
    render(
      <LazyBelowFold id="assignments" label="Отработки">
        <p>тяжёлый раздел</p>
      </LazyBelowFold>,
    );

    expect(screen.queryByText("тяжёлый раздел")).not.toBeInTheDocument();
    expect(screen.getByText(/Отработки — загрузится при прокрутке/)).toBeInTheDocument();
    // Якорь существует сразу: иначе переход по ссылке уедет в пустоту.
    expect(document.getElementById("assignments")).not.toBeNull();
  });

  it("при попадании в зону видимости монтирует содержимое", () => {
    stubIntersection(true);
    render(
      <LazyBelowFold id="plan" label="Учебный план">
        <p>тяжёлый раздел</p>
      </LazyBelowFold>,
    );

    expect(screen.getByText("тяжёлый раздел")).toBeInTheDocument();
  });

  it("переход по якорю отдаёт секцию сразу, без прокрутки через всю страницу", () => {
    stubIntersection(false);
    window.history.replaceState(null, "", "/study#assignments");

    render(
      <LazyBelowFold id="assignments" label="Отработки">
        <p>тяжёлый раздел</p>
      </LazyBelowFold>,
    );

    expect(screen.getByText("тяжёлый раздел")).toBeInTheDocument();
  });

  it("без IntersectionObserver (старый браузер) рендерит сразу", () => {
    // @ts-expect-error — намеренно убираем API
    delete globalThis.IntersectionObserver;

    render(
      <LazyBelowFold label="Подготовка">
        <p>тяжёлый раздел</p>
      </LazyBelowFold>,
    );

    expect(screen.getByText("тяжёлый раздел")).toBeInTheDocument();
  });
});
