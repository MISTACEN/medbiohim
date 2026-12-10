import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ActionFeedback, useActionFeedback } from "../ActionFeedback";

/**
 * У-205: единая обратная связь после действия — «спиннер → успех/ошибка →
 * что дальше». Компонент рисует вид по `status`, хук гоняет состояние.
 */

describe("ActionFeedback", () => {
  it("loading показывает спиннер и aria-busy", () => {
    render(<ActionFeedback status="loading" message="Сохраняю…" />);
    expect(screen.getByRole("status").getAttribute("aria-busy")).toBe("true");
    expect(screen.getByText("Сохраняю…")).not.toBeNull();
  });

  it("success: «что дальше» появляется и зовёт onNext", () => {
    const onNext = vi.fn();
    render(<ActionFeedback status="success" message="Готово" nextLabel="Повторить" onNext={onNext} />);
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("error — role=alert, aria-live=assertive, «что дальше»", () => {
    render(<ActionFeedback status="error" message="Не удалось" nextLabel="Повторить" onNext={() => {}} />);
    const region = screen.getByRole("alert");
    expect(region.getAttribute("aria-live")).toBe("assertive");
    expect(screen.getByText("Не удалось")).not.toBeNull();
  });

  it("idle не показывает «что дальше» и не busy", () => {
    render(<ActionFeedback status="idle" message="Готово" nextLabel="Ещё" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("status")).not.toBeNull();
  });
});

describe("useActionFeedback", () => {
  function Harness() {
    const { status, run } = useActionFeedback();
    return (
      <>
        <button type="button" onClick={() => void run(() => Promise.resolve("ok"))}>
          go
        </button>
        <ActionFeedback
          status={status}
          message={status === "loading" ? "Сохраняю…" : status === "success" ? "Готово" : status === "error" ? "Ошибка" : "—"}
        />
      </>
    );
  }

  it("run: loading → success при resolve", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "go" }));
    await waitFor(() => expect(screen.getByText("Готово")).not.toBeNull());
  });

  function RejectHarness() {
    const { status, run, reset } = useActionFeedback();
    return (
      <>
        <button type="button" onClick={() => void run(() => Promise.reject(new Error("нет"))).catch(() => {})}>
          go
        </button>
        <button type="button" onClick={reset}>
          reset
        </button>
        <ActionFeedback
          status={status}
          message={status === "loading" ? "…" : status === "error" ? "Ошибка" : status === "success" ? "Готово" : "—"}
        />
      </>
    );
  }

  it("run: → error при reject, reset возвращает в idle", async () => {
    render(<RejectHarness />);
    fireEvent.click(screen.getByRole("button", { name: "go" }));
    await waitFor(() => expect(screen.getByText("Ошибка")).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "reset" }));
    expect(screen.queryByText("Ошибка")).toBeNull();
    expect(screen.getByText("—")).not.toBeNull();
  });
});
