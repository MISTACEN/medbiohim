import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { MaterialsTab } from "@/components/subjects/MaterialsTab";

/**
 * Карточка материала: превью вместо 82 534 символов OCR под `line-clamp`,
 * подписанные кнопки и ссылка на оригинал без внутреннего пути (B-208,
 * B-211, B-212, B-122).
 */

vi.mock("@/components/trainers/HistologyMaterials", () => ({ default: () => null }));
vi.mock("@/components/embryology/EmbryologyTimeline", () => ({ EmbryologyTimeline: () => null }));

const OCR = "<p>" + "Морфология клетки и тканей. ".repeat(3200) + "</p>";
const OCR_TAIL = "Морфология клетки и тканей. ".repeat(3200).trim().slice(-40);

const material = {
  id: "m-1",
  title: "Эпителиальные ткани",
  type: "docx",
  content_html: OCR,
  content_preview: "Морфология клетки и тканей. Эпителий покрывает поверхности.",
  source: {
    file_id: "file-1",
    file_name: "05_Эпителии.docx",
    name: "05_Эпителии.docx",
    mime_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    download_url: "/api/v1/materials/m-1/file",
    source_path: "10_Методички/05_Эпителии.docx",
  },
};

function renderTab(over: Record<string, unknown> = {}) {
  const onRead = vi.fn();
  render(
    <MaterialsTab
      histology={false}
      materialsRich={[material]}
      subjectLibrary={[]}
      onRead={onRead}
      onSelectTab={vi.fn()}
      {...over}
    />,
  );
  return { onRead };
}

describe("MaterialsTab · карточки материалов", () => {
  it("в списке ограниченная длина текста, а не весь распознанный текст", () => {
    renderTab();
    const preview = screen.getByText(/Эпителий покрывает поверхности/);
    expect(preview.textContent!.length).toBeLessThanOrEqual(241);
    expect(document.body.textContent!.includes(OCR_TAIL)).toBe(false);
  });

  it("кнопки подписаны названием материала", () => {
    renderTab();
    expect(screen.getByRole("button", { name: "Читать материал «Эпителиальные ткани»" })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Скачать .docx.*05_Эпителии.docx/ }),
    ).toBeInTheDocument();
  });

  it("оригинал — ссылкой на файл, внутренний путь не показывается", () => {
    renderTab();
    const link = screen.getByRole("link", { name: /05_Эпителии.docx/ });
    expect(link).toHaveAttribute("href", "/api/v1/materials/m-1/file");
    expect(link).toHaveTextContent("Скачать .docx");
    expect(document.body.textContent).not.toContain("10_Методички");
  });

  it("нажатие «Читать» отдаёт материал читалке", () => {
    const { onRead } = renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Читать материал «Эпителиальные ткани»" }));
    expect(onRead).toHaveBeenCalledWith(material);
  });

  it("материал без файла не рисует пустую ссылку «Скачать»", () => {
    renderTab({ materialsRich: [{ ...material, source: { name: "Конспект" } }] });
    expect(screen.queryByRole("link", { name: /Скачать/ })).toBeNull();
  });
});
