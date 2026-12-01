import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Вкладка «Сопряжение»: примеры, вердикт и честный текстовый режим.
 *
 * RDKit в jsdom не грузится, поэтому первый блок проверяет именно то, что
 * видит студент без WASM: сообщение об офлайне, вердикт по SMILES, список
 * систем и отдельную строку про кето-енольную таутомерию. Второй блок — режим
 * с загруженным RDKit: картинки приходят из фикстуры, снятой настоящим RDKit.
 */

const mocks = vi.hoisted(() => ({
  renderMolecule: vi.fn(),
  loadRdkit: vi.fn(),
}));

vi.mock("@/lib/chemistry/rdkitClient", () => ({
  renderMolecule: mocks.renderMolecule,
  loadRdkit: mocks.loadRdkit,
}));

import rdkitSamples from "../../../lib/__tests__/fixtures/conjugation-rdkit-samples.json";
import { ConjugationView } from "../ConjugationView";

function rdkitJson(smiles: string): string {
  const sample = rdkitSamples.samples.find((item) => item.smiles === smiles);
  if (!sample) throw new Error(`нет фикстуры для ${smiles}`);
  return sample.json;
}

beforeEach(() => {
  mocks.renderMolecule.mockReset();
  mocks.loadRdkit.mockReset();
});

describe("ConjugationView без RDKit", () => {
  beforeEach(() => {
    mocks.renderMolecule.mockResolvedValue(null);
    mocks.loadRdkit.mockResolvedValue(null);
  });

  it("честно сообщает об офлайне и всё равно называет тип сопряжения", async () => {
    render(<ConjugationView smiles="COC=C" name="Винилметиловый эфир" />);

    expect(await screen.findByText(/RDKit не загрузился/)).toBeTruthy();
    expect(screen.getByText("p,π-сопряжение")).toBeTruthy();
    expect(screen.getByText(/неподелённая пара O\/N\/S стоит рядом/i)).toBeTruthy();
    expect(screen.getByText("O–C=C")).toBeTruthy();
    expect(screen.getByText("+M")).toBeTruthy();
    // Картинок нет — и не должно быть пустого белого блока.
    expect(screen.queryByRole("img", { name: /Структура/ })).toBeNull();
  });

  it("кнопка примера переключает молекулу и показывает эталонный разбор", async () => {
    render(<ConjugationView smiles="CCO" name="Этанол" />);
    expect(await screen.findByText("сопряжения нет")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "C₆H₅–NO₂" }));

    expect(await screen.findByText(/^Пример: C₆H₅–NO₂$/)).toBeTruthy();
    expect(await screen.findByText("π,π-сопряжение")).toBeTruthy();
    expect(screen.getByText("Ar–N=O")).toBeTruthy();
    expect(screen.getByText(/Сходится с эталоном/)).toBeTruthy();
  });

  it("возвращает к исходной молекуле после примера", async () => {
    render(<ConjugationView smiles="CCO" name="Этанол" />);
    await screen.findByText("сопряжения нет");

    fireEvent.click(screen.getByRole("button", { name: "бензол" }));
    expect(await screen.findByText("ароматическая система")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /вернуться к молекуле/i }));
    expect(await screen.findByText("сопряжения нет")).toBeTruthy();
    expect(screen.getByText("CCO")).toBeTruthy();
  });

  it("кето-форма ацетоуксусной кислоты: «нет» и отдельная строка про енол", async () => {
    render(<ConjugationView smiles="CC(=O)CC(=O)O" name="Ацетоуксусная кислота" />);

    expect(await screen.findByText("сопряжения нет")).toBeTruthy();
    expect(screen.getByText(/Кето-енольная таутомерия/)).toBeTruthy();
    expect(screen.getByText(/появляется цепочка C=C–C=O/i)).toBeTruthy();
  });

  it("мусор в SMILES — ошибка записи, а не пустой экран", async () => {
    render(<ConjugationView smiles="C1CC" />);
    expect(await screen.findByText(/Не удалось разобрать SMILES/)).toBeTruthy();
  });

  it("пустой smiles — приглашение выбрать пример", () => {
    render(<ConjugationView smiles="" />);
    expect(screen.getByText(/Введите молекулу, выберите готовый пример/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: "CH₂=CH–OCH₃" })).toBeTruthy();
  });
});

describe("ConjugationView с RDKit", () => {
  beforeEach(() => {
    mocks.loadRdkit.mockResolvedValue({});
    mocks.renderMolecule.mockImplementation(async (smiles: string) => ({
      svg: `<svg data-smiles="${smiles}"></svg>`,
      json: rdkitJson(smiles),
    }));
  });

  it("рисует π-систему и неподелённую пару отдельными картинками", async () => {
    render(<ConjugationView smiles="C=CC(=O)O" name="Акриловая кислота" />);

    expect(await screen.findByText("оба типа сопряжения")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Структура: π-система" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Структура: Неподелённая пара" })).toBeTruthy();
    expect(screen.queryByText(/RDKit не загрузился/)).toBeNull();
  });

  it("для «нет сопряжения» рисует обычную структуру без подсветки", async () => {
    render(<ConjugationView smiles="CCO" name="Этанол" />);

    expect(await screen.findByText("сопряжения нет")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Структура: Структура" })).toBeTruthy();
  });

  it("для ароматики предупреждает, что отдельных π,π-фрагментов нет", async () => {
    render(<ConjugationView smiles="c1ccccc1" name="Бензол" />);

    expect(await screen.findByText("ароматическая система")).toBeTruthy();
    expect(screen.getByText(/отдельных π,π- или p,π-фрагментов вне кольца нет/i)).toBeTruthy();
  });
});
