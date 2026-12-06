import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * Ф3-06: кадр задания диагностикума открывается в полноэкранном просмотрщике,
 * а не остаётся обычным `<img>`. Проверяем кнопку-триггер и заглушку.
 */
vi.mock("@/components/media/ImageLightbox", () => ({
  ImageLightbox: ({ src, caption }: { src: string; caption?: string }) => (
    <button type="button" aria-label={caption ? `Открыть изображение: ${caption}` : "Открыть изображение"} data-src={src}>
      кадр
    </button>
  ),
}));

import { DiagnosticumImage } from "@/components/trainers/DiagnosticumImage";

describe("DiagnosticumImage", () => {
  it("снимок открывается через просмотрщик (есть триггер, а не голый img)", () => {
    render(<DiagnosticumImage url="/content/histology/a.jpg" busy={false} />);
    const trigger = screen.getByRole("button", { name: /Открыть изображение/ });
    expect(trigger.getAttribute("data-src")).toBe("/content/histology/a.jpg");
  });

  it("без снимка — заглушка, без триггера", () => {
    render(<DiagnosticumImage url={null} busy={false} />);
    expect(screen.getByText("Изображение недоступно")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Открыть изображение/ })).toBeNull();
  });

  it("пока грузится — текст загрузки", () => {
    render(<DiagnosticumImage url={null} busy />);
    expect(screen.getByText("Загрузка изображения…")).toBeTruthy();
  });
});
