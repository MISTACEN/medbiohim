import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { buildDocxBlob } from "@/lib/lectures/docx";
import { lectureMarkdownToHtml } from "@/lib/lectures/exportLecture";

const markdown = `# Гистотехника

Окраска **гематоксилин-эозин** и *пикрофуксин*.

## Этапы

- фиксация
- проводка
- заливка
- срезы 5 мкм

| Реактив | Цвет |
| --- | --- |
| гематоксилин | синий |
| эозин | розовый |

> Контроль — каждый день.
`;

async function readDocx(md = markdown, title = "Гистотехника") {
  const blob = await buildDocxBlob({ title, html: lectureMarkdownToHtml(md) });
  const buffer = await blob.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const documentXml = await zip.file("word/document.xml")!.async("string");
  return { blob, zip, documentXml };
}

describe("Word-выгрузка лекции", () => {
  it("это zip с обязательными частями OOXML", async () => {
    const { zip, blob } = await readDocx();
    expect(blob.type).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    for (const part of ["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml"]) {
      expect(zip.file(part), part).toBeTruthy();
    }
  });

  it("в документе есть заголовок, текст и таблица", async () => {
    const { documentXml } = await readDocx();
    expect(documentXml).toContain("Гистотехника");
    expect(documentXml).toContain("гематоксилин-эозин");
    expect(documentXml).toContain("срезы 5 мкм");
    expect(documentXml).toContain("эозин · розовый");
  });

  it("заголовки размечены стилями, жирный — прогоном с w:b", async () => {
    const { documentXml } = await readDocx();
    expect(documentXml).toContain('<w:pStyle w:val="Heading1"/>');
    expect(documentXml).toContain('<w:pStyle w:val="Heading2"/>');
    expect(documentXml).toContain("<w:b/>");
  });

  it("спецсимволы экранируются, а не ломают XML", async () => {
    const { documentXml } = await readDocx("Угол < 90° & «кавычки» → норма", "Тест & <проверка>");
    expect(documentXml).toContain("&lt;");
    expect(documentXml).toContain("&amp;");
    expect(documentXml).not.toMatch(/<w:t[^>]*>[^<]*<(?!\/w:t)/);
  });

  it("пустая лекция всё равно даёт валидный документ с заголовком", async () => {
    const { documentXml } = await readDocx("", "Пустая");
    expect(documentXml).toContain("Пустая");
    expect(documentXml).toContain("<w:body>");
  });
});
