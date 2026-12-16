import { describe, expect, it } from "vitest";
import {
  PREVIEW_INLINE_MAX_BYTES, PREVIEW_OFFICE_MAX_BYTES,
  extensionOfName, previewDecision, previewFormatLabel,
} from "../libraryPreview";

/** стр. 88 — предпросмотр документов и презентаций: решение для карточки файла. */

describe("extensionOfName", () => {
  it("берёт расширение из простого имени и пути", () => {
    expect(extensionOfName("методичка.docx")).toBe("docx");
    expect(extensionOfName("C:\\библиотека\\атлас.pdf")).toBe("pdf");
    expect(extensionOfName("архив.tar.gz")).toBe("gz");
  });

  it("без расширения — пустая строка", () => {
    expect(extensionOfName("скриншот")).toBe("");
    expect(extensionOfName(".gitignore")).toBe("");
    expect(extensionOfName("")).toBe("");
    expect(extensionOfName(null)).toBe("");
  });
});

describe("previewFormatLabel", () => {
  it("подпись по расширению точнее подписи по MIME", () => {
    expect(previewFormatLabel("лекция.pptx")).toBe("Презентация PowerPoint");
    expect(previewFormatLabel("фото.png")).toBe("Изображение PNG");
    expect(previewFormatLabel("метод.doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(
      "Документ Word (старый формат)",
    );
  });

  it("без расширения читает MIME, без MIME — «Файл»", () => {
    expect(previewFormatLabel("file-1", "application/pdf")).toBe("PDF-документ");
    expect(previewFormatLabel("file-2", "application/pdf; charset=binary")).toBe("PDF-документ");
    expect(previewFormatLabel("file-3")).toBe("Файл");
  });
});

describe("previewDecision", () => {
  it("встроенные форматы открываются здесь", () => {
    expect(previewDecision("учебник.pdf", "application/pdf", 2_000_000)).toEqual({
      kind: "inline",
      label: "PDF-документ · откроется здесь",
      tooLarge: false,
    });
    expect(previewDecision("конспект.docx").kind).toBe("inline");
    expect(previewDecision("схема.png").kind).toBe("inline");
    expect(previewDecision("заметки.md").kind).toBe("inline");
  });

  it("презентации pptx — inline, старые ppt — после конвертации", () => {
    expect(previewDecision("слайды.pptx").kind).toBe("inline");
    expect(previewDecision("слайды-2010.ppt")).toEqual({
      kind: "conversion",
      label: "Презентация PowerPoint (старый формат) · внутри сайта откроется после конвертации",
      tooLarge: false,
    });
    expect(previewDecision("журнал.doc").kind).toBe("conversion");
    expect(previewDecision("таблица.xls").kind).toBe("conversion");
  });

  it("неизвестный формат — только скачивание", () => {
    const decision = previewDecision("что-то.xyz");
    expect(decision.kind).toBe("download_only");
    expect(decision.tooLarge).toBe(false);
  });

  it("опасный MIME не открывается внутри сайта даже с невинным расширением", () => {
    const decision = previewDecision("страница.txt", "text/html");
    expect(decision.kind).toBe("download_only");
  });

  it("превышение предела размера блокирует предпросмотр", () => {
    expect(previewDecision("огромный.pdf", "application/pdf", PREVIEW_INLINE_MAX_BYTES + 1).tooLarge).toBe(true);
    expect(previewDecision("огромный.pdf", "application/pdf", PREVIEW_INLINE_MAX_BYTES).tooLarge).toBe(false);
    // Office-документы читаются в память целиком — их предел ниже.
    expect(previewDecision("методичка.docx", null, PREVIEW_OFFICE_MAX_BYTES + 1).tooLarge).toBe(true);
    expect(previewDecision("методичка.docx", null, PREVIEW_OFFICE_MAX_BYTES).tooLarge).toBe(false);
    expect(previewDecision("методичка.docx", null, null).tooLarge).toBe(false);
  });

  it("подпись про размер честно называет предел", () => {
    expect(previewDecision("огромный.pdf", "application/pdf", PREVIEW_INLINE_MAX_BYTES + 1).label).toContain("80 МБ");
    expect(previewDecision("огромный.docx", null, PREVIEW_OFFICE_MAX_BYTES + 1).label).toContain("40 МБ");
  });
});
