import { act, render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-648: подсказки диагностикума — хук `useDiagnosticumHint` и панель
 * `DiagnosticumHints`. Подсказки выдаются по одной в порядке уровней:
 * список растёт (1→2→3→4), сброс — при новом задании/смене режима.
 * Порядок уровней гарантирует сервер (без `level` отдаёт следующую по
 * порядку) — клиент только накапливает список, поэтому уровни 1→2→3→4
 * проверяем на данных, которые сервер возвращает по порядку.
 */

const api = vi.hoisted(() => ({
  requestDiagnosticumHint: vi.fn(),
  srsAddTrainerCard: vi.fn(),
}));

vi.mock("@/lib/diagnosticum-api", () => ({
  requestDiagnosticumHint: api.requestDiagnosticumHint,
}));

vi.mock("@/lib/features-api", () => ({
  srsAddTrainerCard: api.srsAddTrainerCard,
}));

import { useDiagnosticumHint } from "@/components/trainers/use-diagnosticum-actions";
import { DiagnosticumHints } from "@/components/trainers/DiagnosticumHints";
import type { DiagnosticumHint } from "@/lib/diagnosticum-api";

const hint = (level: number, text: string): DiagnosticumHint => ({
  level,
  hint: text,
  hints_used: level,
  hints_total: 4,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useDiagnosticumHint: подсказки идут по порядку 1→2→3→4", () => {
  it("каждый запрос добавляет одну подсказку, уровни идут по возрастанию", async () => {
    const onBusy = vi.fn();
    const onError = vi.fn();
    const { result } = renderHook(() =>
      useDiagnosticumHint({ attemptId: "a1", answered: false, onBusy, onError }),
    );

    expect(result.current.hints).toEqual([]);

    for (const [level, text] of [
      [1, "Смотри на окраску препарата"],
      [2, "Это соединительная ткань"],
      [3, "Обрати внимание на межклеточное вещество"],
      [4, "Это гиалиновый хрящ"],
    ] as const) {
      api.requestDiagnosticumHint.mockResolvedValueOnce({
        ok: true,
        data: hint(level, text),
      });
      await act(async () => {
        await result.current.ask();
      });
      expect(result.current.hints.map((item) => item.level)).toEqual(
        Array.from({ length: level }, (_, i) => i + 1),
      );
    }

    expect(result.current.hints.map((item) => item.hint)).toEqual([
      "Смотри на окраску препарата",
      "Это соединительная ткань",
      "Обрати внимание на межклеточное вещество",
      "Это гиалиновый хрящ",
    ]);
    expect(api.requestDiagnosticumHint).toHaveBeenCalledTimes(4);
    expect(api.requestDiagnosticumHint).toHaveBeenCalledWith("a1");
  });

  it("список не дублирует и не перемешивает уже выданные подсказки при повторных рендерах", async () => {
    api.requestDiagnosticumHint.mockResolvedValue({ ok: true, data: hint(1, "первая") });
    const { result, rerender } = renderHook(() =>
      useDiagnosticumHint({ attemptId: "a1", answered: false, onBusy: () => {}, onError: () => {} }),
    );
    await act(async () => {
      await result.current.ask();
    });
    rerender();
    rerender();
    expect(result.current.hints).toHaveLength(1);
  });

  it("после ответа (answered) подсказку запросить нельзя", async () => {
    const { result } = renderHook(() =>
      useDiagnosticumHint({ attemptId: "a1", answered: true, onBusy: () => {}, onError: () => {} }),
    );
    await act(async () => {
      await result.current.ask();
    });
    expect(api.requestDiagnosticumHint).not.toHaveBeenCalled();
    expect(result.current.hints).toEqual([]);
  });

  it("без attemptId подсказка не запрашивается", async () => {
    const { result } = renderHook(() =>
      useDiagnosticumHint({ attemptId: undefined, answered: false, onBusy: () => {}, onError: () => {} }),
    );
    await act(async () => {
      await result.current.ask();
    });
    expect(api.requestDiagnosticumHint).not.toHaveBeenCalled();
  });

  it("ошибка API не добавляет подсказку и уходит в onError", async () => {
    const onError = vi.fn();
    api.requestDiagnosticumHint.mockResolvedValueOnce({
      ok: false,
      error: { message: "Подсказки исчерпаны" },
    });
    const { result } = renderHook(() =>
      useDiagnosticumHint({ attemptId: "a1", answered: false, onBusy: () => {}, onError }),
    );
    await act(async () => {
      await result.current.ask();
    });
    expect(result.current.hints).toEqual([]);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toContain("Подсказки исчерпаны");
  });

  it("onBusy true→false вокруг запроса", async () => {
    const onBusy = vi.fn();
    api.requestDiagnosticumHint.mockResolvedValueOnce({ ok: true, data: hint(1, "т") });
    const { result } = renderHook(() =>
      useDiagnosticumHint({ attemptId: "a1", answered: false, onBusy, onError: () => {} }),
    );
    await act(async () => {
      await result.current.ask();
    });
    expect(onBusy.mock.calls[0][0]).toBe(true);
    expect(onBusy.mock.calls[onBusy.mock.calls.length - 1]?.[0]).toBe(false);
  });

  it("reset очищает список — новый задание начинается без подсказок", async () => {
    api.requestDiagnosticumHint.mockResolvedValue({ ok: true, data: hint(1, "т") });
    const { result } = renderHook(() =>
      useDiagnosticumHint({ attemptId: "a1", answered: false, onBusy: () => {}, onError: () => {} }),
    );
    await act(async () => {
      await result.current.ask();
    });
    expect(result.current.hints).toHaveLength(1);
    act(() => result.current.reset());
    expect(result.current.hints).toEqual([]);
  });

  it("инвариант: подсказка — это текстовая строка, а не эталон ответа", () => {
    // Диагностикум не рассылает правильные варианты через подсказки:
    // DiagnosticumHint = { level, hint, hints_used, hints_total } — поля
    // correct/answer/options в типе отсутствуют, эталон приходит только
    // в DiagnosticumResult после отправки ответа. Проверяем форму данных.
    const sample: DiagnosticumHint = hint(4, "последняя подсказка");
    expect(Object.keys(sample).sort()).toEqual(["hint", "hints_total", "hints_used", "level"]);
    expect(typeof sample.hint).toBe("string");
  });
});

describe("DiagnosticumHints: панель выданных подсказок", () => {
  it("без подсказок не рендерит ничего", () => {
    const { container } = render(<DiagnosticumHints hints={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("показывает каждую подсказку со своим уровнем", () => {
    render(
      <DiagnosticumHints
        hints={[
          hint(1, "Смотри на окраску"),
          hint(2, "Соединительная ткань"),
        ]}
      />,
    );
    expect(screen.getByText("Подсказка 1.")).toBeTruthy();
    expect(screen.getByText("Подсказка 2.")).toBeTruthy();
    expect(screen.getByText(/Смотри на окраску/)).toBeTruthy();
    expect(screen.getByText(/Соединительная ткань/)).toBeTruthy();
  });

  it("рендерит все четыре уровня по порядку", () => {
    const { container } = render(
      <DiagnosticumHints
        hints={[
          hint(1, "первая"),
          hint(2, "вторая"),
          hint(3, "третья"),
          hint(4, "четвёртая"),
        ]}
      />,
    );
    const items = container.querySelectorAll("li");
    expect(items).toHaveLength(4);
    expect(items[0]!.textContent).toContain("Подсказка 1.");
    expect(items[3]!.textContent).toContain("Подсказка 4.");
  });
});
