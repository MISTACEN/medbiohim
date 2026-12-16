import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useConfirm } from "../ConfirmDialog";

/**
 * У-201: окно отмены по умолчанию — ровно 10 секунд. Раньше число секунд
 * передавали вручную (и забывали), поэтому тост мог исчезнуть раньше или
 * висеть дольше обещанного.
 */

function Host({ onUndo }: { onUndo: () => void }) {
  const { undo, toast } = useConfirm();
  return (
    <>
      <button type="button" onClick={() => undo({ message: "Лекция удалена", onUndo })}>
        Удалить
      </button>
      {toast}
    </>
  );
}

describe("UndoToast: окно отмены по умолчанию 10 секунд (У-201)", () => {
  it("на 9,9 с тост ещё виден, на 10 с — исчезает, отмена не вызывается", async () => {
    vi.useFakeTimers();
    try {
      const onUndo = vi.fn();
      render(<Host onUndo={onUndo} />);
      fireEvent.click(screen.getByRole("button", { name: "Удалить" }));
      expect(screen.getByText("Лекция удалена")).toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(9_900);
      });
      expect(screen.getByText("Лекция удалена")).toBeInTheDocument();
      expect(onUndo).not.toHaveBeenCalled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
      expect(screen.queryByText("Лекция удалена")).toBeNull();
      expect(onUndo).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
