import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Единый раздел «Структуры»: вкладки (2D, 3D, VSEPR, Проекции, Механизмы,
 * Карточка) показывают одну и ту же молекулу, а переключение вкладки или способа
 * ввода не перезапрашивает вещество и не теряет набранную запись.
 *
 * Сеть не нужна: `/chemistry/structure` и `/chemistry/resolve` замоканы, RDKit и
 * 3Dmol в jsdom не грузятся — компоненты получают пустой SVG и честное «нет
 * изображения», как при недоступном CDN.
 */

const mocks = vi.hoisted(() => ({
  chemStructure: vi.fn(),
  chemResolve: vi.fn(),
}));

vi.mock("@/lib/features-api", () => ({
  chemStructure: mocks.chemStructure,
  chemResolve: mocks.chemResolve,
}));

vi.mock("@/lib/chemistry/rdkitClient", () => ({
  smilesToSvg: vi.fn(async () => null),
  moleculeStructure: vi.fn(async () => null),
}));

import { StructuresArea } from "../StructuresArea";

const ASPIRIN = {
  input: "CC(=O)Oc1ccccc1C(=O)O",
  kind: "smiles" as const,
  formula: "C9H8O4",
  mass: 180.16,
  atoms: { C: 9, H: 8, O: 4 },
  pubchem: {
    cid: 2244,
    name: "Ацетилсалициловая кислота",
    iupacName: "2-acetyloxybenzoic acid",
    formula: "C9H8O4",
    isomericSmiles: "CC(=O)Oc1ccccc1C(=O)O",
    synonyms: ["Аспирин", "Acetylsalicylic acid"],
    url: "https://pubchem.ncbi.nlm.nih.gov/compound/2244",
  },
};

const GLUCOSE = {
  input: "C6H12O6",
  kind: "formula" as const,
  formula: "C6H12O6",
  mass: 180.156,
  atoms: { C: 6, H: 12, O: 6 },
  pubchem: null,
};

beforeEach(() => {
  mocks.chemStructure.mockReset();
  mocks.chemResolve.mockReset();
  mocks.chemStructure.mockImplementation(async (query: { smiles?: string; formula?: string }) => ({
    ok: true,
    data: query.formula ? GLUCOSE : ASPIRIN,
  }));
  mocks.chemResolve.mockImplementation(async () => ({
    ok: true,
    data: {
      molecule: {
        name: "Глюкоза",
        formula: "C6H12O6",
        molecularWeight: 180.156,
        isomericSmiles: "OCC(O)C(O)C(O)C(O)C=O",
        canonicalSmiles: "OCC(O)C(O)C(O)C(O)C=O",
        cid: 5793,
      },
    },
  }));
});

describe("StructuresArea", () => {
  it("держит одну молекулу при переключении вкладок", async () => {
    render(<StructuresArea />);

    expect(await screen.findByText("Ацетилсалициловая кислота")).toBeInTheDocument();
    const callsAfterResolve = mocks.chemStructure.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: "Проекции" }));
    expect(screen.getByRole("button", { name: "Fischer" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Haworth" }));
    // Подпись проекции есть и в подписи рисунка, и на самой вкладке.
    expect(screen.getAllByText(/Haworth/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Карточка вещества" }));
    expect(screen.getByText("Синонимы")).toBeInTheDocument();
    // «Аспирин» есть и в примерах слева, поэтому проверяем оба вхождения.
    expect(screen.getAllByText("Аспирин").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/C9H8O4/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "2D" }));
    expect(await screen.findByText(/Молекулярная масса/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Ацетилсалициловая кислота" })).toBeInTheDocument();

    // Вкладки — это представления уже найденной молекулы, а не новый запрос.
    expect(mocks.chemStructure.mock.calls.length).toBe(callsAfterResolve);
  });

  it("не теряет ввод при смене способа ввода и разбирает формулу", async () => {
    render(<StructuresArea />);
    await screen.findByText("Ацетилсалициловая кислота");

    const input = screen.getByLabelText("Запись вещества") as HTMLInputElement;
    expect(input.value).toBe("CC(=O)Oc1ccccc1C(=O)O");

    fireEvent.click(screen.getByRole("tab", { name: "Брутто-формула" }));
    expect((screen.getByLabelText("Запись вещества") as HTMLInputElement).value).toBe(
      "CC(=O)Oc1ccccc1C(=O)O",
    );

    fireEvent.change(screen.getByLabelText("Запись вещества"), { target: { value: "C6H12O6" } });
    fireEvent.click(screen.getByRole("button", { name: /Показать/ }));

    await waitFor(() => expect(mocks.chemStructure).toHaveBeenCalledWith({ formula: "C6H12O6" }));
    expect((await screen.findAllByText("C6H12O6")).length).toBeGreaterThan(0);
  });

  it("ищет по названию и подставляет найденную молекулу во вкладки", async () => {
    render(<StructuresArea />);
    await screen.findByText("Ацетилсалициловая кислота");

    fireEvent.click(screen.getByRole("tab", { name: "Название" }));
    fireEvent.change(screen.getByLabelText("Запись вещества"), { target: { value: "глюкоза" } });
    fireEvent.click(screen.getByRole("button", { name: /Показать/ }));

    // Название сначала ищется в словаре кафедры, затем в PubChem: проверяем
    // общий исход — в панелях появилась именно глюкоза, а не прошлый аспирин.
    expect(await screen.findByRole("heading", { name: /глюкоз/i })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /ацетилсалициловая/i })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Карточка вещества" }));
    expect(screen.getByText("Состав")).toBeInTheDocument();
    expect(screen.getAllByText(/C6H12O6/).length).toBeGreaterThan(0);
  });

  it("в режиме рисования показывает поле по клеткам вместо текстового ввода", async () => {
    render(<StructuresArea />);
    await screen.findByText("Ацетилсалициловая кислота");

    fireEvent.click(screen.getByRole("tab", { name: "Рисование по клеткам" }));
    expect(screen.getByLabelText("Поле для рисования структурной формулы")).toBeInTheDocument();
    expect(screen.queryByLabelText("Запись вещества")).toBeNull();
    // Пустое поле не стирает молекулу, найденную до переключения режима.
    expect(screen.getByRole("heading", { name: "Ацетилсалициловая кислота" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "SMILES" }));
    expect(screen.getByLabelText("Запись вещества")).toBeInTheDocument();
  });
});