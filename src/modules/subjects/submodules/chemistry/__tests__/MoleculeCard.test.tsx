import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ChemicalMolecule } from "@/lib/chemistry/types";
import { MoleculeCard } from "../MoleculeCard";
import { resolveMoleculeProfile } from "../moleculeProfile";

/**
 * Карточка вещества: класс и функциональные группы, эффекты заместителей, места
 * в курсе, копирование полей и печать листа.
 *
 * Сеть и словарь не нужны: словарь кафедры — обычный JSON, а PubChem здесь
 * заменён фикстурой молекулы. Проверяем именно то, что карточка обещает
 * студенту: известное показывает, неизвестное честно называет «не определено».
 */

const writeText = vi.fn(async () => {});

function molecule(overrides: Partial<ChemicalMolecule> = {}): ChemicalMolecule {
  return {
    name: "этанол",
    formula: "C2H6O",
    molecularWeight: 46.07,
    canonicalSmiles: "CCO",
    isomericSmiles: "CCO",
    provenance: { source: "local", label: "Словарь кафедры" },
    ...overrides,
  };
}

beforeEach(() => {
  writeText.mockClear();
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
});

describe("MoleculeCard: класс и функциональные группы", () => {
  it("берёт класс из словаря кафедры и выводит группы и эффекты класса", () => {
    render(<MoleculeCard molecule={molecule()} />);

    expect(screen.getByRole("heading", { name: "этанол" })).toBeInTheDocument();
    expect(screen.getByText("спирты")).toBeInTheDocument();
    expect(screen.getByText("−OH (гидроксильная)")).toBeInTheDocument();
    // Эффект −OH в таблице: −I по индукции и +M по сопряжению.
    expect(screen.getByText("−I, +M")).toBeInTheDocument();
    expect(screen.getByText(/Класс — из словаря кафедры/)).toBeInTheDocument();
  });

  it("не выдумывает класс и группы, если данных нет", () => {
    render(
      <MoleculeCard
        molecule={molecule({
          name: "соединение X-42",
          formula: "C42H2",
          molecularWeight: 506.4,
          canonicalSmiles: undefined,
          isomericSmiles: undefined,
        })}
      />,
    );

    expect(screen.getByText(/Класс в данных вещества не указан/)).toBeInTheDocument();
    // Класс, группы, эффекты и места в курсе — четыре честных «не определено».
    expect(screen.getAllByText(/не определено/).length).toBeGreaterThanOrEqual(4);
  });

  it("предпочитает класс и группы из extras", () => {
    render(
      <MoleculeCard
        molecule={molecule()}
        extras={{
          compoundClass: "карбоновые кислоты",
          functionalGroups: ["−COOH (карбоксильная)"],
          effectKeys: ["cooh"],
        }}
      />,
    );

    expect(screen.getByText("карбоновые кислоты")).toBeInTheDocument();
    expect(screen.queryByText("спирты")).toBeNull();
    expect(screen.getByText("−COOH (карбоксильная)")).toBeInTheDocument();
    expect(screen.getByText("−I, −M")).toBeInTheDocument();
    expect(screen.getByText(/Класс передан вместе с данными вещества/)).toBeInTheDocument();
  });
});

describe("MoleculeCard: где встречается и печать", () => {
  it("показывает места в курсе ссылками и тегами", () => {
    render(
      <MoleculeCard
        molecule={molecule()}
        extras={{
          coursePlaces: [
            { kind: "lecture", label: "Спирты и фенолы", href: "/subjects/organic_chemistry?tab=lectures" },
            { kind: "test", label: "Тест 1.2. Электронные эффекты" },
          ],
        }}
      />,
    );

    expect(screen.getByRole("link", { name: /Спирты и фенолы/ })).toHaveAttribute(
      "href",
      "/subjects/organic_chemistry?tab=lectures",
    );
    expect(screen.getByText(/Тест 1\.2\. Электронные эффекты/)).toBeInTheDocument();
    expect(screen.queryByText("не определено")).toBeNull();
  });

  it("печатает лист по веществу, а не всю страницу", async () => {
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});
    render(
      <MoleculeCard
        molecule={molecule()}
        extras={{ coursePlaces: [{ kind: "lecture", label: "Спирты и фенолы" }] }}
      />,
    );

    expect(document.querySelector("[data-molecule-print-root]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Печать" }));

    const sheet = await waitFor(() => {
      const node = document.querySelector<HTMLElement>("[data-molecule-print-root]");
      if (!node) throw new Error("печатный лист не появился");
      return node;
    });

    expect(document.documentElement.dataset.printScope).toBe("chem-molecule-card");
    expect(sheet.textContent).toContain("этанол");
    expect(sheet.textContent).toContain("Класс соединения");
    expect(sheet.textContent).toContain("спирты");
    expect(sheet.textContent).toContain("−OH (гидроксильная)");
    expect(sheet.textContent).toContain("Спирты и фенолы");
    expect(sheet.textContent).toContain("CCO");
    // Печать зовётся следующим тиком после появления листа — иначе браузер
    // снимет копию страницы до того, как лист попал в DOM.
    await waitFor(() => expect(printSpy).toHaveBeenCalled());

    printSpy.mockRestore();
  });
});

describe("MoleculeCard: копирование и пустые данные", () => {
  it("копирует формулу и массу рядом с полями", async () => {
    render(<MoleculeCard molecule={molecule()} />);

    fireEvent.click(screen.getByRole("button", { name: "Копировать формулу" }));
    expect(writeText).toHaveBeenCalledWith("C2H6O");

    fireEvent.click(screen.getByRole("button", { name: "Копировать массу" }));
    expect(writeText).toHaveBeenCalledWith("46.07");
  });

  it("не падает на пустых SMILES и не рисует пустой блок", () => {
    render(
      <MoleculeCard
        molecule={molecule({
          name: "соединение без структуры",
          formula: undefined,
          molecularWeight: undefined,
          canonicalSmiles: undefined,
          isomericSmiles: undefined,
        })}
      />,
    );

    expect(screen.getByRole("heading", { name: "соединение без структуры" })).toBeInTheDocument();
    expect(screen.queryByText("SMILES")).toBeNull();
    expect(screen.queryByRole("button", { name: "Копировать SMILES" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Копировать формулу" })).toBeNull();
  });
});

describe("resolveMoleculeProfile", () => {
  it("берёт класс по SMILES и не подставляет класс по частичному названию", () => {
    expect(resolveMoleculeProfile(molecule()).className).toBe("спирты");
    expect(resolveMoleculeProfile(molecule({ canonicalSmiles: undefined, isomericSmiles: undefined })).className).toBe(
      "спирты",
    );
    expect(resolveMoleculeProfile(molecule({ name: "нонадекан", canonicalSmiles: undefined, isomericSmiles: undefined })).className).toBeNull();
  });

  it("оставляет группы пустыми там, где их нет по существу класса", () => {
    const profile = resolveMoleculeProfile(
      molecule({ name: "пропан", formula: "C3H8", canonicalSmiles: "CCC", isomericSmiles: "CCC" }),
    );
    expect(profile.className).toBe("алканы");
    expect(profile.functionalGroups).toEqual([]);
    expect(profile.effects).toEqual([]);
    expect(profile.classNote).toMatch(/Функциональной группы нет/);
  });
});
