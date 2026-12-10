import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";

/**
 * B-222: общий `Modal` не управлял фокусом — при открытии
 * `document.activeElement` оставался `BODY`, Tab уходил за пределы окна,
 * а после закрытия фокус не возвращался на кнопку-триггер.
 */

import { Modal } from "../Modal";

function Harness({ closeOnEscape = true }: { closeOnEscape?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Открыть</button>
      <Modal open={open} onClose={() => setOpen(false)} labelledBy="modal-title" closeOnEscape={closeOnEscape}>
        <h2 id="modal-title">Заголовок</h2>
        <button type="button">Первая</button>
        <button type="button">Вторая</button>
      </Modal>
    </>
  );
}

function openDialog() {
  render(<Harness />);
  const trigger = screen.getByRole("button", { name: "Открыть" });
  // Браузер фокусирует кнопку при клике — jsdom сам этого не делает.
  trigger.focus();
  fireEvent.click(trigger);
  return screen.getByRole("dialog");
}

describe("Modal: фокус и Tab-ловушка", () => {
  it("при открытии ставит фокус внутрь окна, а не оставляет на body", () => {
    openDialog();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Первая" }));
    expect(screen.getByRole("dialog").getAttribute("aria-modal")).toBe("true");
  });

  it("Escape закрывает окно и возвращает фокус на кнопку, которая его открыла", () => {
    openDialog();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Открыть" }));
  });

  it("Tab на последнем элементе уходит на первый, Shift+Tab — обратно", () => {
    openDialog();
    const first = screen.getByRole("button", { name: "Первая" });
    const last = screen.getByRole("button", { name: "Вторая" });

    last.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(first);

    first.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it("фокус вне окна возвращается внутрь по Tab", () => {
    openDialog();
    (document.body as HTMLElement).focus();
    // body без tabindex фокус не получает — принудительно «уводим» фокус наружу.
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    outside.focus();
    expect(document.activeElement).toBe(outside);

    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Первая" }));
    outside.remove();
  });

  it("фон вне окна становится inert и освобождается после закрытия", () => {
    render(<Harness />);
    const outside = document.createElement("button");
    outside.textContent = "Ссылка под окном";
    document.body.appendChild(outside);

    fireEvent.click(screen.getByRole("button", { name: "Открыть" }));
    expect(outside.hasAttribute("inert")).toBe(true);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(outside.hasAttribute("inert")).toBe(false);
    outside.remove();
  });

  it("блокирует прокрутку страницы и снимает блокировку после закрытия", () => {
    openDialog();
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.body.style.overflow).toBe("");
  });

  it("уважает data-dialog-autofocus и closeOnEscape={false}", () => {
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose} closeOnEscape={false}>
        <button type="button">Первая</button>
        <button type="button" data-dialog-autofocus="">Подтвердить</button>
      </Modal>,
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Подтвердить" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Escape закрывает только верхнее окно из вложенных", () => {
    const outer = vi.fn();
    const inner = vi.fn();
    render(
      <>
        <Modal open onClose={outer} labelledBy="outer-title">
          <h2 id="outer-title">Внешнее</h2>
          <button type="button">Снаружи</button>
        </Modal>
        <Modal open onClose={inner} level={70} labelledBy="inner-title">
          <h2 id="inner-title">Внутреннее</h2>
          <button type="button">Внутри</button>
        </Modal>
      </>,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
    // Прокрутка остаётся заблокированной, пока открыто внешнее окно.
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("нижняя шторка прижата к низу на телефоне (P0-13/B-223)", () => {
    render(
      <Modal open onClose={() => {}} sheet size="none" card={false} className="max-w-md rounded-t-2xl bg-white p-5">
        <button type="button">Ок</button>
      </Modal>,
    );
    const backdrop = screen.getByRole("dialog").parentElement as HTMLElement;
    expect(backdrop.className).toContain("items-end");
    expect(backdrop.className).toContain("sm:place-items-center");
    expect(backdrop.getAttribute("data-motion")).toBe("none");
  });

  it("затемнение размывает фон, а не только меняет прозрачность (B-226/У-206)", () => {
    openDialog();
    // В тёмных темах bg-black/40 даёт 1.05:1 — размытие отделяет карточку.
    expect(screen.getByRole("dialog").parentElement?.className).toContain("backdrop-blur-sm");
  });

  it("связывает aria-describedby с описанием (У-203)", () => {
    render(
      <Modal open onClose={() => {}} labelledBy="t" describedBy="d">
        <h2 id="t">Заголовок</h2>
        <p id="d">Описание</p>
      </Modal>,
    );
    expect(screen.getByRole("dialog").getAttribute("aria-describedby")).toBe("d");
  });
});
