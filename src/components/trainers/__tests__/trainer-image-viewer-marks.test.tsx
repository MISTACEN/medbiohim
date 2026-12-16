import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * П. 30–31: просмотрщик атласа показывает подписи структур из caption_points
 * (скрыты до переключателя) и делает указатели интерактивными — маркер на
 * снимке и строка легенды подсвечиваются вместе.
 */

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/api", () => ({
  getTrainerImageUrl: vi.fn(async () => "/media/card.jpg"),
  retryTrainerImage: vi.fn(async () => "/media/card.jpg"),
  getTrainerCardImageUrl: vi.fn(async () => "/media/extra.jpg"),
  getCaptionPoints: vi.fn(async () => ({
    ok: true,
    data: { points: [{ caption_text: "Ядро", x: 0.2, y: 0.3 }] },
  })),
}));

vi.mock("@/components/media/ImageLightbox", () => ({
  ImageLightbox: ({ children, details }: { children?: React.ReactNode; details?: React.ReactNode }) => (
    <div>
      <div data-testid="lightbox-stage">{children}</div>
      <div data-testid="lightbox-details">{details}</div>
    </div>
  ),
}));

import { TrainerImageViewer } from "@/components/trainers/TrainerImageViewer";
import { getCaptionPoints } from "@/lib/api";

const HOTSPOTS = [{ x: 0.2, y: 0.3, label: "Нейтрофил", structure: "neutrophil" }];

describe("TrainerImageViewer: подписи структур и интерактивные указатели", () => {
  beforeEach(() => vi.clearAllMocks());

  it("подписи читаются по id карточки и скрыты до переключателя", async () => {
    render(<TrainerImageViewer id="feed-prep-1" title="Кровь" hotspots={HOTSPOTS} onClose={() => undefined} />);

    const toggle = await screen.findByRole("button", { name: "Показать подписи структур (1)" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(getCaptionPoints).toHaveBeenCalledWith("feed-prep-1");
    // До переключателя маркера подписи на снимке нет — снимок не выдаёт ответ.
    expect(document.querySelector('[data-caption-mark="1"]')).toBeNull();

    fireEvent.click(toggle);

    const mark = document.querySelector('[data-caption-mark="1"]') as HTMLElement;
    expect(mark).not.toBeNull();
    expect(mark.getAttribute("title")).toBe("Ядро");
    expect(mark.style.left).toBe("20%");
    expect(screen.getByRole("button", { name: "Скрыть подписи" })).toHaveAttribute("aria-pressed", "true");
  });

  it("указатель на снимке — кнопка: выбор подсвечивает и легенду", async () => {
    render(<TrainerImageViewer id="feed-prep-1" title="Кровь" hotspots={HOTSPOTS} onClose={() => undefined} />);

    const marker = await screen.findByRole("button", { name: "Указатель 1: Нейтрофил" });
    expect(marker).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(marker);

    // Две кнопки с aria-pressed=true: маркер на снимке и строка легенды.
    const pressed = screen.getAllByRole("button", { pressed: true });
    expect(pressed).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Указатель 1: Нейтрофил" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Указатель 1: Нейтрофил" }));
    expect(screen.getByRole("button", { name: "Указатель 1: Нейтрофил" })).toHaveAttribute("aria-pressed", "false");
  });
});
