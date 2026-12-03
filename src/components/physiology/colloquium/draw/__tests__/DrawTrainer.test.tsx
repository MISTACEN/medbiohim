import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getQuestionContext } from "../expected-elements";
import DrawTrainer from "../DrawTrainer";

/**
 * jsdom не рисует: подменяем 2d-контекст, экспорт и размеры холста, чтобы
 * проверить поведение компонента (штрихи, отмену, сохранение, проверку ИИ).
 */

const DRAWING = "data:image/png;base64,AAAA";

type CtxMock = Record<string, ReturnType<typeof vi.fn>>;

function createContext(): CtxMock {
  const ctx: CtxMock = {};
  for (const method of [
    "setTransform", "clearRect", "beginPath", "moveTo", "lineTo", "stroke",
    "fill", "fillRect", "arc", "save", "restore", "drawImage", "scale",
  ]) {
    ctx[method] = vi.fn();
  }
  return ctx;
}

let ctx: CtxMock;
let dataUrl: string;

beforeAll(() => {
  if (typeof window.PointerEvent === "undefined") {
    class PointerEventPolyfill extends MouseEvent {
      pointerId: number;
      pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 1;
        this.pointerType = init.pointerType ?? "mouse";
      }
    }
    Object.defineProperty(window, "PointerEvent", { value: PointerEventPolyfill, configurable: true });
  }
});

beforeEach(() => {
  ctx = createContext();
  dataUrl = DRAWING;
  window.localStorage.clear();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(() => dataUrl);
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue({
    left: 0, top: 0, width: 800, height: 480, right: 800, bottom: 480, x: 0, y: 0,
    toJSON: () => ({}),
  } as DOMRect);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function surface() {
  return screen.getByTestId("draw-surface");
}

function drawStroke(points: Array<[number, number]>) {
  const canvas = surface();
  const [first, ...rest] = points;
  fireEvent.pointerDown(canvas, { pointerId: 1, pointerType: "mouse", button: 0, buttons: 1, clientX: first[0], clientY: first[1] });
  for (const [x, y] of rest) {
    fireEvent.pointerMove(canvas, { pointerId: 1, pointerType: "mouse", buttons: 1, clientX: x, clientY: y });
  }
  fireEvent.pointerUp(canvas, { pointerId: 1, pointerType: "mouse", clientX: points.at(-1)![0], clientY: points.at(-1)![1] });
}

describe("DrawTrainer", () => {
  it("рендерит холст, подсказку и доступные органы управления", () => {
    render(<DrawTrainer questionId={4} title="Потенциал действия и фазы" />);

    expect(screen.getByRole("img", { name: /Потенциал действия и фазы/ })).toBe(surface());
    expect(screen.getByText("Что нарисовать")).toBeInTheDocument();
    // Подсказка строится из keyPoints вопроса: у вопроса 4 они заполнены,
    // поэтому проверяем первый ожидаемый элемент, а нейтральный текст — на пустом.
    const { expected } = getQuestionContext(4);
    expect(expected.length).toBeGreaterThan(0);
    expect(screen.getByText(expected[0])).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Кисть" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ластик" })).toBeInTheDocument();
    expect(screen.getByText(/Рисуйте пальцем или мышью/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Отменить штрих" })).toBeDisabled();
  });

  it("добавляет штрих по pointer-событиям и сохраняет его в localStorage", () => {
    render(<DrawTrainer questionId={4} />);

    expect(surface()).toHaveAttribute("data-strokes", "0");
    drawStroke([[10, 10], [40, 30], [70, 45]]);

    expect(surface()).toHaveAttribute("data-strokes", "1");
    expect(ctx.lineTo).toHaveBeenCalled();
    expect(window.localStorage.getItem("physiology-colloquium:draw:4")).toBe(DRAWING);
  });

  it("отменяет последний штрих", () => {
    render(<DrawTrainer questionId={5} />);
    drawStroke([[10, 10], [20, 20]]);
    drawStroke([[30, 30], [40, 40]]);
    expect(surface()).toHaveAttribute("data-strokes", "2");

    fireEvent.click(screen.getByRole("button", { name: "Отменить штрих" }));

    expect(surface()).toHaveAttribute("data-strokes", "1");
    fireEvent.click(screen.getByRole("button", { name: "Отменить штрих" }));
    expect(surface()).toHaveAttribute("data-strokes", "0");
    expect(screen.getByRole("button", { name: "Отменить штрих" })).toBeDisabled();
  });

  it("очищает холст только после подтверждения", () => {
    render(<DrawTrainer questionId={6} />);
    drawStroke([[10, 10], [50, 50]]);

    fireEvent.click(screen.getByRole("button", { name: "Очистить" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(surface()).toHaveAttribute("data-strokes", "1");

    fireEvent.click(screen.getByRole("button", { name: "Отмена" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(surface()).toHaveAttribute("data-strokes", "1");

    fireEvent.click(screen.getByRole("button", { name: "Очистить" }));
    fireEvent.click(screen.getByRole("button", { name: "Да, очистить" }));

    expect(surface()).toHaveAttribute("data-strokes", "0");
    expect(window.localStorage.getItem("physiology-colloquium:draw:6")).toBeNull();
  });

  it("экспортирует рисунок в PNG dataURL", () => {
    render(<DrawTrainer questionId={7} />);
    drawStroke([[15, 15], [25, 25]]);

    fireEvent.click(screen.getByRole("button", { name: "Скачать PNG" }));

    expect(HTMLCanvasElement.prototype.toDataURL).toHaveBeenCalledWith("image/png");
    expect(window.localStorage.getItem("physiology-colloquium:draw:7")).toBe(DRAWING);
  });

  it("не сохраняет слишком большой рисунок", () => {
    dataUrl = "data:image/png;base64," + "A".repeat(1_600_000);
    render(<DrawTrainer questionId={8} />);
    drawStroke([[5, 5], [15, 15]]);

    expect(window.localStorage.getItem("physiology-colloquium:draw:8")).toBeNull();
    expect(screen.getByText(/слишком большой/)).toBeInTheDocument();
  });

  it("показывает результат проверки ИИ: распознано и не найдено", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        data: {
          recognized: ["Мембрана"],
          missing: ["Ионные каналы"],
          verdict: "partial",
          comment: "Добавьте подписи к каналам.",
          provider: "ai",
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<DrawTrainer questionId={4} />);
    drawStroke([[10, 10], [60, 60]]);
    fireEvent.click(screen.getByRole("button", { name: "Проверить рисунок" }));

    expect(await screen.findByText("Схема распознана частично")).toBeInTheDocument();
    expect(screen.getByText("Мембрана")).toBeInTheDocument();
    expect(screen.getByText("Ионные каналы")).toBeInTheDocument();
    expect(screen.getByText(/Добавьте подписи к каналам/)).toBeInTheDocument();

    const found = document.querySelector('[data-found="true"]');
    const missing = document.querySelector('[data-found="false"]');
    expect(found).toHaveTextContent("✓");
    expect(missing).toHaveTextContent("✗");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/colloquium/draw-check");
    expect(init.method).toBe("POST");
    const body = JSON.parse(String(init.body));
    expect(body.questionId).toBe(4);
    expect(body.image).toBe(DRAWING);
  });

  it("не падает, если эндпоинт проверки ещё не готов (404/501)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) }));

    render(<DrawTrainer questionId={4} />);
    drawStroke([[10, 10], [30, 30]]);
    fireEvent.click(screen.getByRole("button", { name: "Проверить рисунок" }));

    await waitFor(() => {
      expect(screen.getByText(/проверка рисунка пока недоступна/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("img")).toBeInTheDocument();
  });

  it("считает проверку недоступной, если на сервере нет vision-модели", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          data: {
            recognized: [],
            missing: [],
            verdict: "partial",
            comment: "проверка рисунка недоступна, сверьтесь с эталоном",
            provider: "none",
          },
        }),
      }),
    );

    render(<DrawTrainer questionId={4} />);
    drawStroke([[10, 10], [30, 30]]);
    fireEvent.click(screen.getByRole("button", { name: "Проверить рисунок" }));

    await waitFor(() => {
      expect(screen.getByText(/проверка рисунка пока недоступна/i)).toBeInTheDocument();
    });
  });
});
