import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { LatinText } from "@/components/latin/LatinText";

/** У-786: латинский термин в тексте вопроса получает подсказку. */
describe("LatinText — подсказки в тексте вопроса", () => {
  it("оборачивает термин в span с title-подсказкой и сохраняет остальной текст", () => {
    render(<LatinText text="Hepar расположен справа, рядом с ren" />);
    const hint = screen.getByText("Hepar");
    expect(hint.getAttribute("title")).toBe("лат. hepar, hepatis — печень");
    expect(hint.getAttribute("data-latin-hint")).toBe("hepar, hepatis");
    expect(document.body.textContent).toBe("Hepar расположен справа, рядом с ren");
    expect(screen.getByText("ren").getAttribute("title")).toBe("лат. ren, renis — почка");
  });

  it("текст без терминов выводится как есть, без лишних узлов", () => {
    render(<LatinText text="Обычный вопрос без латыни" />);
    expect(document.body.textContent).toBe("Обычный вопрос без латыни");
    expect(document.querySelector("[data-latin-hint]")).toBeNull();
  });
});
