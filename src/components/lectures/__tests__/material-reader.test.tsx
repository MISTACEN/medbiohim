import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { MaterialReader } from "@/components/subjects/MaterialReader";

/**
 * Читалка материала: до ответа детального запроса — «Открываю материал…»
 * (а не лекционный лоадер), а в теле — документ, а не фрагмент OCR (B-151, B-209).
 */

vi.mock("@/components/ui/Modal", () => ({
  Modal: ({ children }: { children: React.ReactNode }) => <div role="dialog">{children}</div>,
}));

const fragment = "<p>Первая страница распознанного текста.</p>";

function renderReader(activeMaterial: any, over: Record<string, any> = {}) {
  return render(
    <MaterialReader
      page={{
        activeMaterial,
        setActiveMaterial: vi.fn(),
        subject: { name: "Гистология" },
        materialLoading: false,
        materialError: "",
        ...over,
      } as any}
    />,
  );
}

describe("MaterialReader · читалка материала", () => {
  it("пока идёт детальный запрос, лоадер говорит о материале", () => {
    renderReader({ id: "m-1", title: "Эпителии", materialLoading: false }, { materialLoading: true });
    expect(screen.getByRole("status")).toHaveTextContent("Открываю материал…");
    expect(screen.queryByText("Открываю лекцию…")).toBeNull();
  });

  it("ошибка открытия показывается вместо пустого тела", () => {
    renderReader({ id: "m-1", title: "Эпителии" }, { materialError: "Материал не найден." });
    expect(screen.getByRole("alert")).toHaveTextContent("Материал не найден.");
  });

  it("PDF открывается документом, а не фрагментом распознанного текста", () => {
    renderReader({
      id: "m-1",
      title: "Методичка",
      content_html: fragment,
      source: { download_url: "/api/v1/materials/m-1/file", mime_type: "application/pdf", file_name: "method.pdf" },
    });
    const frame = screen.getByTitle("method.pdf");
    expect(frame.tagName).toBe("IFRAME");
    expect(frame).toHaveAttribute("src", "/api/v1/materials/m-1/file");
    expect(screen.queryByText("Первая страница распознанного текста.")).toBeNull();
  });

  it("документ Word — ссылкой на оригинал, распознанный текст остаётся копией", () => {
    renderReader({
      id: "m-1",
      title: "Эпителии",
      content_html: fragment,
      source: {
        download_url: "/api/v1/materials/m-1/file",
        mime_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        file_name: "05_Эпителии.docx",
      },
    });
    expect(screen.getAllByRole("link", { name: /Скачать .docx/ })[0]).toHaveAttribute(
      "href",
      "/api/v1/materials/m-1/file",
    );
    expect(screen.getByText("Первая страница распознанного текста.")).toBeInTheDocument();
  });

  it("без файла показывается распознанный текст", () => {
    renderReader({ id: "m-1", title: "Конспект", content_html: fragment });
    expect(screen.getByText("Первая страница распознанного текста.")).toBeInTheDocument();
  });

  it("внутренний путь источника не печатается", () => {
    renderReader({
      id: "m-1",
      title: "Эпителии",
      source_key: "10_Методички/05_Эпителии.docx",
      source: { download_url: "/api/v1/materials/m-1/file", file_name: "05_Эпителии.docx" },
    });
    expect(document.body.textContent).not.toContain("10_Методички");
  });
});
