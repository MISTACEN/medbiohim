import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

/**
 * B-225: `MaterialViewerModal` был самописной модалкой без
 * `role="dialog"`/`aria-modal`/`aria-labelledby`, без Escape и focus trap.
 * B-210: оверлей читалки не был диалогом, и страница прокручивалась под ним.
 */

vi.mock("@/components/materials/MaterialBody", () => ({
  MaterialBody: () => <div data-testid="material-body">тело материала</div>,
}));

import { MaterialViewerModal } from "../MaterialViewerModal";

const material = {
  id: "m-1",
  title: "Апоптоз",
  type: "pdf",
  subject_name: "Гистология",
  source_key: "histology-em-1",
  content_html: "<p>текст</p>",
  source: { name: "apoptosis.pdf", download_url: "/api/v1/files/1/download" },
};

describe("MaterialViewerModal", () => {
  it("это диалог с aria-modal и подписью по заголовку", () => {
    render(<MaterialViewerModal material={material} onClose={() => {}} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    const labelledBy = dialog.getAttribute("aria-labelledby");
    expect(labelledBy).toBeTruthy();
    expect(document.getElementById(labelledBy as string)?.textContent).toBe("Апоптоз");
    expect(screen.getByTestId("material-body")).toBeTruthy();
  });

  it("ставит фокус внутрь и запирает Tab", () => {
    render(<MaterialViewerModal material={material} onClose={() => {}} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(document.body);

    const focusable = Array.from(dialog.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"));
    const last = focusable[focusable.length - 1];
    last.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(focusable[0]);
  });

  it("Escape закрывает окно и возвращает фокус триггеру", () => {
    const onClose = vi.fn();
    // Фокус ставим до рендера модалки, как это делает клик по «Читать».
    const trigger = document.createElement("button");
    trigger.textContent = "Читать";
    document.body.appendChild(trigger);
    trigger.focus();

    const view = render(<MaterialViewerModal material={material} onClose={onClose} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it("блокирует прокрутку страницы под оверлеем (B-210)", () => {
    const view = render(<MaterialViewerModal material={material} onClose={() => {}} />);
    expect(document.body.style.overflow).toBe("hidden");
    view.unmount();
    expect(document.body.style.overflow).toBe("");
  });
});
