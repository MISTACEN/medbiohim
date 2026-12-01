import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MechanismView } from "../MechanismView";

describe("MechanismView", () => {
  it("показывает каталог механизмов и стрелки первого шага", () => {
    const { container } = render(<MechanismView />);
    expect(screen.getByRole("button", { name: /SN2/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /SEAr/ })).toBeTruthy();

    const arrows = container.querySelectorAll("path[marker-end]");
    expect(arrows.length).toBeGreaterThan(0);
    expect(container.textContent).toContain("пара e⁻");
  });

  it("переключает механизм и его шаги", () => {
    const { container } = render(<MechanismView />);
    fireEvent.click(screen.getByRole("button", { name: /SN1/ }));
    expect(container.textContent).toContain("Ионизация");

    fireEvent.click(screen.getByRole("button", { name: /3\. Продукт/ }));
    expect(container.textContent).toContain("переноса протона");
  });

  it("галочка «стрелки e⁻» скрывает и возвращает стрелки", () => {
    const { container } = render(<MechanismView />);
    const toggle = screen.getByRole("checkbox");
    expect(container.querySelectorAll("path[marker-end]").length).toBeGreaterThan(0);
    fireEvent.click(toggle);
    expect(container.querySelectorAll("path[marker-end]").length).toBe(0);
    fireEvent.click(toggle);
    expect(container.querySelectorAll("path[marker-end]").length).toBeGreaterThan(0);
  });

  it("рисует энергопрофиль и подписи шагов", () => {
    const { container } = render(<MechanismView />);
    expect(screen.getByText("Энергетический профиль")).toBeTruthy();
    expect(container.querySelectorAll("figure svg circle").length).toBeGreaterThan(2);
  });

  it("показывает электронные эффекты шага и подсвечивает атом", () => {
    const { container } = render(<MechanismView />);
    expect(container.textContent).toContain("Электронные эффекты");
    expect(container.textContent).toContain("−I");
    const halo = [...container.querySelectorAll("circle")].filter(
      (c) => c.getAttribute("stroke-dasharray") === "3 3",
    );
    expect(halo.length).toBeGreaterThan(0);
  });

  it("показывает, какие связи рвутся и образуются", () => {
    const { container } = render(<MechanismView />);
    expect(container.textContent).toContain("Рвётся:");
  });
});

describe("MechanismView: сравнение SN1/SN2", () => {
  it("включает режим «сравнить» и подписывает оба энергопрофиля", () => {
    render(<MechanismView />);
    fireEvent.click(screen.getByRole("button", { name: "Сравнить" }));

    expect(screen.getByRole("group", { name: "Шаги сравнения" })).toBeTruthy();
    expect(screen.getByText("SN2 — один горб")).toBeTruthy();
    expect(screen.getByText("SN1 — два горба и интермедиат")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Шаг 3" })).toBeTruthy();
  });

  it("общие кнопки шагов переключают обе схемы одновременно", () => {
    const { container } = render(<MechanismView />);
    fireEvent.click(screen.getByRole("button", { name: "Сравнить" }));
    fireEvent.click(screen.getByRole("button", { name: "Шаг 2" }));

    const shown = [...container.querySelectorAll("[data-step-id]")].map((el) =>
      el.getAttribute("data-step-id"),
    );
    expect(shown).toEqual(["sn2-2", "sn1-2"]);
  });

  it("возвращается из сравнения к одному механизму", () => {
    render(<MechanismView />);
    fireEvent.click(screen.getByRole("button", { name: "Сравнить" }));
    fireEvent.click(screen.getByRole("button", { name: "← по одному" }));

    expect(screen.queryByRole("group", { name: "Шаги сравнения" })).toBeNull();
    expect(screen.getByText("Энергетический профиль")).toBeTruthy();
  });
});

describe("MechanismView: печать", () => {
  it("лист печати не занимает место на экране до нажатия «Печать»", () => {
    render(<MechanismView />);
    expect(screen.getByRole("button", { name: "Печать" })).toBeTruthy();
    expect(document.querySelector("[data-mechanism-print-root]")).toBeNull();
  });

  it("печатный лист собирает все шаги, сводку и энергопрофиль", async () => {
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});
    render(<MechanismView />);
    fireEvent.click(screen.getByRole("button", { name: "Печать" }));

    const sheet = await waitFor(() => {
      const node = document.querySelector<HTMLElement>("[data-mechanism-print-root]");
      if (!node) throw new Error("печатный лист не появился");
      return node;
    });

    expect(sheet.querySelectorAll("[data-print-step]")).toHaveLength(2);
    expect(sheet.textContent).toContain("HO⁻ + CH₃Br");
    expect(sheet.textContent).toContain("Атака нуклеофила с тыла");
    expect(sheet.textContent).toContain("Энергетический профиль");
    expect(sheet.querySelectorAll("svg[data-step-id]")).toHaveLength(2);

    printSpy.mockRestore();
  });
});

describe("MechanismView: сравнение любых двух механизмов", () => {
  it("выбирает вторую пару через подписи механизмов, а не только SN1/SN2", () => {
    const { container } = render(<MechanismView />);
    fireEvent.click(screen.getByRole("button", { name: "Сравнить" }));

    const second = screen.getByLabelText("Второй механизм") as HTMLSelectElement;
    fireEvent.change(second, { target: { value: "sear-nitration" } });

    expect(screen.getByRole("button", { name: "Шаг 4" })).toBeTruthy();
    expect(screen.getByText("SEAr — два горба: атака электрофила и отщепление протона; между ними ареноний")).toBeTruthy();
    expect(container.querySelector('[data-mechanism-id="sear-nitration"]')).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Шаг 4" }));
    const shown = [...container.querySelectorAll("[data-step-id]")].map((el) =>
      el.getAttribute("data-step-id"),
    );
    expect(shown).toEqual(["sear-4"]);
    expect(container.textContent).toContain("на этом шаге цепочка уже закончилась");
  });

  it("переключает первый механизм пары", () => {
    const { container } = render(<MechanismView />);
    fireEvent.click(screen.getByRole("button", { name: "Сравнить" }));

    const first = screen.getByLabelText("Первый механизм") as HTMLSelectElement;
    fireEvent.change(first, { target: { value: "ade-propene-hbr" } });

    const shown = [...container.querySelectorAll("[data-step-id]")].map((el) =>
      el.getAttribute("data-step-id"),
    );
    expect(shown).toEqual(["ade-1", "sn1-1"]);
    expect(screen.getByRole("button", { name: "Шаг 4" })).toBeTruthy();
  });
});

describe("MechanismView: печать активного механизма", () => {
  it("печатает все шаги выбранного механизма, а не только первый", async () => {
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});
    render(<MechanismView />);

    fireEvent.click(screen.getByRole("button", { name: /AdE/ }));
    fireEvent.click(screen.getByRole("button", { name: "Печать" }));

    const sheet = await waitFor(() => {
      const node = document.querySelector<HTMLElement>("[data-mechanism-print-root]");
      if (!node) throw new Error("печатный лист не появился");
      return node;
    });

    expect(sheet.querySelectorAll("[data-print-mechanism]")).toHaveLength(1);
    expect(sheet.querySelectorAll("[data-print-step]")).toHaveLength(4);
    expect(sheet.querySelectorAll("svg[data-step-id]")).toHaveLength(4);
    expect(sheet.textContent).toContain("CH₃–CHBr–CH₃");
    expect(sheet.textContent).toContain("Продукт: 2-бромпропан");
    expect(sheet.textContent).toContain("Энергетический профиль");

    printSpy.mockRestore();
  });

  it("в сравнении печатает активный механизм и оба механизма пары", async () => {
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});
    render(<MechanismView />);

    fireEvent.click(screen.getByRole("button", { name: "Сравнить" }));
    fireEvent.change(screen.getByLabelText("Второй механизм"), {
      target: { value: "sear-nitration" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Печать" }));

    const sheet = await waitFor(() => {
      const node = document.querySelector<HTMLElement>("[data-mechanism-print-root]");
      if (!node) throw new Error("печатный лист не появился");
      return node;
    });

    const ids = [...sheet.querySelectorAll("[data-print-mechanism]")].map((el) =>
      el.getAttribute("data-print-mechanism"),
    );
    expect(ids).toEqual(["sn2", "sear-nitration"]);
    expect(sheet.querySelectorAll('[data-print-step^="sear-"]')).toHaveLength(4);

    printSpy.mockRestore();
  });
});
