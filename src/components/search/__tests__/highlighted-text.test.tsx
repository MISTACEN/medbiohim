import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { HighlightedText } from "@/components/search/HighlightedText";
import {
  clearHighlightInElement,
  highlightInElement,
  HIGHLIGHT_MARK_SELECTOR,
  revealFirstHighlight,
} from "@/lib/search-highlight";

/** У-813: подсветка совпадений поиска в тексте и готовом DOM. */
describe("У-813: HighlightedText", () => {
  it("оборачивает совпадение в <mark> с data-search-highlight", () => {
    const { container } = render(<HighlightedText text="Кровь переносит кислород, кровь защищает" query="кровь" />);
    const marks = container.querySelectorAll("mark[data-search-highlight]");
    expect(marks).toHaveLength(2);
    expect(marks[0].textContent).toBe("Кровь");
    expect(marks[1].textContent).toBe("кровь");
    expect(marks[0].className).toContain("bg-[var(--status-warn-bg)]");
  });

  it("без запроса и без совпадений рендерит текст как есть", () => {
    const { container } = render(<HighlightedText text="Кровь. Функции крови" query="" />);
    expect(container.querySelector("mark")).toBeNull();
    expect(container.textContent).toBe("Кровь. Функции крови");
    const { container: noHit } = render(<HighlightedText text="Кровь" query="сердце" />);
    expect(noHit.querySelector("mark")).toBeNull();
  });

  it("экранный текст сохраняется целиком при подсветке", () => {
    render(<HighlightedText text="Кровь переносит кислород" query="кислород кровь" />);
    expect(screen.getByText(/Кровь/)).toBeInTheDocument();
    expect(document.body.textContent).toContain("Кровь переносит кислород");
  });
});

describe("У-813: highlightInElement — подсветка готового DOM", () => {
  it("расставляет mark внутри вложенных тегов и возвращает число совпадений", () => {
    const root = document.createElement("div");
    root.innerHTML = "<h2>Кровь</h2><p>Функции крови: <b>кровь</b> защищает.</p>";
    // «Кровь» в заголовке и «кровь» в <b>; «крови» — другая форма слова и не
    // подсвечивается: совпадение ищется по точному вхождению, без стемминга.
    expect(highlightInElement(root, "кровь")).toBe(2);
    const marks = root.querySelectorAll(HIGHLIGHT_MARK_SELECTOR);
    expect(marks).toHaveLength(2);
    expect(marks[0].textContent).toBe("Кровь");
    expect(marks[1].textContent).toBe("кровь");
    expect(root.querySelector("b mark")).not.toBeNull();
    expect(root.textContent).toBe("КровьФункции крови: кровь защищает.");
  });

  it("повторный вызов не плодит mark, clear возвращает исходный текст", () => {
    const root = document.createElement("div");
    root.innerHTML = "<p>Кровь и кровь</p>";
    highlightInElement(root, "кровь");
    highlightInElement(root, "кровь");
    expect(root.querySelectorAll("mark")).toHaveLength(2);
    clearHighlightInElement(root);
    expect(root.querySelectorAll("mark")).toHaveLength(0);
    expect(root.textContent).toBe("Кровь и кровь");
  });

  it("не трогает код, скрипты, поля ввода и узлы с data-no-highlight", () => {
    const root = document.createElement("div");
    root.innerHTML =
      "<p>Кровь</p><code>кровь</code><pre>кровь</pre><script>кровь</script>" +
      '<span data-no-highlight>кровь</span>';
    expect(highlightInElement(root, "кровь")).toBe(1);
    expect(root.querySelectorAll("mark")).toHaveLength(1);
    expect(root.querySelector("code mark, pre mark, span mark")).toBeNull();
  });

  it("revealFirstHighlight раскрывает свёрнутый details вокруг совпадения", () => {
    const root = document.createElement("div");
    root.innerHTML = "<details><summary>Раздел</summary><p>Кровь</p></details>";
    highlightInElement(root, "кровь");
    expect((root.querySelector("details") as HTMLDetailsElement).open).toBe(false);
    expect(revealFirstHighlight(root)).not.toBeNull();
    expect((root.querySelector("details") as HTMLDetailsElement).open).toBe(true);
  });
});
