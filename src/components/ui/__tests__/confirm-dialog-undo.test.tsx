import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useConfirm } from "../ConfirmDialog";

/**
 * У-201: ConfirmDialog вырос на `destructive` (alias для `danger`) и на
 * undo-тост для обратимых операций. Существующий `danger` и API
 * `{ confirm, dialog }` не ломаются.
 */

function DestructiveHost() {
  const { confirm, dialog } = useConfirm();
  return (
    <>
      <button
        type="button"
        onClick={() => void confirm({ title: "Удалить лекцию?", confirmLabel: "Удалить навсегда", destructive: true })}
      >
        Удалить
      </button>
      {dialog}
    </>
  );
}

function DangerHost() {
  const { confirm, dialog } = useConfirm();
  return (
    <>
      <button type="button" onClick={() => void confirm({ title: "Удалить?", confirmLabel: "Да, удалить", danger: true })}>
        Удалить
      </button>
      {dialog}
    </>
  );
}

function UndoHost({ onUndo }: { onUndo: () => void }) {
  const { undo, dialog, toast } = useConfirm();
  return (
    <>
      <button type="button" onClick={() => undo({ message: "Лекция удалена", onUndo, seconds: 10 })}>
        Удалить
      </button>
      {dialog}
      {toast}
    </>
  );
}

describe("ConfirmDialog: destructive (У-201)", () => {
  it("destructive красит кнопку и ставит иконку предупреждения", async () => {
    render(<DestructiveHost />);
    fireEvent.click(screen.getByRole("button", { name: "Удалить" }));
    const confirmButton = await screen.findByRole("button", { name: "Удалить навсегда" });
    expect(confirmButton.className).toContain("btn-danger");
    // Иконка предупреждения внутри окна.
    expect(screen.getByRole("alertdialog").querySelector("svg")).not.toBeNull();
  });

  it("старый danger по-прежнему работает (совместимость)", async () => {
    render(<DangerHost />);
    fireEvent.click(screen.getByRole("button", { name: "Удалить" }));
    const confirmButton = await screen.findByRole("button", { name: "Да, удалить" });
    expect(confirmButton.className).toContain("btn-danger");
  });
});

describe("ConfirmDialog: undo-тост (У-201)", () => {
  it("показывает тост, а клик по «Отменить» вызывает коллбэк отмены", () => {
    const onUndo = vi.fn();
    render(<UndoHost onUndo={onUndo} />);
    fireEvent.click(screen.getByRole("button", { name: "Удалить" }));
    expect(screen.getByText("Лекция удалена")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Отменить" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    // После отмены тост исчезает.
    expect(screen.queryByText("Лекция удалена")).toBeNull();
  });

  it("тост сам исчезает по истечении окна", async () => {
    vi.useFakeTimers();
    try {
      const onUndo = vi.fn();
      render(<UndoHost onUndo={onUndo} />);
      fireEvent.click(screen.getByRole("button", { name: "Удалить" }));
      expect(screen.getByText("Лекция удалена")).not.toBeNull();

      await act(async () => {
        await vi.runOnlyPendingTimersAsync();
      });
      expect(screen.queryByText("Лекция удалена")).toBeNull();
      // По истечении окна отмена НЕ вызывается.
      expect(onUndo).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("не показывает тост, пока undo не вызван", () => {
    render(<UndoHost onUndo={() => {}} />);
    expect(screen.queryByRole("button", { name: "Отменить" })).toBeNull();
  });
});
