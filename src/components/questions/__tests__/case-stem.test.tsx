import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import { CaseStem } from "@/components/questions/CaseStem";

const data = {
  id: "case-1",
  title: "Препараты нервной ткани",
  stem: "Рассмотрите препараты и электронограммы нервной ткани.",
};

/**
 * Условие кейса (механика №5): свёрнуто по умолчанию, открывается тапом,
 * запоминает состояние на кейс и не рисуется, когда кейса нет.
 */
describe("CaseStem", () => {
  beforeEach(() => sessionStorage.clear());

  it("рисует свёрнутый блок с заголовком кейса", () => {
    render(<CaseStem data={data} />);
    const button = screen.getByRole("button");
    expect(button.textContent).toContain("Условие кейса: Препараты нервной ткани");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText(/Рассмотрите препараты/)).toBeNull();
  });

  it("раскрывает условие по тапу и запоминает это", () => {
    render(<CaseStem data={data} />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByText(/Рассмотрите препараты/)).not.toBeNull();
    expect(screen.getByRole("button").getAttribute("aria-expanded")).toBe("true");
    // Состояние кейса живёт в sessionStorage: следующий вопрос того же кейса
    // открывается уже развёрнутым.
    expect(JSON.parse(sessionStorage.getItem("mbh:case-open") || "{}")).toEqual({ "case-1": true });
  });

  it("молчит без данных и без условия", () => {
    const { container: empty } = render(<CaseStem data={null} />);
    expect(empty.querySelector('[data-testid="case-stem"]')).toBeNull();
    const { container: noStem } = render(<CaseStem data={{ ...data, stem: "" }} />);
    expect(noStem.querySelector('[data-testid="case-stem"]')).toBeNull();
  });
});
