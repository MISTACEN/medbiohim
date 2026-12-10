import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BiologyCaseView } from "@/components/biology/cases/BiologyCaseView";
import { BiologyCasesList } from "@/components/biology/cases/BiologyCasesList";
import {
  biologyCases,
  biologyCasesCount,
  excerptOf,
  getBiologyCase,
  hasAnalyses,
  questionCountLabel,
  splitQuestions,
} from "@/lib/biology/cases";

/**
 * Ситуационные задачи биологии: список, экран задачи, раскрытие решения и
 * контракт вёрстки, который задаёт удобство на телефоне 390×844.
 *
 * jsdom не считает геометрию (нет layout, scrollWidth = 0), поэтому
 * «нет горизонтальной прокрутки» проверяется как контракт классов:
 * текстовые блоки переносят длинные слова (`break-words`), контейнеры держат
 * `min-w-0`/`max-w-*` и не задают фиксированной ширины в пикселях. Живая
 * геометрия и позиция кнопки над меню проверяются на устройстве.
 */

describe("data/biology/cases-2026-12-09.json", () => {
  it("загружены все задачи и у каждой есть анамнез, вопросы и разбор", () => {
    expect(biologyCasesCount).toBe(55);
    expect(biologyCases).toHaveLength(55);
    for (const item of biologyCases) {
      expect(item.title.length).toBeGreaterThan(0);
      expect(item.slug).toBe(String(item.number));
      expect(item.anamnesis.length).toBeGreaterThan(20);
      expect(item.questions.length).toBeGreaterThanOrEqual(1);
      expect(item.solution.length).toBeGreaterThan(10);
    }
  });

  it("slug — уникальный номер, доступен по getBiologyCase", () => {
    const slugs = new Set(biologyCases.map((item) => item.slug));
    expect(slugs.size).toBe(biologyCasesCount);
    expect(getBiologyCase("1")?.number).toBe(1);
    expect(getBiologyCase("55")?.number).toBe(55);
    expect(getBiologyCase("999")).toBeUndefined();
  });

  it("splitQuestions режет нумерацию, excerptOf держит ~90 символов", () => {
    expect(splitQuestions("1. Первый? 2. Второй? 3. Третий?")).toEqual([
      "Первый?",
      "Второй?",
      "Третий?",
    ]);
    expect(splitQuestions("Вопрос без нумерации")).toEqual(["Вопрос без нумерации"]);
    expect(splitQuestions("")).toEqual([]);
    const excerpt = excerptOf("а".repeat(40) + " " + "б".repeat(80));
    expect(excerpt.length).toBeLessThanOrEqual(91);
    expect(excerpt.endsWith("…")).toBe(true);
  });

  it("hasAnalyses и questionCountLabel работают по краям", () => {
    expect(hasAnalyses("-")).toBe(false);
    expect(hasAnalyses("")).toBe(false);
    expect(hasAnalyses("Гемоглобин 90 г/л")).toBe(true);
    expect(questionCountLabel(1)).toBe("1 вопрос");
    expect(questionCountLabel(2)).toBe("2 вопроса");
    expect(questionCountLabel(5)).toBe("5 вопросов");
    expect(questionCountLabel(11)).toBe("11 вопросов");
  });
});

describe("список ситуационных задач", () => {
  it("рендерит задачу на каждую запись со ссылкой и числом вопросов", () => {
    render(<BiologyCasesList cases={biologyCases} />);

    const links = screen.getAllByRole("link") as HTMLAnchorElement[];
    expect(links).toHaveLength(biologyCasesCount);

    const first = biologyCases[0];
    const firstLink = links.find((l) => l.getAttribute("href") === `/biology/cases/${first.slug}`);
    expect(firstLink).toBeDefined();
    expect(within(firstLink as HTMLElement).getByText(first.title)).toBeInTheDocument();
    expect(
      within(firstLink as HTMLElement).getByText(questionCountLabel(first.questions.length)),
    ).toBeInTheDocument();
    // В карточке — обрезанный анамнез, а не полный текст.
    expect(within(firstLink as HTMLElement).getByText(first.excerpt)).toBeInTheDocument();
  });

  it("у всех ссылок корректный маршрут /biology/cases/<номер>", () => {
    render(<BiologyCasesList cases={biologyCases} />);

    const hrefs = new Set(
      (screen.getAllByRole("link") as HTMLAnchorElement[]).map((l) => l.getAttribute("href")),
    );
    expect(hrefs.size).toBe(biologyCasesCount);
    for (const item of biologyCases) {
      expect(hrefs.has(`/biology/cases/${item.slug}`)).toBe(true);
    }
  });
});

describe("экран одной задачи", () => {
  const item = getBiologyCase("1")!;

  it("показывает анамнез, анализы и раздел «Вопросы»", () => {
    render(<BiologyCaseView item={item} />);

    expect(screen.getByRole("heading", { name: item.title })).toBeInTheDocument();
    expect(screen.getByText(item.anamnesis)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Анамнез" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Анализы" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Вопросы" })).toBeInTheDocument();

    for (const question of item.questions) {
      expect(screen.getByText(question)).toBeInTheDocument();
    }
    // Разбор скрыт до нажатия.
    expect(screen.queryByRole("heading", { name: "Решение" })).not.toBeInTheDocument();
  });

  it("прочерк в анализах показывается словами, а не дефисом", () => {
    render(<BiologyCaseView item={item} />);
    expect(screen.getByText("Дополнительные анализы не указаны.")).toBeInTheDocument();
  });

  it("кнопка «Показать решение» раскрывает и скрывает разбор", () => {
    render(<BiologyCaseView item={item} />);

    const button = screen.getByRole("button", { name: "Показать решение" });
    expect(button).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(button);
    expect(screen.getByRole("heading", { name: "Решение" })).toBeInTheDocument();
    for (const paragraph of item.solutionParagraphs) {
      expect(screen.getByText(paragraph)).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Скрыть решение" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    fireEvent.click(screen.getByRole("button", { name: "Скрыть решение" }));
    expect(screen.queryByRole("heading", { name: "Решение" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Показать решение" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });
});

describe("телефон 390×844: кнопка не уезжает под меню и нет горизонтали", () => {
  const item = getBiologyCase("2")!;

  it("CTA лежит в липком ряду .cta-above-nav с data-cta-bar=sticky", () => {
    render(<BiologyCaseView item={item} />);
    const button = screen.getByRole("button", { name: "Показать решение" });
    const bar = button.closest("[data-cta-bar]");
    expect(bar).not.toBeNull();
    expect(bar?.getAttribute("data-cta-bar")).toBe("sticky");
    // Ряд берёт позицию и отступ из общего класса globals.css: sticky
    // bottom: var(--bottom-nav-safe) — ВЫШЕ нижнего меню AppShell.
    expect(bar?.className).toContain("cta-above-nav");
  });

  it("контейнер задачи ограничен по ширине и переносит длинные слова", () => {
    const { container } = render(<BiologyCaseView item={item} />);

    const page = container.querySelector("[data-case-page]");
    expect(page).not.toBeNull();
    expect(page?.className).toContain("min-w-0");
    expect(page?.className).toContain("max-w-3xl");

    const anamnesis = container.querySelector('[data-case-section="anamnesis"]');
    expect(anamnesis?.className).toContain("min-w-0");
    expect(within(anamnesis as HTMLElement).getByText(item.anamnesis).className).toContain("break-words");
  });

  it("ни один элемент не задаёт фиксированной ширины в пикселях", () => {
    const { container } = render(<BiologyCaseView item={item} />);
    for (const el of Array.from(container.querySelectorAll<HTMLElement>("*"))) {
      if (item.anamnesis.length === 0) continue;
      const width = el.style?.width ?? "";
      const minWidth = el.style?.minWidth ?? "";
      expect(width).not.toMatch(/\d+px/);
      expect(minWidth).not.toMatch(/\d+px/);
    }
  });
});