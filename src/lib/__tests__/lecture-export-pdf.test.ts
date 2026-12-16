import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildLectureHtml,
  lectureMarkdownToHtml,
  printLecturePdf,
} from "@/lib/lectures/exportLecture";

/**
 * У-637. «Скачать PDF» лекции: проверить то, что можно проверить без
 * системного диалога печати, — сборку HTML и передачу его в скрытый iframe.
 * Сам клик по «Сохранить как PDF» остаётся ручным прогоном (см.
 * docs/QA-PACK-27-2026-12-17.md).
 */

const LECTURE = {
  title: "Лекция <1> & \"кавычки\"",
  subject: "Гистология",
  published_at: "2026-12-10T10:00:00Z",
  body_markdown: [
    "# Заголовок",
    "",
    "Абзац с **жирным** и `кодом`.",
    "",
    "| A | B |",
    "| --- | --- |",
    "| 1 | 2 |",
    "",
    "- пункт один",
    "- пункт два",
    "",
    "```image",
    '{"url":"https://example.test/a.png","caption":"Схема"}',
    "```",
    "",
    "```mermaid",
    "graph TD; A-->B",
    "```",
  ].join("\n"),
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("У-637: PDF-экспорт лекции", () => {
  it("markdown превращается в автономный HTML с таблицей, списком и картинкой", () => {
    const html = buildLectureHtml(LECTURE);
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain('<html lang="ru">');
    expect(html).toContain("<h1>Заголовок</h1>");
    expect(html).toContain("<strong>жирным</strong>");
    expect(html).toContain("<code>кодом</code>");
    expect(html).toContain("<table><thead><tr><th>A</th><th>B</th>");
    expect(html).toContain("<li>пункт один</li>");
    expect(html).toContain('<img src="https://example.test/a.png" alt="Схема">');
    // Служебные блоки (mermaid/chem) не должны исчезать из PDF.
    expect(html).toContain("graph TD; A--&gt;B");
    // Внешних ресурсов нет: PDF собирается офлайн, без собственных стилей.
    expect(html).not.toMatch(/<link[^>]+href=/);
    expect(html).not.toMatch(/<script[^>]+src=/);
  });

  it("экранирует заголовок и метаданные, не ломая кириллицу", () => {
    const html = buildLectureHtml(LECTURE);
    expect(html).toContain("<title>Лекция &lt;1&gt; &amp; &quot;кавычки&quot;</title>");
    expect(html).toContain('<div class="meta">Гистология · ');
    expect(html).toContain("Лекция &lt;1&gt; &amp; &quot;кавычки&quot;</h1>");
  });

  it("пустая лекция даёт валидный документ с заголовком «Лекция»", () => {
    const html = lectureMarkdownToHtml("");
    expect(html).toBe("");
    const doc = buildLectureHtml({ title: "", body_markdown: "" });
    expect(doc).toContain("<h1>Лекция</h1>");
    expect(doc).toContain("</html>");
  });

  it("printLecturePdf пишет HTML в скрытый iframe, зовёт печать и убирает его", () => {
    vi.useFakeTimers();

    const doc = {
      open: vi.fn(),
      write: vi.fn(),
      close: vi.fn(),
    };
    const contentWindow = {
      document: doc,
      focus: vi.fn(),
      print: vi.fn(),
    };
    const frame: Record<string, any> = {
      style: {},
      setAttribute: vi.fn(),
      contentWindow,
      remove: vi.fn(),
    };
    const appendChild = vi.fn();
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", {
      createElement: vi.fn((tag: string) => {
        expect(tag).toBe("iframe");
        return frame;
      }),
      body: { appendChild },
    });

    printLecturePdf(LECTURE);

    expect(frame.setAttribute).toHaveBeenCalledWith("aria-hidden", "true");
    expect(frame.style.width).toBe("0");
    expect(appendChild).toHaveBeenCalledWith(frame);
    expect(doc.open).toHaveBeenCalledTimes(1);
    expect(doc.close).toHaveBeenCalledTimes(1);
    const written = String(doc.write.mock.calls[0][0]);
    expect(written).toContain("<!DOCTYPE html>");
    expect(written).toContain("Заголовок");
    expect(contentWindow.focus).not.toHaveBeenCalled();

    vi.advanceTimersByTime(400);
    expect(contentWindow.focus).toHaveBeenCalledTimes(1);
    expect(contentWindow.print).toHaveBeenCalledTimes(1);
    expect(frame.remove).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1500);
    expect(frame.remove).toHaveBeenCalledTimes(1);
  });

  it("без window (SSR) printLecturePdf ничего не делает", () => {
    vi.stubGlobal("window", undefined);
    expect(() => printLecturePdf(LECTURE)).not.toThrow();
  });
});
