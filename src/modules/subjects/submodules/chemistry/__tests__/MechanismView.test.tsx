import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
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
