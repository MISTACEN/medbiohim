import { StrictMode, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Mol3DView } from "../Mol3DView";
import { fetchSdf, load3Dmol } from "@/lib/chemistry/threedmolClient";

/**
 * Поведение 3D-просмотрщика без реального WebGL: 3Dmol подменён заглушкой,
 * поэтому проверяем именно контракт компонента — один viewer на монтирование,
 * смену стиля без сброса камеры, вращение, освобождение viewer при unmount,
 * ресайз и честное сообщение об отсутствии 3D-конформера.
 */

vi.mock("@/lib/chemistry/threedmolClient", () => ({
  load3Dmol: vi.fn(),
  fetchSdf: vi.fn(),
}));

// jsdom без пакета canvas: не даём HTMLCanvasElement.getContext шуметь в stderr.
vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

const SDF_TEXT = "этанол\n  Mrv 1\n\n 2  2  0  0  0  0\nM  END\n$$$$\n";
const SDF_URL =
  "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/702/record/SDF?record_type=3d";

type ViewerStub = {
  canvas: HTMLCanvasElement;
  addModel: ReturnType<typeof vi.fn>;
  setStyle: ReturnType<typeof vi.fn>;
  zoomTo: ReturnType<typeof vi.fn>;
  render: ReturnType<typeof vi.fn>;
  clear: ReturnType<typeof vi.fn>;
  resize: ReturnType<typeof vi.fn>;
  spin: ReturnType<typeof vi.fn>;
  setBackgroundColor: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
};

let created: ViewerStub[] = [];
let resizeCallbacks: ResizeObserverCallback[] = [];

function makeViewer(): ViewerStub {
  return {
    canvas: document.createElement("canvas"),
    addModel: vi.fn(),
    setStyle: vi.fn(),
    zoomTo: vi.fn(),
    render: vi.fn(),
    clear: vi.fn(),
    resize: vi.fn(),
    spin: vi.fn(),
    setBackgroundColor: vi.fn(),
    dispose: vi.fn(),
  };
}

const createViewer = vi.fn((host: HTMLElement) => {
  const viewer = makeViewer();
  host.appendChild(viewer.canvas);
  created.push(viewer);
  return viewer;
});

class ResizeObserverStub {
  constructor(cb: ResizeObserverCallback) {
    resizeCallbacks.push(cb);
  }
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

function lastResizeCallback(): ResizeObserverCallback {
  const cb = resizeCallbacks[resizeCallbacks.length - 1];
  if (!cb) throw new Error("ResizeObserver не был создан");
  return cb;
}

async function renderLoaded(ui: ReactElement) {
  const result = render(ui);
  await waitFor(() => expect(createViewer).toHaveBeenCalledTimes(1));
  await waitFor(() =>
    expect(screen.queryByText("Загрузка 3D…")).not.toBeInTheDocument(),
  );
  return result;
}

beforeEach(() => {
  created = [];
  resizeCallbacks = [];
  createViewer.mockClear();
  vi.mocked(load3Dmol).mockResolvedValue(
    { createViewer } as unknown as Awaited<ReturnType<typeof load3Dmol>>,
  );
  vi.mocked(fetchSdf).mockResolvedValue(SDF_TEXT);
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
});

afterEach(() => {
  // cleanup из vitest.setup.ts размонтирует компоненты уже после этого хука,
  // поэтому шпион getContext не восстанавливаем — иначе jsdom снова шумит.
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("Mol3DView: жизненный цикл viewer", () => {
  it("создаёт один viewer, кладёт SDF и растягивает канвас по ширине", async () => {
    render(<Mol3DView sdfText={SDF_TEXT} caption="этанол" />);

    await waitFor(() => expect(createViewer).toHaveBeenCalledTimes(1));
    const viewer = created[0];

    expect(viewer.addModel).toHaveBeenCalledWith(SDF_TEXT, "sdf");
    expect(viewer.zoomTo).toHaveBeenCalledTimes(1);

    const host = screen.getByTestId("mol3d-host");
    expect(host).toHaveStyle({ height: "320px", width: "100%" });
    expect(host.querySelectorAll("canvas")).toHaveLength(1);
    expect(viewer.canvas.style.width).toBe("100%");
    expect(viewer.canvas.style.height).toBe("100%");
  });

  it("в StrictMode не создаёт второй viewer на повторном эффекте", async () => {
    render(
      <StrictMode>
        <Mol3DView sdfText={SDF_TEXT} />
      </StrictMode>,
    );

    await waitFor(() => expect(createViewer).toHaveBeenCalledTimes(1));
    // повторный проход effect отменён до await, поэтому второго viewer нет
    await new Promise((r) => setTimeout(r, 20));
    expect(createViewer).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("mol3d-host").querySelectorAll("canvas")).toHaveLength(1);
  });

  it("при смене sdfText уничтожает старый viewer и оставляет ровно один канвас", async () => {
    const { rerender } = await renderLoaded(<Mol3DView sdfText={SDF_TEXT} />);
    const first = created[0];

    rerender(<Mol3DView sdfText={SDF_TEXT + "\n"} />);

    await waitFor(() => expect(createViewer).toHaveBeenCalledTimes(2));
    expect(first.clear).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("mol3d-host").querySelectorAll("canvas")).toHaveLength(1);
  });

  it("на unmount останавливает спин, очищает viewer и вычищает host", async () => {
    const { unmount } = await renderLoaded(<Mol3DView sdfText={SDF_TEXT} />);
    const viewer = created[0];
    fireEvent.click(screen.getByRole("button", { name: "Вращение" }));
    viewer.spin.mockClear();

    unmount();

    expect(viewer.spin).toHaveBeenCalledWith(false);
    expect(viewer.clear).toHaveBeenCalledTimes(1);
    expect(viewer.dispose).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("mol3d-host")).not.toBeInTheDocument();
  });
});

describe("Mol3DView: стили и вращение", () => {
  it("применяет стиль по клику, не сбрасывая камеру и не пересоздавая viewer", async () => {
    await renderLoaded(<Mol3DView sdfText={SDF_TEXT} />);
    const viewer = created[0];

    expect(screen.getByRole("button", { name: "Палочки" })).toHaveAttribute(
      "data-style",
      "stick",
    );

    fireEvent.click(screen.getByRole("button", { name: "Шарики" }));
    expect(viewer.setStyle).toHaveBeenCalledWith({}, { sphere: { scale: 0.35 } });

    fireEvent.click(screen.getByRole("button", { name: "Линии" }));
    expect(viewer.setStyle).toHaveBeenLastCalledWith({}, { line: {} });

    // камера и модель не пересоздаются
    expect(viewer.zoomTo).toHaveBeenCalledTimes(1);
    expect(viewer.addModel).toHaveBeenCalledTimes(1);
    expect(createViewer).toHaveBeenCalledTimes(1);
  });

  it("кнопка Вращение даёт spin('y'), повторный клик — spin(false), смена стиля не мешает", async () => {
    await renderLoaded(<Mol3DView sdfText={SDF_TEXT} />);
    const viewer = created[0];
    viewer.spin.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Вращение" }));
    expect(viewer.spin).toHaveBeenLastCalledWith("y");

    fireEvent.click(screen.getByRole("button", { name: "Шарики" }));
    expect(viewer.spin).not.toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByRole("button", { name: "Стоп" }));
    expect(viewer.spin).toHaveBeenLastCalledWith(false);
  });
});

describe("Mol3DView: ресайз и отсутствие SDF", () => {
  it("ResizeObserver вызывает viewer.resize() и перерисовку", async () => {
    await renderLoaded(<Mol3DView sdfText={SDF_TEXT} />);
    const viewer = created[0];
    const rendersBefore = viewer.render.mock.calls.length;

    lastResizeCallback()([], {} as ResizeObserver);

    expect(viewer.resize).toHaveBeenCalledTimes(1);
    expect(viewer.render.mock.calls.length).toBeGreaterThan(rendersBefore);
  });

  it("без 3D-конформера показывает сообщение и ссылку на SDF", async () => {
    vi.mocked(fetchSdf).mockResolvedValue(null);

    render(<Mol3DView sdfUrl={SDF_URL} />);

    expect(
      await screen.findByText(
        "У этого вещества нет 3D-конформера в PubChem — откройте 2D.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "открыть SDF" })).toHaveAttribute(
      "href",
      SDF_URL,
    );
    expect(fetchSdf).toHaveBeenCalledWith(SDF_URL);
    expect(createViewer).not.toHaveBeenCalled();
  });

  it("без sdfUrl сообщение остаётся, но ссылки нет", async () => {
    render(<Mol3DView />);

    expect(
      await screen.findByText(
        "У этого вещества нет 3D-конформера в PubChem — откройте 2D.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "открыть SDF" })).not.toBeInTheDocument();
    expect(createViewer).not.toHaveBeenCalled();
  });
});
