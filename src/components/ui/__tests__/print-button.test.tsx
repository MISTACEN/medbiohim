import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PrintButton } from "../PrintButton";

/** У-785: тестирует кнопку печати */

describe("PrintButton", () => {
  it("рендерит кнопку с текстом и классом no-print", () => {
    render(<PrintButton />);
    const btn = screen.getByRole("button", { name: /Печать\s*\/\s*PDF/i });
    expect(btn).toBeDefined();
    expect(btn.className).toContain("no-print");
  });

  it("клик вызывает window.print", () => {
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});
    render(<PrintButton />);
    fireEvent.click(screen.getByRole("button", { name: /Печать\s*\/\s*PDF/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);
    printSpy.mockRestore();
  });
});
