import { describe, expect, it } from "vitest";

import { isSafeExplanationImageSrc, splitExplanation } from "../explanation-media";

/**
 * У-080: рисунок в разборе `![подпись](адрес)`.
 *
 * Разбор пишут импортёры и админка, поэтому адрес проверяется, а не
 * подставляется: схема, чужой хост и выход из публичной библиотеки — нельзя.
 * Недопустимая строка не исчезает, а остаётся видимым текстом.
 */
describe("isSafeExplanationImageSrc", () => {
  it("пропускает относительный путь и ключ публичной библиотеки", () => {
    expect(isSafeExplanationImageSrc("/library/chem-methodichka/m1-p115-otv48.webp")).toBe(true);
    expect(isSafeExplanationImageSrc("library/chem-methodichka/m1-p115-otv48.webp")).toBe(true);
    expect(isSafeExplanationImageSrc("/content/chem/images/q-17.webp")).toBe(true);
    expect(isSafeExplanationImageSrc("content/chem/images/q-17.webp")).toBe(true);
  });

  it("отбрасывает схемы, внешний хост и протокол-относительный адрес", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      "data:image/svg+xml;base64,AAAA",
      "blob:https://x/1",
      "http://example.com/a.png",
      "https://example.com/a.png",
      "//example.com/a.png",
      "ftp://example.com/a.png",
    ]) {
      expect(isSafeExplanationImageSrc(bad), bad).toBe(false);
    }
  });

  it("отбрасывает выход из библиотеки, кавычки, пробелы и пустое значение", () => {
    for (const bad of [
      "/library/../../etc/passwd",
      "library/../.env",
      "/library/рисунок.webp",
      "/library/a.webp' onerror='x",
      '/library/a.webp" onerror="x',
      "/library/a.webp onerror=x",
      "<script>",
      "",
      null,
      undefined,
      "/" + "a".repeat(400),
    ]) {
      expect(isSafeExplanationImageSrc(bad), String(bad)).toBe(false);
    }
  });
});

describe("splitExplanation", () => {
  it("без разметки возвращает один текстовый кусок — прежний рендер не меняется", () => {
    expect(splitExplanation("Проекция Ньюмена: связи под 60°.")).toEqual([
      { kind: "text", value: "Проекция Ньюмена: связи под 60°." },
    ]);
    expect(splitExplanation("")).toEqual([]);
    expect(splitExplanation(null)).toEqual([]);
  });

  it("вырезает картинку между кусками текста", () => {
    const text =
      "В ключе ответ дан рисунком.\n![Ответы к заданиям 48–50](library/chem-methodichka/m1-p115-otv48.webp)\nСтроки 48, 49, 50.";
    expect(splitExplanation(text)).toEqual([
      { kind: "text", value: "В ключе ответ дан рисунком.\n" },
      { kind: "image", src: "library/chem-methodichka/m1-p115-otv48.webp", alt: "Ответы к заданиям 48–50" },
      { kind: "text", value: "\nСтроки 48, 49, 50." },
    ]);
  });

  it("видит и абсолютный путь от корня сайта", () => {
    expect(splitExplanation("![Схема](/library/chem-methodichka/m1-p115-otv48.webp)")).toEqual([
      { kind: "image", src: "/library/chem-methodichka/m1-p115-otv48.webp", alt: "Схема" },
    ]);
  });

  it("недопустимый адрес оставляет строку текстом, а не выкидывает её", () => {
    for (const bad of [
      "![x](javascript:alert(1))",
      "![x](https://evil.example/x.png)",
      "![x](//evil.example/x.png)",
      "![x](/library/../../.env)",
      "![x](data:image/svg+xml,<svg onload=alert(1)>)",
    ]) {
      const segments = splitExplanation(`До. ${bad}`);
      expect(segments.every((segment) => segment.kind === "text"), bad).toBe(true);
      expect(segments.map((segment) => (segment.kind === "text" ? segment.value : "")).join("")).toBe(
        `До. ${bad}`,
      );
    }
  });

  it("пропускает хорошую картинку рядом с недопустимой", () => {
    const segments = splitExplanation(
      "![x](javascript:alert(1))\n![Ключ](library/chem-methodichka/m1-p115-otv48.webp)",
    );
    expect(segments).toEqual([
      { kind: "text", value: "![x](javascript:alert(1))\n" },
      { kind: "image", src: "library/chem-methodichka/m1-p115-otv48.webp", alt: "Ключ" },
    ]);
  });
});
